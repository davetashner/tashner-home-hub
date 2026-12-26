import { requireAdult } from '#lib/server/auth.js';
import { stickerResponse, updateStickerSettings } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async (event) => {
	requireAdult(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	return stickerResponse(() => updateStickerSettings(body));
};
