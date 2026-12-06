import { error, json } from '@sveltejs/kit';
import { requireAdult } from '#lib/server/auth.js';
import { getAiQueue } from '#lib/server/ai/queue.js';
import type { RequestHandler } from './$types';

/** Adult only. Puts a failed or expired job back in the queue. */
export const POST: RequestHandler = (event) => {
	requireAdult(event);
	const queue = getAiQueue();
	if (!queue.view(event.params.id)) error(404, 'No such job');
	if (!queue.retry(event.params.id)) error(409, 'Only failed or expired jobs can be retried');
	return json(queue.view(event.params.id));
};
