/**
 * Local AI Sticker Printer daemon client.
 * Configure with HUB_STICKER_PRINTER_URL (e.g. http://studio.local:8765) and optional
 * HUB_STICKER_PRINTER_TOKEN.
 */
import { json } from '@sveltejs/kit';
import {
	isValidStickerFileKind,
	validateCharacterId,
	validateCharacterName,
	validateStickerId,
	validateStickerPrompt,
	type StickerCharacter,
	type StickerItem,
	type StickerStatusPayload
} from '#lib/domain/stickers.js';

export type StickerErrorCode = 'not_configured' | 'unreachable' | 'failed' | 'invalid';

export class StickerError extends Error {
	constructor(
		readonly code: StickerErrorCode,
		message: string
	) {
		super(message);
		this.name = 'StickerError';
	}
}

export interface StickerDeps {
	env?: NodeJS.ProcessEnv;
	fetch?: typeof fetch;
}

const TIMEOUT = {
	status: 4_000,
	list: 5_000,
	print: 30_000,
	gen: 120_000,
	stt: 60_000,
	file: 10_000
};

function target(env: NodeJS.ProcessEnv): { url: string; token: string | null } | null {
	const url = env.HUB_STICKER_PRINTER_URL?.trim().replace(/\/+$/, '');
	if (!url || !/^https?:\/\//.test(url)) return null;
	return { url, token: env.HUB_STICKER_PRINTER_TOKEN?.trim() || null };
}

const headers = (token: string | null, extra: Record<string, string> = {}) => ({
	...(token ? { authorization: `Bearer ${token}` } : {}),
	...extra
});

async function callJson(
	path: string,
	init: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; timeout: number },
	deps: StickerDeps
): Promise<unknown> {
	const t = target(deps.env ?? process.env);
	if (!t) throw new StickerError('not_configured', 'Sticker printer server is not configured');

	let res: Response;
	try {
		res = await (deps.fetch ?? fetch)(t.url + path, {
			method: init.method,
			headers: headers(
				t.token,
				init.body === undefined ? {} : { 'content-type': 'application/json' }
			),
			body: init.body === undefined ? undefined : JSON.stringify(init.body),
			signal: AbortSignal.timeout(init.timeout)
		});
	} catch {
		throw new StickerError('unreachable', 'Could not reach the sticker printer server');
	}

	const body: unknown = await res.json().catch(() => null);
	if (res.status === 401)
		throw new StickerError('not_configured', 'Sticker printer server rejected the hub token');
	if (res.status === 400 || res.status === 404 || res.status === 503) {
		const msg =
			typeof (body as { error?: unknown } | null)?.error === 'string'
				? (body as { error: string }).error
				: 'Sticker printer request failed';
		throw new StickerError(res.status === 400 ? 'invalid' : 'failed', msg);
	}
	if (!res.ok) throw new StickerError('unreachable', 'Sticker printer server returned an error');
	return body;
}

const emptyStatus = (configured: boolean): StickerStatusPayload => ({
	configured,
	reachable: false,
	printer: { online: false, state: 'offline' },
	busy: null,
	last_error: null,
	settings: null,
	styles: [],
	models: [],
	sticker_count: 0
});

export async function stickerStatus(deps: StickerDeps = {}): Promise<StickerStatusPayload> {
	if (!target(deps.env ?? process.env)) return emptyStatus(false);
	try {
		const raw = (await callJson(
			'/api/status',
			{ method: 'GET', timeout: TIMEOUT.status },
			deps
		)) as Partial<StickerStatusPayload>;
		return {
			configured: true,
			reachable: true,
			printer: raw.printer ?? { online: false, state: 'offline' },
			busy: raw.busy ?? null,
			last_error: raw.last_error ?? null,
			settings: raw.settings ?? null,
			styles: Array.isArray(raw.styles) ? raw.styles : [],
			models: Array.isArray(raw.models) ? raw.models : [],
			sticker_count: typeof raw.sticker_count === 'number' ? raw.sticker_count : 0
		};
	} catch {
		return emptyStatus(true);
	}
}

