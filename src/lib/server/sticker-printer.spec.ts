import { describe, expect, it, vi } from 'vitest';
import {
	StickerError,
	deleteSticker,
	fetchStickerFile,
	generateSticker,
	listStickers,
	printSticker,
	stickerResponse,
	stickerStatus,
	transcribeStickerAudio,
	updateStickerSettings,
	uploadSticker
} from './sticker-printer.js';

const env = {
	HUB_STICKER_PRINTER_URL: 'http://studio.example:8765/',
	HUB_STICKER_PRINTER_TOKEN: 'sec'
};
const mkFetch = (fn: (url: string, init?: RequestInit) => Promise<Response>) =>
	vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
		fn(String(input), init)
	) as unknown as typeof fetch;

describe('sticker-printer server client', () => {
	it('reports not configured when URL is missing or invalid', async () => {
		expect((await stickerStatus({ env: {} })).configured).toBe(false);
		expect(
			(await stickerStatus({ env: { HUB_STICKER_PRINTER_URL: 'ftp://bad' } })).configured
		).toBe(false);
		expect(await listStickers({ env: {} })).toEqual([]);
		await expect(generateSticker({ prompt: 'cat' }, { env: {} })).rejects.toMatchObject({
			code: 'not_configured'
		});
	});

	it('fetches status and stickers with bearer token', async () => {
		const fetch = mkFetch(async (url, init) => {
			expect((init?.headers as Record<string, string>).authorization).toBe('Bearer sec');
			if (url.endsWith('/api/status')) {
				return new Response(
					JSON.stringify({
						printer: { online: true, state: 'idle', battery_percent: 88 },
						busy: null,
						last_error: null,
						settings: null,
						styles: [],
						models: [],
						sticker_count: 1
					})
				);
			}
			return new Response(JSON.stringify({ stickers: [{ id: 's_1234', prompt: 'cat' }] }));
		});

		const st = await stickerStatus({ env, fetch });
		expect(st.configured).toBe(true);
		expect(st.reachable).toBe(true);
		expect(st.printer.online).toBe(true);
		expect(st.sticker_count).toBe(1);

		const list = await listStickers({ env, fetch });
		expect(list).toHaveLength(1);
	});

	it('handles network failures and HTTP errors cleanly', async () => {
		const boom = mkFetch(async () => {
			throw new Error('ECONNREFUSED');
		});
		const st = await stickerStatus({ env, fetch: boom });
		expect(st.configured).toBe(true);
		expect(st.reachable).toBe(false);
		expect(await listStickers({ env, fetch: boom })).toEqual([]);
		await expect(printSticker('s_1234', { env, fetch: boom })).rejects.toMatchObject({
			code: 'unreachable'
		});

		const unauth = mkFetch(async () => new Response('{}', { status: 401 }));
		await expect(printSticker('s_1234', { env, fetch: unauth })).rejects.toMatchObject({
			code: 'not_configured'
		});

		const offline = mkFetch(
			async () => new Response(JSON.stringify({ error: 'Printer offline' }), { status: 503 })
		);
		await expect(printSticker('s_1234', { env, fetch: offline })).rejects.toMatchObject({
			code: 'failed',
			message: 'Printer offline'
		});
	});

	it('validates inputs and forwards generate, upload, print, delete, settings, transcribe, files', async () => {
		await expect(generateSticker({ prompt: '' }, { env })).rejects.toMatchObject({
			code: 'invalid'
		});
		await expect(uploadSticker({ image_base64: 'short' }, { env })).rejects.toMatchObject({
			code: 'invalid'
		});
		await expect(printSticker('../bad', { env })).rejects.toMatchObject({ code: 'invalid' });
		await expect(deleteSticker('../bad', { env })).rejects.toMatchObject({ code: 'invalid' });
		await expect(
			transcribeStickerAudio(new ArrayBuffer(0), 'audio/webm', { env })
		).rejects.toMatchObject({ code: 'invalid' });

		const fetch = mkFetch(async (url) => {
			if (url.endsWith('.png')) {
				return new Response(new Uint8Array([1, 2, 3]), {
					headers: { 'content-type': 'image/png' }
				});
			}
			return new Response(JSON.stringify({ ok: true, text: 'unicorn' }));
		});

		await expect(
			generateSticker(
				{ prompt: 'unicorn', style: 'coloring', model: 'z-image-turbo', print: true },
				{ env, fetch }
			)
		).resolves.toMatchObject({ ok: true });
		await expect(
			uploadSticker(
				{ image_base64: 'data:image/png;base64,' + 'A'.repeat(40), print: true },
				{ env, fetch }
			)
		).resolves.toMatchObject({ ok: true });
		await expect(printSticker('s_1234', { env, fetch })).resolves.toMatchObject({ ok: true });
		await expect(deleteSticker('s_1234', { env, fetch })).resolves.toMatchObject({ ok: true });
		await expect(updateStickerSettings({ volume: 50 }, { env, fetch })).resolves.toMatchObject({
			ok: true
		});
		await expect(
			transcribeStickerAudio(new Uint8Array([1, 2, 3]).buffer, 'audio/webm', { env, fetch })
		).resolves.toMatchObject({ text: 'unicorn' });

		const imgRes = await fetchStickerFile('s_1234', 'image.png', { env, fetch });
		expect(imgRes.status).toBe(200);
		expect(imgRes.headers.get('content-type')).toBe('image/png');
		expect((await fetchStickerFile('../bad', 'image.png', { env, fetch })).status).toBe(404);
		expect((await fetchStickerFile('s_1234', 'meta.json', { env, fetch })).status).toBe(404);
		expect((await fetchStickerFile('s_1234', 'image.png', { env: {}, fetch })).status).toBe(503);
	});

	it('maps StickerError into JSON responses', async () => {
		const res = await stickerResponse(async () => {
			throw new StickerError('failed', 'Printer sleeping');
		});
		expect(res.status).toBe(409);
		expect(await res.json()).toEqual({ code: 'failed', message: 'Printer sleeping' });
	});
});
