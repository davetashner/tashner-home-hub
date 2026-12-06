import { get } from 'svelte/store';
import { describe, expect, it } from 'vitest';
import type { AiJobView } from '#lib/domain/ai-job.js';
import type { SourceLike } from '#lib/domain/live-events.js';
import { applyFrame, watchJob, type WatchedJob } from './watch-job.js';

const base: AiJobView = {
	id: 'j1',
	feature: 'demo',
	status: 'queued',
	progress: null,
	assetIds: [],
	errorCode: null
};

/** A controllable EventSource. */
function fakeSource() {
	const listeners = new Map<string, (e: { data: string }) => void>();
	const sources: (SourceLike & { emit: (t: string, d: object) => void; closed: boolean })[] = [];
	const create = () => {
		const src = {
			readyState: 1,
			onopen: null as ((ev: never) => unknown) | null,
			onerror: null as ((ev: never) => unknown) | null,
			closed: false,
			addEventListener: (t: string, fn: (e: { data: string }) => void) => listeners.set(t, fn),
			close() {
				this.closed = true;
			},
			emit: (t: string, d: object) => listeners.get(t)?.({ data: JSON.stringify(d) })
		};
		sources.push(src);
		return src;
	};
	return { create, sources };
}

const respond = (body: unknown, status = 200) =>
	Promise.resolve(new Response(JSON.stringify(body), { status }));
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('applyFrame', () => {
	it('merges status, progress and assets for the same job only', () => {
		expect(
			applyFrame(base, { id: 'j1', status: 'running', progress: '0.5', assetIds: '' })
		).toEqual({ ...base, status: 'running', progress: 0.5 });
		expect(
			applyFrame(base, { id: 'j1', status: 'succeeded', progress: '1', assetIds: 'a,b' })
		).toMatchObject({ assetIds: ['a', 'b'], progress: 1 });
		expect(applyFrame(base, { id: 'j1', status: 'running', progress: 'x' })?.progress).toBeNull();
		expect(applyFrame(base, { id: 'other', status: 'running' })).toBe(base);
		expect(applyFrame(base, { id: 'j1' })).toBe(base);
		expect(applyFrame(null, { id: 'j1', status: 'running' })).toBeNull();
	});
});

describe('watchJob', () => {
	it('loads the job, follows SSE frames, and stops once it is final', async () => {
		const src = fakeSource();
		const urls: string[] = [];
		const store = watchJob('j1', {
			fetch: (url) => (urls.push(url), respond(base)),
			createSource: src.create
		});
		const seen: WatchedJob[] = [];
		const unsub = store.subscribe((v) => seen.push(v));
		await flush();
		expect(urls).toEqual(['/api/ai/jobs/j1']);
		src.sources[0].emit('ai', { id: 'j1', status: 'running', progress: '0.2', assetIds: '' });
		src.sources[0].emit('ai', { id: 'j1', status: 'succeeded', progress: '1', assetIds: 'a1' });
		expect(seen.at(-1)).toMatchObject({ status: 'succeeded', assetIds: ['a1'] });
		expect(src.sources[0].closed).toBe(true);
		src.sources[0].emit('ai', { id: 'j1', status: 'failed' });
		expect(seen.at(-1)).toMatchObject({ status: 'succeeded' });
		unsub();
	});

	it('loads again when the stream reopens, to catch frames missed while down', async () => {
		const src = fakeSource();
		let calls = 0;
		const store = watchJob('j1', {
			fetch: () => respond(++calls === 1 ? base : { ...base, status: 'running' }),
			createSource: src.create
		});
		const unsub = store.subscribe(() => {});
		await flush();
		src.sources[0].onopen?.(undefined as never);
		await flush();
		expect(calls).toBe(2);
		expect(get(store)).toMatchObject({ status: 'running' });
		unsub();
	});

	it('reports a job that does not exist and stops', async () => {
		const src = fakeSource();
		const store = watchJob('gone', { fetch: () => respond({}, 404), createSource: src.create });
		const unsub = store.subscribe(() => {});
		await flush();
		expect(get(store)).toEqual({ id: 'gone', status: 'missing' });
		expect(src.sources[0].closed).toBe(true);
		unsub();
	});

	it('keeps waiting when the fetch fails or the server errors', async () => {
		const src = fakeSource();
		let n = 0;
		const store = watchJob('j1', {
			fetch: () => (++n === 1 ? Promise.reject(new TypeError('offline')) : respond({}, 500)),
			createSource: src.create
		});
		const unsub = store.subscribe(() => {});
		await flush();
		src.sources[0].onopen?.(undefined as never);
		await flush();
		expect(get(store)).toBeNull();
		expect(src.sources[0].closed).toBe(false);
		unsub();
		expect(src.sources[0].closed).toBe(true);
	});
});
