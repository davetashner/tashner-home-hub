/**
 * Pure rules for the AI gateway (hub-rv0.6): which models are configured, which addresses count
 * as "inside the house", how often to check the Studio, and the household AI switches.
 * The contract these follow is docs/ai/studio-endpoints.md.
 */

export const MODALITIES = ['text', 'vision', 'image', 'video', 'music', 'model3d', 'tts'] as const;
export type Modality = (typeof MODALITIES)[number];

export const MODALITY_LABELS: Record<Modality, string> = {
	text: 'Writing',
	vision: 'Reading pictures',
	image: 'Pictures',
	video: 'Video',
	music: 'Music',
	model3d: '3D models',
	tts: 'Reading aloud'
};

/** Modalities served by the OpenAI-compatible text endpoint. The rest come with hub-rv0.29. */
export const TEXT_MODALITIES: readonly Modality[] = ['text', 'vision'];

export type AiMode = 'off' | 'on' | 'fake';
export type FakeBehaviour = 'ok' | 'offline' | 'slow' | 'malformed';

export interface TextEndpoint {
	/** Base URL ending in /v1, without a trailing slash. */
	url: string;
	key: string;
	model: string;
	visionModel: string | null;
}

export interface AiConfig {
	mode: AiMode;
	text: TextEndpoint | null;
	fake: FakeBehaviour;
	/** Plain-language reasons a setting was ignored, for Settings > AI. */
	problems: string[];
}

type Env = Record<string, string | undefined>;

const FAKE_BEHAVIOURS: readonly FakeBehaviour[] = ['ok', 'offline', 'slow', 'malformed'];

function trimmed(value: string | undefined): string {
	return value?.trim() ?? '';
}

function parseTextEndpoint(env: Env, problems: string[]): TextEndpoint | null {
	const raw = trimmed(env.HUB_AI_TEXT_URL);
	if (!raw) return null;
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		problems.push('HUB_AI_TEXT_URL is not a valid address.');
		return null;
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		problems.push('HUB_AI_TEXT_URL must start with http:// or https://.');
		return null;
	}
	const model = trimmed(env.HUB_AI_TEXT_MODEL);
	if (!model) {
		problems.push('HUB_AI_TEXT_MODEL is empty, so the hub does not know which model to ask.');
		return null;
	}
	return {
		url: url.toString().replace(/\/+$/, ''),
		key: trimmed(env.HUB_AI_TEXT_KEY),
		model,
		visionModel: trimmed(env.HUB_AI_VISION_MODEL) || null
	};
}

/** Reads the HUB_AI_* env vars. Nothing set means AI is off, with no problems to report. */
export function parseAiConfig(env: Env): AiConfig {
	const problems: string[] = [];
	const switchValue = trimmed(env.HUB_AI).toLowerCase();
	const fakeRaw = trimmed(env.HUB_AI_FAKE).toLowerCase() as FakeBehaviour;
	const fake = FAKE_BEHAVIOURS.includes(fakeRaw) ? fakeRaw : 'ok';
	if (switchValue === 'fake') return { mode: 'fake', text: null, fake, problems };
	if (switchValue === 'off') return { mode: 'off', text: null, fake, problems };
	const text = parseTextEndpoint(env, problems);
	return { mode: text ? 'on' : 'off', text, fake, problems };
}

function ipv4Octets(host: string): number[] | null {
	const parts = host.split('.');
	if (parts.length !== 4) return null;
	const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
	return octets.every((o) => o >= 0 && o <= 255) ? octets : null;
}

/** True for loopback, RFC 1918, link-local and IPv6 unique-local/loopback addresses. */
export function isPrivateAddress(address: string): boolean {
	const host = address.replace(/^\[|\]$/g, '').toLowerCase();
	const mapped = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
	const v4 = ipv4Octets(mapped ? mapped[1] : host);
	if (v4) {
		const [a, b] = v4;
		return (
			a === 127 ||
			a === 10 ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && b === 168) ||
			(a === 169 && b === 254)
		);
	}
	if (!host.includes(':')) return false;
	if (host === '::1') return true;
	return /^f[cd][0-9a-f]{0,2}:/.test(host) || /^fe[89ab][0-9a-f]?:/.test(host);
}