export async function listStickers(deps: StickerDeps = {}): Promise<StickerItem[]> {
	if (!target(deps.env ?? process.env)) return [];
	try {
		const raw = (await callJson(
			'/api/stickers',
			{ method: 'GET', timeout: TIMEOUT.list },
			deps
		)) as {
			stickers?: unknown;
		};
		return Array.isArray(raw?.stickers) ? (raw.stickers as StickerItem[]) : [];
	} catch {
		return [];
	}
}

export async function generateSticker(
	input: { prompt: unknown; style?: unknown; model?: unknown; print?: unknown },
	deps: StickerDeps = {}
): Promise<unknown> {
	const prompt = validateStickerPrompt(input.prompt);
	if (!prompt) throw new StickerError('invalid', 'Please enter a sticker idea first');
	const body: Record<string, unknown> = { prompt, print: input.print === true };
	if (typeof input.style === 'string' && input.style.trim()) body.style = input.style.trim();
	if (typeof input.model === 'string' && input.model.trim()) body.model = input.model.trim();
	return callJson('/api/generate', { method: 'POST', body, timeout: TIMEOUT.gen }, deps);
}

export async function uploadSticker(
	input: {
		image_base64: unknown;
		caption?: unknown;
		dither?: unknown;
		source?: unknown;
		print?: unknown;
	},
	deps: StickerDeps = {}
): Promise<unknown> {
	if (typeof input.image_base64 !== 'string' || input.image_base64.length < 32)
		throw new StickerError('invalid', 'Image data is required');
	return callJson(
		'/api/upload',
		{
			method: 'POST',
			body: {
				image_base64: input.image_base64,
				caption: typeof input.caption === 'string' ? input.caption.slice(0, 120) : 'Custom Drawing',
				dither: typeof input.dither === 'string' ? input.dither : 'atkinson',
				source: typeof input.source === 'string' ? input.source : 'hub',
				print: input.print === true
			},
			timeout: TIMEOUT.print
		},
		deps
	);
}

export async function printSticker(id: unknown, deps: StickerDeps = {}): Promise<unknown> {
	const cleanId = validateStickerId(id);
	if (!cleanId) throw new StickerError('invalid', 'Invalid sticker id');
	return callJson(
		`/api/stickers/${encodeURIComponent(cleanId)}/print`,
		{ method: 'POST', body: {}, timeout: TIMEOUT.print },
		deps
	);
}

export async function deleteSticker(id: unknown, deps: StickerDeps = {}): Promise<unknown> {
	const cleanId = validateStickerId(id);
	if (!cleanId) throw new StickerError('invalid', 'Invalid sticker id');
	return callJson(
		`/api/stickers/${encodeURIComponent(cleanId)}`,
		{ method: 'DELETE', timeout: TIMEOUT.status },
		deps
	);
}

export const updateStickerSettings = (
	patch: Record<string, unknown>,
	deps: StickerDeps = {}
): Promise<unknown> =>
	callJson('/api/settings', { method: 'PATCH', body: patch, timeout: TIMEOUT.status }, deps);

export async function transcribeStickerAudio(
	audio: ArrayBuffer,
	contentType: string,
	deps: StickerDeps = {}
): Promise<unknown> {
	const t = target(deps.env ?? process.env);
	if (!t) throw new StickerError('not_configured', 'Sticker printer server is not configured');
	if (audio.byteLength === 0) throw new StickerError('invalid', 'No audio recorded');
	let res: Response;
	try {
		res = await (deps.fetch ?? fetch)(t.url + '/api/transcribe', {
			method: 'POST',
			headers: headers(t.token, { 'content-type': contentType || 'audio/webm' }),
			body: audio,
			signal: AbortSignal.timeout(TIMEOUT.stt)
		});
	} catch {
		throw new StickerError('unreachable', 'Could not reach the sticker printer server');
	}
	const body: unknown = await res.json().catch(() => null);
	if (!res.ok) {
		const msg =
			typeof (body as { error?: unknown } | null)?.error === 'string'
				? (body as { error: string }).error
				: 'Could not transcribe voice clip';
		throw new StickerError('failed', msg);
	}
	return body;
}

