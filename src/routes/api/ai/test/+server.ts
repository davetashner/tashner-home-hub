import { error, json } from '@sveltejs/kit';
import { requireAdult } from '#lib/server/auth.js';
import { getGateway } from '#lib/server/ai/gateway.js';
import { MODALITIES, type Modality } from '#lib/server/domain/ai-config.js';
import type { RequestHandler } from './$types';

/** Adult only. Runs one tiny job for a modality and says how it went. */
export const POST: RequestHandler = async (event) => {
	requireAdult(event);
	const body = (await event.request.json().catch(() => null)) as { modality?: unknown } | null;
	const modality = body?.modality as Modality;
	if (!MODALITIES.includes(modality)) error(400, 'Unknown modality');
	const gateway = getGateway();
	const result = await gateway.test(modality);
	return json({ result, status: gateway.statuses().find((s) => s.modality === modality) });
};
