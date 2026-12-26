/**
 * Pure helpers for turning an existing hub drawing (board note, art book entry,
 * saved drawing, or active canvas PNG) into a printable sticker payload.
 * No framework imports; testable under Node.
 */
import { errorMessage, safeFetch } from './api-error.js';
import type { StickerDither, StickerItem } from './stickers.js';

export const DRAWING_STICKER_DITHER: StickerDither = 'atkinson';
export const DRAWING_STICKER_SOURCE = 'drawing';

export interface DrawingStickerPayload {
	image_base64: string;
	caption: string;
	dither: StickerDither;
	source: string;
	print: boolean;
}

export interface PrintDrawingResult {
	ok: boolean;
	printed: boolean;
	sticker?: StickerItem;
	message: string;
}

/** Friendly sticker caption derived from the drawing's author (or a fallback). */
export function stickerCaption(authorName?: string | null): string {
	const clean = typeof authorName === 'string' ? authorName.trim().replace(/\s+/g, ' ') : '';
	if (!clean) return 'Hub Drawing';
	const suffix = /s$/i.test(clean) ? "'" : "'s";
	return `${clean}${suffix} drawing`.slice(0, 120);
}

/** Encodes raw image bytes into a `data:<mime>;base64,...` URL without call-stack limits. */
export function bytesToDataUrl(bytes: Uint8Array, mime = 'image/png'): string {
	const chunkSize = 0x8000;
	let binary = '';
	for (let i = 0; i < bytes.length; i += chunkSize) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
	}
	return `data:${mime};base64,${btoa(binary)}`;
}

/** Builds the JSON body for `POST /api/stickers/upload`, or null when the image data is invalid. */
export function buildDrawingStickerPayload(
	imageBase64: string,
	opts: { authorName?: string | null; print?: boolean; dither?: StickerDither } = {}
): DrawingStickerPayload | null {
	const trimmed = imageBase64.trim();
	if (trimmed.length < 32) return null;
	if (!/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return null;
	return {
		image_base64: trimmed,
		caption: stickerCaption(opts.authorName),
		dither: opts.dither ?? DRAWING_STICKER_DITHER,
		source: DRAWING_STICKER_SOURCE,
		print: opts.print !== false
	};
}

export type DrawingFetcher = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Resolves either an inline `data:image/...` URL or a same-origin image URL
 * (`/api/notes/.../image`, `/api/drawings/posted/.../image`) to a base64 data URL.
 */
export async function imageSrcToDataUrl(
	src: string,
	fetcher: DrawingFetcher = fetch
): Promise<string | null> {
	const trimmed = src.trim();
	if (!trimmed) return null;
	if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(trimmed)) return trimmed;
	try {
		const res = await fetcher(trimmed);
		if (!res.ok) return null;
		const mime = res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/png';
		if (!mime.startsWith('image/')) return null;
		const bytes = new Uint8Array(await res.arrayBuffer());
		if (bytes.length === 0) return null;
		return bytesToDataUrl(bytes, mime);
	} catch {
		return null;
	}
}

/** Uploads an existing drawing image to `/api/stickers/upload` and optionally prints it right away. */
export async function printDrawingAsSticker(
	src: string,
	opts: {
		authorName?: string | null;
		print?: boolean;
		dither?: StickerDither;
		fetcher?: DrawingFetcher;
	} = {}
): Promise<PrintDrawingResult> {
	const fetcher = opts.fetcher ?? safeFetch;
	const dataUrl = await imageSrcToDataUrl(src, fetcher);
	const payload = dataUrl ? buildDrawingStickerPayload(dataUrl, opts) : null;
	if (!payload) {
		return { ok: false, printed: false, message: 'Could not read that drawing image.' };
	}
	const res = await fetcher('/api/stickers/upload', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(payload)
	});
	if (!res.ok) {
		return { ok: false, printed: false, message: await errorMessage(res) };
	}
	const body = (await res.json().catch(() => null)) as {
		sticker?: StickerItem;
		print?: { ok?: boolean } | null;
	} | null;
	const printed = payload.print && body?.print?.ok !== false;
	return {
		ok: true,
		printed,
		sticker: body?.sticker,
		message: printed ? 'Sent to the sticker printer!' : 'Saved to Stickers — tap Print when ready.'
	};
}
