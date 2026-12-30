import { requireAdult } from '#lib/server/auth.js';
import { deleteCharacter, stickerResponse } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const DELETE: RequestHandler = (event) => {
	requireAdult(event);
	return stickerResponse(() => deleteCharacter(event.params.id));
};
