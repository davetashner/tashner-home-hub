import { printSticker, stickerResponse } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params }) =>
	stickerResponse(() => printSticker(params.id));