/** True for an IP literal (v4 or v6), which needs no DNS lookup. */
export function isIpLiteral(host: string): boolean {
	const bare = host.replace(/^\[|\]$/g, '');
	return ipv4Octets(bare) !== null || bare.includes(':');
}

/** Names that only resolve on the home network: localhost, mDNS (.local) and home.arpa. */
export function isLocalHostname(host: string): boolean {
	const h = host.toLowerCase().replace(/\.$/, '');
	return h === 'localhost' || h.endsWith('.local') || h.endsWith('.home.arpa');
}

export const CHECK_HEALTHY_MS = 60_000;
export const CHECK_MAX_MS = 300_000;
export const CHECK_TIMEOUT_MS = 3_000;

/** When to check again: every minute while healthy, doubling up to 5 minutes while down. */
export function nextCheckDelay(consecutiveFailures: number): number {
	if (consecutiveFailures <= 0) return CHECK_HEALTHY_MS;
	return Math.min(CHECK_MAX_MS, CHECK_HEALTHY_MS * 2 ** (consecutiveFailures - 1));
}

export interface AiSettings {
	/** Household master switch. Off until a grown-up turns it on. */
	enabled: boolean;
	features: Record<string, boolean>;
}

export const DEFAULT_AI_SETTINGS: AiSettings = { enabled: false, features: {} };

const FEATURE_ID = /^[a-z][a-z0-9-]{0,39}$/;

function parseFeatures(raw: unknown): Record<string, boolean> | null {
	if (raw === undefined) return {};
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const out: Record<string, boolean> = {};
	for (const [id, on] of Object.entries(raw)) {
		if (!FEATURE_ID.test(id) || typeof on !== 'boolean') return null;
		out[id] = on;
	}
	return out;
}

/** Stored settings, tolerating junk: anything unreadable falls back to the defaults. */
export function parseAiSettings(raw: unknown): AiSettings {
	if (!raw || typeof raw !== 'object') return { ...DEFAULT_AI_SETTINGS, features: {} };
	const r = raw as { enabled?: unknown; features?: unknown };
	return {
		enabled: r.enabled === true,
		features: parseFeatures(r.features) ?? {}
	};
}

/** Applies a grown-up's change. Returns null when the change is malformed (a 400). */
export function applyAiSettingsPatch(current: AiSettings, patch: unknown): AiSettings | null {
	if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return null;
	const p = patch as { enabled?: unknown; features?: unknown };
	if (p.enabled !== undefined && typeof p.enabled !== 'boolean') return null;
	const features = parseFeatures(p.features);
	if (!features) return null;
	if (p.enabled === undefined && Object.keys(features).length === 0) return null;
	return {
		enabled: p.enabled ?? current.enabled,
		features: { ...current.features, ...features }
	};
}

/** A feature runs only when the household switch and its own switch are both on. */
export function isFeatureOn(settings: AiSettings, id: string): boolean {
	return settings.enabled && settings.features[id] === true;
}

/**
 * Pulls the JSON value out of a model reply: tolerates ```json fences and words around it.
 * Returns undefined when there is no JSON to be found.
 */
export function extractJson(content: string): unknown {
	const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i);
	const body = (fenced ? fenced[1] : content).trim();
	const candidates = [body];
	const start = body.search(/[[{]/);
	if (start > 0) candidates.push(body.slice(start));
	for (const c of candidates) {
		const end = Math.max(c.lastIndexOf('}'), c.lastIndexOf(']'));
		const slice = end >= 0 ? c.slice(0, end + 1) : c;
		try {
			return JSON.parse(slice);
		} catch {
			// try the next candidate
		}
	}
	return undefined;
}
