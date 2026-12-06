import { error } from '@sveltejs/kit';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { getAiQueue } from '#lib/server/ai/queue.js';
import type { RequestHandler } from './$types';

/** Types a browser may show inline. Anything else (say, HTML from a confused model) downloads. */
const INLINE =
	/^(image\/(png|jpeg|webp)|video\/mp4|audio\/(mpeg|wav|flac)|application\/json|text\/plain)$/;

/**
 * `GET /api/ai/assets/:id`: a generated file. Open to the LAN like photos (the wall display has no
 * session; the LAN gate is in hooks.server.ts). A file's bytes never change, so it caches for a year.
 */
export const GET: RequestHandler = ({ params, request }) => {
	const asset = getAiQueue().asset(params.id);
	if (!asset) error(404, 'No such file');
	const etag = `"${asset.sha256}"`;
	const inline = INLINE.test(asset.mime);
	const headers: Record<string, string> = {
		ETag: etag,
		'Cache-Control': 'private, max-age=31536000, immutable',
		'Content-Type': inline ? asset.mime : 'application/octet-stream',
		'Content-Security-Policy': 'sandbox',
		'X-Content-Type-Options': 'nosniff'
	};
	if (!inline) headers['Content-Disposition'] = 'attachment';
	if (request.headers.get('if-none-match') === etag)
		return new Response(null, { status: 304, headers });
	return new Response(Readable.toWeb(createReadStream(asset.file)) as ReadableStream, {
		headers: { ...headers, 'Content-Length': String(asset.bytes) }
	});
};
