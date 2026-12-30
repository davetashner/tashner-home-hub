import { afterEach, describe, expect, it, vi } from 'vitest';

const root = await import('./stickers/+server.js');
const gen = await import('./stickers/generate/+server.js');
const up = await import('./stickers/upload/+server.js');
const stt = await import('./stickers/transcribe/+server.js');
const print = await import('./stickers/[id]/print/+server.js');
const file = await import('./stickers/[id]/[kind]/+server.js');
const del = await import('./stickers/[id]/+server.js');
const settings = await import('./stickers/settings/+server.js');
const chars = await import('./stickers/characters/+server.js');
const charDel = await import('./stickers/characters/[id]/+server.js');
const charImg = await import('./stickers/characters/[id]/image.png/+server.js');

const ev = (over: Record<string, unknown>) => over as never;
const adult = { locals: { adult: { id: 'a1', name: 'Adult' } } };
const jsonReq = (method: string, body: unknown) =>
	new Request('http://h/x', { method, body: JSON.stringify(body) });

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

describe('sticker API routes', () => {
	it('returns not-configured cleanly and blocks non-adults on delete/settings', async () => {
		vi.stubEnv('HUB_STICKER_PRINTER_URL', '');
		const res = await root.GET(ev({ locals: {} }));
		expect(await res.json()).toMatchObject({ configured: false, stickers: [], characters: [] });
		expect(() => del.DELETE(ev({ locals: {}, params: { id: 's_1234' } }))).toThrow();
		expect(() => charDel.DELETE(ev({ locals: {}, params: { id: 'sparky' } }))).toThrow();
		await expect(
			settings.PATCH(ev({ locals: {}, request: jsonReq('PATCH', { volume: 50 }) }))
		).rejects.toBeDefined();
	});

	it('proxies generate, upload, transcribe, print, file, delete, and settings', async () => {
		vi.stubEnv('HUB_STICKER_PRINTER_URL', 'http://studio.example:8765');
		const fetch = vi.fn(async (url: string) => {
			if (url.endsWith('/api/status')) {
				return new Response(
					JSON.stringify({
						printer: { online: true, state: 'idle' },
						styles: [],
						models: [],
						sticker_count: 1
					})
				);
			}
			if (url.endsWith('/api/stickers')) {
				return new Response(JSON.stringify({ stickers: [{ id: 's_1234', prompt: 'cat' }] }));
			}
			if (url.endsWith('/api/characters')) {
				return new Response(
					JSON.stringify({
						characters: [
							{
								id: 'sparky',
								name: 'Sparky',
								aliases: ['sparky'],
								image: 'sparky.png',
								description: 'bear'
							}
						],
						character: {
							id: 'sparky',
							name: 'Sparky',
							aliases: ['sparky'],
							image: 'sparky.png',
							description: 'bear'
						}
					})
				);
			}
			if (url.endsWith('/image.png')) {
				return new Response(new Uint8Array([9, 8]), { headers: { 'content-type': 'image/png' } });
			}
			return new Response(JSON.stringify({ ok: true, text: 'cat' }));
		});
		vi.stubGlobal('fetch', fetch);

		const listing = await (await root.GET(ev({ locals: {} }))).json();
		expect(listing).toMatchObject({ configured: true, reachable: true });
		expect(listing.stickers).toHaveLength(1);
		expect(listing.characters).toHaveLength(1);

		expect((await chars.GET(ev({}))).status).toBe(200);
		expect(
			(
				await chars.POST(
					ev({
						request: jsonReq('POST', {
							name: 'Sparky',
							description: 'bear',
							image_base64: 'data:image/png;base64,' + 'A'.repeat(40)
						})
					})
				)
			).status
		).toBe(200);
		expect((await charImg.GET(ev({ params: { id: 'sparky' } }))).status).toBe(200);
		expect((await charDel.DELETE(ev({ ...adult, params: { id: 'sparky' } }))).status).toBe(200);

		expect((await gen.POST(ev({ request: jsonReq('POST', { prompt: 'cat' }) }))).status).toBe(200);
		expect(
			(
				await up.POST(
					ev({
						request: jsonReq('POST', { image_base64: 'data:image/png;base64,' + 'A'.repeat(40) })
					})
				)
			).status
		).toBe(200);
		expect(
			(
				await stt.POST(
					ev({
						request: new Request('http://h/x', { method: 'POST', body: new Uint8Array([1, 2]) })
					})
				)
			).status
		).toBe(200);
		expect((await print.POST(ev({ params: { id: 's_1234' } }))).status).toBe(200);
		expect((await file.GET(ev({ params: { id: 's_1234', kind: 'image.png' } }))).status).toBe(200);
		expect((await del.DELETE(ev({ ...adult, params: { id: 's_1234' } }))).status).toBe(200);
		expect(
			(await settings.PATCH(ev({ ...adult, request: jsonReq('PATCH', { volume: 60 }) }))).status
		).toBe(200);
	});
});
