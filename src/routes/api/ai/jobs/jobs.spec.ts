import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { openDb, type Db } from '#lib/server/db/index.js';
import { aiAssets, aiJobs } from '#lib/server/db/schema.js';

const root = mkdtempSync(join(tmpdir(), 'hub-ai-api-'));
process.env.DATA_DIR = root;
let db: Db;
vi.mock('#lib/server/db/index.js', async (orig) => ({
	...(await orig<typeof import('#lib/server/db/index.js')>()),
	getDb: () => db
}));
const job = await import('./[id]/+server.js');
const retry = await import('./[id]/retry/+server.js');
const queue = await import('../queue/+server.js');
const assets = await import('../assets/[id]/+server.js');

const adult = { id: 'a1', name: 'Grown-up' };
async function call(
	fn: (e: never) => Response | Promise<Response>,
	params: Record<string, string>,
	opts: { adult?: boolean; headers?: Record<string, string> } = {}
) {
	try {
		const res = await fn({
			params,
			locals: { adult: opts.adult ? adult : null },
			request: new Request('http://hub/x', { headers: opts.headers })
		} as never);
		return { status: res.status, res };
	} catch (e) {
		return { status: (e as { status: number }).status, res: null };
	}
}

const row = (id: string, status: string, extra: object = {}) =>
	db
		.insert(aiJobs)
		.values({
			id,
			feature: 'demo',
			modality: 'text',
			priority: 'interactive',
			status: status as never,
			input: '{"secret":"kid words"}',
			queuedAt: 1000,
			...extra
		})
		.run();

beforeAll(() => {
	db = openDb(':memory:');
	row('q', 'queued');
	row('f', 'failed', { errorCode: 'timeout', startedAt: 2000, finishedAt: 5000 });
	row('s', 'succeeded', { assetIds: '["img","html","lost"]', startedAt: 2000, finishedAt: 3000 });
	mkdirSync(join(root, 'ai/2026-12'), { recursive: true });
	writeFileSync(join(root, 'ai/2026-12/a.png'), 'png');
	writeFileSync(join(root, 'ai/2026-12/b.bin'), '<script>');
	const asset = (id: string, mime: string, path: string) =>
		db
			.insert(aiAssets)
			.values({ id, jobId: 's', kind: 'k', mime, path, bytes: 3, sha256: id.padEnd(64, '0') })
			.run();
	asset('img', 'image/png', 'ai/2026-12/a.png');
	asset('html', 'text/html', 'ai/2026-12/b.bin');
	asset('lost', 'image/png', 'ai/2026-12/missing.png');
});

describe('GET /api/ai/jobs/:id', () => {
	it('returns the status without the input, to anyone holding the id', async () => {
		const { status, res } = await call(job.GET, { id: 's' });
		expect(status).toBe(200);
		const body = await res!.json();
		expect(body).toEqual({
			id: 's',
			feature: 'demo',
			status: 'succeeded',
			progress: null,
			assetIds: ['img', 'html', 'lost'],
			errorCode: null
		});
		expect(JSON.stringify(body)).not.toContain('kid words');
	});

	it('404s an unknown job', async () => {
		expect((await call(job.GET, { id: 'nope' })).status).toBe(404);
	});
});

describe('DELETE /api/ai/jobs/:id', () => {
	it('cancels a waiting job and refuses a finished or unknown one', async () => {
		row('c', 'queued');
		const { status, res } = await call(job.DELETE, { id: 'c' });
		expect(status).toBe(200);
		expect((await res!.json()).status).toBe('cancelled');
		expect((await call(job.DELETE, { id: 'c' })).status).toBe(409);
		expect((await call(job.DELETE, { id: 'nope' })).status).toBe(404);
	});
});

describe('POST /api/ai/jobs/:id/retry', () => {
	it('is adult only and retries only failed or expired jobs', async () => {
		expect((await call(retry.POST, { id: 'f' })).status).toBe(401);
		expect((await call(retry.POST, { id: 'nope' }, { adult: true })).status).toBe(404);
		expect((await call(retry.POST, { id: 'q' }, { adult: true })).status).toBe(409);
		const { status, res } = await call(retry.POST, { id: 'f' }, { adult: true });
		expect(status).toBe(200);
		expect(await res!.json()).toMatchObject({ status: 'queued', errorCode: null });
	});
});

describe('GET /api/ai/queue', () => {
	it('is adult only and summarizes running, queued and recent jobs', async () => {
		expect((await call(queue.GET, {})).status).toBe(401);
		row('r', 'running', { modality: 'image', priority: 'nightly', startedAt: 1 });
		const { res } = await call(queue.GET, {}, { adult: true });
		const body = await res!.json();
		expect(body.running.map((j: { id: string }) => j.id)).toEqual(['r']);
		expect(body.queued).toEqual({ interactive: 2, routine: 0, nightly: 0 });
		expect(body.waiting.map((j: { id: string }) => j.id)).toEqual(['q', 'f']);
		expect(body.recent.map((j: { id: string }) => j.id)).toEqual(['c', 's']);
		expect(body.recent[1]).toMatchObject({ durationMs: 1000, modality: 'text' });
		expect(body.recent[0].durationMs).toBeNull();
	});
});

describe('GET /api/ai/assets/:id', () => {
	it('serves a file with long-lived caching and a 304 on a matching ETag', async () => {
		const { status, res } = await call(assets.GET, { id: 'img' });
		expect(status).toBe(200);
		expect(res!.headers.get('content-type')).toBe('image/png');
		expect(res!.headers.get('cache-control')).toContain('immutable');
		expect(res!.headers.get('content-security-policy')).toBe('sandbox');
		expect(await res!.text()).toBe('png');
		const etag = res!.headers.get('etag')!;
		expect(
			(await call(assets.GET, { id: 'img' }, { headers: { 'if-none-match': etag } })).status
		).toBe(304);
	});

	it('downloads anything a browser should not render inline', async () => {
		const { res } = await call(assets.GET, { id: 'html' });
		expect(res!.headers.get('content-type')).toBe('application/octet-stream');
		expect(res!.headers.get('content-disposition')).toBe('attachment');
	});

	it('404s an unknown asset or one whose file is gone', async () => {
		expect((await call(assets.GET, { id: 'nope' })).status).toBe(404);
		expect((await call(assets.GET, { id: 'lost' })).status).toBe(404);
	});
});
