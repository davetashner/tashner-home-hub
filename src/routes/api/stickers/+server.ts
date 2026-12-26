import { json } from '@sveltejs/kit';
import { listStickers, stickerStatus } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

/** Printer status + sticker gallery. Open to kids and wall screens. */
export const GET: RequestHandler = async () => {
	const status = await stickerStatus();
	const stickers = status.configured && status.reachable ? await listStickers() : [];
	return json({ ...status, stickers }, { headers: { 'cache-control': 'no-store' } });
};
