import { error, json } from '@sveltejs/kit';
import { getAiQueue } from '#lib/server/ai/queue.js';
import type { RequestHandler } from './$types';

/**
 * `GET /api/ai/jobs/:id`: a job's status, for the screen that started it (after a reload or a
 * dropped SSE connection). Kids and the wall display have no session, so the random job id is the
 * permission: only the device that enqueued it knows it. The view never includes the input.
 */
export const GET: RequestHandler = ({ params }) => {
	const view = getAiQueue().view(params.id);
	if (!view) error(404, 'No such job');
	return json(view);
};

/** `DELETE /api/ai/jobs/:id`: cancels a queued or running job; a running job's result is dropped. */
export const DELETE: RequestHandler = ({ params }) => {
	const queue = getAiQueue();
	if (!queue.view(params.id)) error(404, 'No such job');
	if (!queue.cancel(params.id)) error(409, 'This job has already finished');
	return json(queue.view(params.id));
};
