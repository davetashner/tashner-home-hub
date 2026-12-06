import { json } from '@sveltejs/kit';
import { requireAdult } from '#lib/server/auth.js';
import { getAiQueue } from '#lib/server/ai/queue.js';
import type { RequestHandler } from './$types';

/** Adult only. What is running, how many jobs wait per priority, and the last 20 jobs. */
export const GET: RequestHandler = (event) => {
	requireAdult(event);
	return json(getAiQueue().summary(20));
};
