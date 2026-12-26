import { describe, expect, it, vi } from 'vitest';
import {
	buildDrawingStickerPayload,
	bytesToDataUrl,
	imageSrcToDataUrl,
	printDrawingAsSticker,
	stickerCaption
} from './drawing-sticker.js';

const SAMPLE_DATA_URL = 'data:image/png;base64,' + 'A'.repeat(48);

describe('drawing-sticker helpers', () => {
	it('formats friendly author captions', () => {
		expect(stickerCaption('Maya')).toBe("Maya's drawing");
		expect(stickerCaption('Lucas')).toBe("Lucas' drawing");
		expect(stickerCaption('  ')).toBe('Hub Drawing');
		expect(stickerCaption(null)).toBe('Hub Drawing');
	});

	it('encodes raw image bytes into a base64 data URL', () => {
		const url = bytesToDataUrl(new Uint8Array([137, 80, 78, 71]), 'image/png');
		expect(url).toBe('data:image/png;base64,iVBORw==');
	});

	it('validates and builds sticker upload payloads', () => {
		expect(buildDrawingStickerPayload('')).toBeNull();
		expect(buildDrawingStickerPayload('not-a-data-url-at-all-even-if-very-long-string')).toBeNull();
		expect(buildDrawingStickerPayload(SAMPLE_DATA_URL, { authorName: 'Sam' })).toEqual({
			image_base64: SAMPLE_DATA_URL,
			caption: "Sam's drawing",
			dither: 'atkinson',
			source: 'drawing',
			print: true
		});
		expect(
			buildDrawingStickerPayload(SAMPLE_DATA_URL, { print: false, dither: 'lineart' })
		).toMatchObject({
			caption: 'Hub Drawing',
			dither: 'lineart',
			print: false
		});
	});

	it('passes through inline data URLs and fetches image routes', async () => {
		expect(await imageSrcToDataUrl('')).toBeNull();
		expect(await imageSrcToDataUrl(SAMPLE_DATA_URL)).toBe(SAMPLE_DATA_URL);

		const okFetch = vi.fn(
			async () =>
				new Response(new Uint8Array([1, 2, 3, 4]), {
					status: 200,
					headers: { 'content-type': 'image/png; charset=binary' }
				})
		);
		expect(await imageSrcToDataUrl('/api/notes/n1/image', okFetch as unknown as typeof fetch)).toBe(
			'data:image/png;base64,AQIDBA=='
		);

		const failFetch = vi.fn(async () => new Response('nope', { status: 404 }));
		expect(
			await imageSrcToDataUrl('/api/notes/missing/image', failFetch as unknown as typeof fetch)
		).toBeNull();

		const nonImgFetch = vi.fn(
			async () => new Response('hello', { status: 200, headers: { 'content-type': 'text/plain' } })
		);
		expect(
			await imageSrcToDataUrl('/api/notes/bad/image', nonImgFetch as unknown as typeof fetch)
		).toBeNull();

		const throwFetch = vi.fn(async () => {
			throw new Error('offline');
		});
		expect(
			await imageSrcToDataUrl('/api/notes/err/image', throwFetch as unknown as typeof fetch)
		).toBeNull();
	});

	it('uploads and prints a drawing via /api/stickers/upload', async () => {
		const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			if (url === '/api/drawings/posted/d1/image') {
				return new Response(new Uint8Array(40).fill(7), {
					status: 200,
					headers: { 'content-type': 'image/png' }
				});
			}
			expect(url).toBe('/api/stickers/upload');
			const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
			expect(body).toMatchObject({
				caption: "Maya's drawing",
				dither: 'atkinson',
				source: 'drawing',
				print: true
			});
			expect(String(body.image_base64)).toMatch(/^data:image\/png;base64,/);
			return new Response(
				JSON.stringify({
					sticker: { id: 'st_1', prompt: "Maya's drawing" },
					print: { ok: true }
				}),
				{ status: 200, headers: { 'content-type': 'application/json' } }
			);
		});

		const result = await printDrawingAsSticker('/api/drawings/posted/d1/image', {
			authorName: 'Maya',
			fetcher: mockFetch as unknown as typeof fetch
		});
		expect(result).toMatchObject({
			ok: true,
			printed: true,
			message: 'Sent to the sticker printer!'
		});
		expect(result.sticker?.id).toBe('st_1');
	});

	it('handles preview-only upload and server errors cleanly', async () => {
		const previewFetch = vi.fn(
			async () =>
				new Response(JSON.stringify({ sticker: { id: 'st_2' }, print: null }), {
					status: 200,
					headers: { 'content-type': 'application/json' }
				})
		);
		const preview = await printDrawingAsSticker(SAMPLE_DATA_URL, {
			print: false,
			fetcher: previewFetch as unknown as typeof fetch
		});
		expect(preview).toMatchObject({ ok: true, printed: false });

		const errFetch = vi.fn(
			async () =>
				new Response(JSON.stringify({ message: 'Printer sleeping' }), {
					status: 409,
					headers: { 'content-type': 'application/json' }
				})
		);
		const err = await printDrawingAsSticker(SAMPLE_DATA_URL, {
			fetcher: errFetch as unknown as typeof fetch
		});
		expect(err).toEqual({ ok: false, printed: false, message: 'Printer sleeping' });

		const bad = await printDrawingAsSticker('');
		expect(bad.ok).toBe(false);
	});
});
