import { stickerResponse, transcribeStickerAudio } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const buf = await request.arrayBuffer();
	const contentType = request.headers.get('content-type') ?? 'audio/webm';
	return stickerResponse(() => transcribeStickerAudio(buf, contentType));
};
