import { json } from '@sveltejs/kit';
import { listCharacters, listStickers, stickerStatus } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

/** Printer status + sticker gallery + saved characters. Open to kids and wall screens. */
export const GET: RequestHandler = async () => {
	const status = await stickerStatus();
	const [stickers, characters] =
		status.configured && status.reachable
			? await Promise.all([listStickers(), listCharacters()])
			: [[], []];
	return json({ ...status, stickers, characters }, { headers: { 'cache-control': 'no-store' } });
};
