import { json } from '@sveltejs/kit';
import { createCharacter, listCharacters, stickerResponse } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	const characters = await listCharacters();
	return json({ characters }, { headers: { 'cache-control': 'no-store' } });
};

export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	return stickerResponse(() =>
		createCharacter({
			name: body.name,
			image_base64: body.image_base64,
			description: body.description,
			aliases: body.aliases,
			remove_background: body.remove_background
		})
	);
};
