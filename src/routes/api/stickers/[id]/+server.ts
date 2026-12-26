import { requireAdult } from '#lib/server/auth.js';
import { deleteSticker, stickerResponse } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const DELETE: RequestHandler = (event) => {
	requireAdult(event);
	return stickerResponse(() => deleteSticker(event.params.id));
};