export async function listCharacters(deps: StickerDeps = {}): Promise<StickerCharacter[]> {
	try {
		const raw = (await callJson(
			'/api/characters',
			{ method: 'GET', timeout: TIMEOUT.list },
			deps
		)) as {
			characters?: unknown;
		};
		return Array.isArray(raw?.characters) ? (raw.characters as StickerCharacter[]) : [];
	} catch {
		return [];
	}
}

export async function createCharacter(
	input: {
		name: unknown;
		image_base64: unknown;
		description?: unknown;
		aliases?: unknown;
		remove_background?: unknown;
	},
	deps: StickerDeps = {}
): Promise<unknown> {
	const name = validateCharacterName(input.name);
	if (!name) throw new StickerError('invalid', 'Character name is required (1–48 characters)');
	if (typeof input.image_base64 !== 'string' || input.image_base64.length < 32)
		throw new StickerError('invalid', 'Character photo is required');
	const body: Record<string, unknown> = {
		name,
		image_base64: input.image_base64,
		remove_background: input.remove_background !== false
	};
	if (typeof input.description === 'string' && input.description.trim()) {
		body.description = input.description.trim().slice(0, 240);
	}
	if (Array.isArray(input.aliases) || typeof input.aliases === 'string') {
		body.aliases = input.aliases;
	}
	return callJson('/api/characters', { method: 'POST', body, timeout: TIMEOUT.print }, deps);
}

export async function deleteCharacter(id: unknown, deps: StickerDeps = {}): Promise<unknown> {
	const cleanId = validateCharacterId(id);
	if (!cleanId) throw new StickerError('invalid', 'Invalid character id');
	return callJson(
		`/api/characters/${encodeURIComponent(cleanId)}`,
		{ method: 'DELETE', timeout: TIMEOUT.status },
		deps
	);
}

export async function fetchCharacterImage(id: unknown, deps: StickerDeps = {}): Promise<Response> {
	const cleanId = validateCharacterId(id);
	if (!cleanId) return new Response('Not found', { status: 404 });
	const t = target(deps.env ?? process.env);
	if (!t) return new Response('Not configured', { status: 503 });
	let res: Response;
	try {
		res = await (deps.fetch ?? fetch)(
			`${t.url}/api/characters/${encodeURIComponent(cleanId)}/image.png`,
			{ method: 'GET', headers: headers(t.token), signal: AbortSignal.timeout(TIMEOUT.file) }
		);
	} catch {
		return new Response('Unreachable', { status: 502 });
	}
	if (!res.ok) return new Response('Not found', { status: res.status });
	return new Response(res.body, {
		status: 200,
		headers: {
			'content-type': res.headers.get('content-type') ?? 'image/png',
			'cache-control': 'no-cache'
		}
	});
}

export async function fetchStickerFile(
	id: unknown,
	kind: unknown,
	deps: StickerDeps = {}
): Promise<Response> {
	const cleanId = validateStickerId(id);
	if (!cleanId || !isValidStickerFileKind(kind)) return new Response('Not found', { status: 404 });
	const t = target(deps.env ?? process.env);
	if (!t) return new Response('Not configured', { status: 503 });
	let res: Response;
	try {
		res = await (deps.fetch ?? fetch)(
			`${t.url}/api/stickers/${encodeURIComponent(cleanId)}/${encodeURIComponent(kind)}`,
			{ method: 'GET', headers: headers(t.token), signal: AbortSignal.timeout(TIMEOUT.file) }
		);
	} catch {
		return new Response('Unreachable', { status: 502 });
	}
	if (!res.ok) return new Response('Not found', { status: res.status });
	return new Response(res.body, {
		status: 200,
		headers: {
			'content-type': res.headers.get('content-type') ?? 'image/png',
			'cache-control': 'public, max-age=3600'
		}
	});
}

const STATUS = { not_configured: 503, unreachable: 502, failed: 409, invalid: 400 } as const;

export async function stickerResponse(fn: () => Promise<unknown>): Promise<Response> {
	try {
		return json(await fn());
	} catch (e) {
		if (e instanceof StickerError)
			return json({ code: e.code, message: e.message }, { status: STATUS[e.code] });
		throw e;
	}
}
