import { generateSticker, stickerResponse } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	return stickerResponse(() =>
		generateSticker({
			prompt: body.prompt,
			style: body.style,
			model: body.model,
			print: body.print
		})
	);
};
