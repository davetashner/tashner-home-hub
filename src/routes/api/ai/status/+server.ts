import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.js';
import { requireAdult } from '#lib/server/auth.js';
import { getGateway } from '#lib/server/ai/gateway.js';
import { AI_FEATURES, readAiSettings } from '#lib/server/ai/settings.js';
import type { RequestHandler } from './$types';

/** Adult only. What is set up, what the Studio is answering, and the household AI switches. */
export const GET: RequestHandler = (event) => {
	requireAdult(event);
	const gateway = getGateway();
	const settings = readAiSettings(getDb());
	return json({
		mode: gateway.config.mode,
		problems: gateway.config.problems,
		enabled: settings.enabled,
		features: AI_FEATURES.map((f) => ({ ...f, on: settings.features[f.id] === true })),
		modalities: gateway.statuses()
	});
};
