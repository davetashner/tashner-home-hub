import { stickerResponse, uploadSticker } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	return stickerResponse(() =>
		uploadSticker({
			image_base64: body.image_base64,
			caption: body.caption,
			dither: body.dither,
			source: body.source,
			print: body.print
		})
	);
};
