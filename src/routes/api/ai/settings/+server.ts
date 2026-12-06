import { error, json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.js';
import { requireAdult } from '#lib/server/auth.js';
import { saveAiSettings } from '#lib/server/ai/settings.js';
import type { RequestHandler } from './$types';

/** Adult only. Turns the household AI switch or a feature switch on or off. */
export const PATCH: RequestHandler = async (event) => {
	requireAdult(event);
	const body = await event.request.json().catch(() => null);
	const next = saveAiSettings(getDb(), body);
	if (!next) error(400, 'Expected { enabled?: boolean, features?: { [id]: boolean } }');
	return json(next);
};
