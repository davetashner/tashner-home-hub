import { lookup as dnsLookup } from 'node:dns/promises';
import {
	isIpLiteral,
	isLocalHostname,
	isPrivateAddress,
	MODALITIES,
	MODALITY_LABELS,
	nextCheckDelay,
	parseAiConfig,
	TEXT_MODALITIES,
	type AiConfig,
	type Modality
} from '#lib/server/domain/ai-config.js';
import { fakeTextProvider } from './fake.js';
import {
	AiError,
	openAiTextProvider,
	type ChatRequest,
	type Fetch,
	type TextProvider
} from './text.js';

export type ModalityState = 'off' | 'checking' | 'available' | 'unavailable' | 'error';

export interface ModalityStatus {
	modality: Modality;
	label: string;
	state: ModalityState;
	checkedAt: number | null;
	error: string | null;
}

export type TestResult = { ok: true; ms: number } | { ok: false; ms: number; error: string };

export type Lookup = (host: string) => Promise<string[]>;

export interface GatewayDeps {
	env?: Record<string, string | undefined>;
	fetch?: Fetch;
	lookup?: Lookup;
	now?: () => number;
	log?: (message: string) => void;
}

export interface AiGateway {
	readonly config: AiConfig;
	statuses(): ModalityStatus[];
	isAvailable(modality: Modality): boolean;
	/** Asks the text (or, with an image, vision) model. Throws an AiError when it can't. */
	chat<T>(req: ChatRequest<T>): Promise<T>;
	checkNow(): Promise<void>;
	test(modality: Modality): Promise<TestResult>;
	/** Starts background checks. Never blocks a request. */
	start(): { stop: () => void };
}

const MEDIA_NOT_YET = 'Not set up yet.';
const OUTSIDE_HOUSE =
	'This address is not on the home network, so the hub will not send anything to it.';

const defaultLookup: Lookup = async (host) =>
	(await dnsLookup(host, { all: true })).map((a) => a.address);

/** An 8x8 solid red PNG: the vision test picture. */
const TEST_PNG =
	'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWP4z8CAFWEXHbQSACj/P8FTKqelAAAAAElFTkSuQmCC';

export function createGateway(deps: GatewayDeps = {}): AiGateway {
	const env = deps.env ?? process.env;
	const config = parseAiConfig(env);
	const now = deps.now ?? Date.now;
	const log = deps.log ?? ((m: string) => console.warn(m));
	const lookup = deps.lookup ?? defaultLookup;

	const provider: TextProvider | null =
		config.mode === 'fake'
			? fakeTextProvider(config.fake)
			: config.text
				? openAiTextProvider(config.text, deps.fetch ?? fetch)
				: null;

	const status = new Map<Modality, ModalityStatus>();
	for (const m of MODALITIES) {
		const isText = TEXT_MODALITIES.includes(m);
		status.set(m, {
			modality: m,
			label: MODALITY_LABELS[m],
			state: config.mode === 'off' ? 'off' : isText ? 'checking' : 'unavailable',
			checkedAt: null,
			error: config.mode !== 'off' && !isText ? MEDIA_NOT_YET : null
		});
	}

	let insideHouse: Promise<boolean> | null = null;
	function checkInsideHouse(): Promise<boolean> {
		if (config.mode !== 'on' || !config.text) return Promise.resolve(true);
		insideHouse ??= (async () => {
			const host = new URL(config.text!.url).hostname;
			if (isIpLiteral(host)) return isPrivateAddress(host);
			if (isLocalHostname(host)) return true;
			const addresses = await lookup(host).catch(() => [] as string[]);
			return addresses.length > 0 && addresses.every(isPrivateAddress);
		})();
		return insideHouse;
	}

	function record(m: Modality, err: AiError | null): void {
		const s = status.get(m)!;
		s.checkedAt = now();
		if (!err) {
			s.state = 'available';
			s.error = null;
		} else {
			s.state = err.code === 'refused' || err.code === 'http' ? 'error' : 'unavailable';
			s.error = err.message;
		}
	}

	async function checkModality(m: 'text' | 'vision'): Promise<void> {
		if (!provider) return;
		if (!(await checkInsideHouse())) {
			record(m, new AiError('refused', OUTSIDE_HOUSE));
			status.get(m)!.state = 'error';
			return;
		}
		try {
			await provider.check(m);
			record(m, null);
		} catch (err) {
			record(m, err instanceof AiError ? err : new AiError('unavailable', String(err)));
		}
	}

	async function checkNow(): Promise<void> {
		await Promise.all([checkModality('text'), checkModality('vision')]);
	}

	async function chat<T>(req: ChatRequest<T>): Promise<T> {
		if (!provider) throw new AiError('unavailable', 'AI is not set up on this hub.');
		if (!(await checkInsideHouse())) throw new AiError('refused', OUTSIDE_HOUSE);
		return provider.chat(req);
	}

	async function test(m: Modality): Promise<TestResult> {
		const started = now();
		const done = (error: string | null): TestResult =>
			error ? { ok: false, ms: now() - started, error } : { ok: true, ms: now() - started };
		if (m !== 'text' && m !== 'vision') return done(MEDIA_NOT_YET);
		try {
			await chat({
				system: 'Answer with JSON only.',
				user:
					m === 'vision'
						? 'What colour is this picture? Reply as {"colour": "<one word>"}.'
						: 'Reply with exactly {"ok": true}.',
				image: m === 'vision' ? { mime: 'image/png', base64: TEST_PNG } : undefined,
				parse: (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null),
				fake: m === 'vision' ? { colour: 'red' } : { ok: true },
				maxTokens: 200
			});
			record(m, null);
			return done(null);
		} catch (err) {
			const e = err instanceof AiError ? err : new AiError('unavailable', String(err));
			record(m, e);
			return done(e.message);
		}
	}

	function start(): { stop: () => void } {
		for (const p of config.problems) log(`[ai] ${p}`);
		if (config.mode === 'off') {
			log('[ai] off: no HUB_AI_* settings.');
			return { stop: () => undefined };
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		let failures = 0;
		let stopped = false;
		const tick = async () => {
			await checkNow();
			failures = status.get('text')!.state === 'available' ? 0 : failures + 1;
			if (!stopped) timer = setTimeout(tick, nextCheckDelay(failures));
			timer?.unref?.();
		};
		timer = setTimeout(tick, 0);
		timer.unref?.();
		return {
			stop: () => {
				stopped = true;
				clearTimeout(timer);
			}
		};
	}

	return {
		config,
		statuses: () => MODALITIES.map((m) => ({ ...status.get(m)! })),
		isAvailable: (m) => status.get(m)!.state === 'available',
		chat,
		checkNow,
		test,
		start
	};
}

let instance: AiGateway | null = null;

/** The process-wide gateway, built from process.env on first use. */
export function getGateway(): AiGateway {
	instance ??= createGateway();
	return instance;
}

/** Starts the background Studio checks (hooks.server.ts). */
export function startAiMonitor(): { stop: () => void } {
	return getGateway().start();
}
