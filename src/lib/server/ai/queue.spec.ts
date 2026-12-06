import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '#lib/server/db/index.js';
import { aiAssets, aiJobs, settings } from '#lib/server/db/schema.js';
import { ASSET_MAX_AGE_MS } from '#lib/server/domain/ai-queue.js';
import { subscribe, type HubEvent } from '#lib/server/domain/events.js';
import type { AiGateway } from './gateway.js';
import { createAiQueue, readQueueSettings, type AiHandler } from './queue.js';
import { AiError } from './text.js';

const NOON = Date.parse('2026-12-06T12:00:00-05:00');

let dir: string;
let db: Db;
let clock: number;
let available: boolean;
let events: HubEvent[];
let unsub: (() => void) | null;
const logs: string[] = [];

const gateway = { isAvailable: () => available } as unknown as AiGateway;

function makeQueue() {
	return createAiQueue({
		db: () => db,
		gateway: () => gateway,
		dataDir: dir,
		now: () => clock,
		timeZone: () => 'America/New_York',
		log: (m) => logs.push(m)
	});
}

const job = (id: string) => db.select().from(aiJobs).where(eq(aiJobs.id, id)).get()!;

/** A handler whose result the test releases by hand. */
function gate<T>() {
	let release!: (v: T) => void;
	let fail!: (e: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		release = res;
		fail = rej;
	});
	return { promise, release, fail };
}

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'hub-ai-queue-'));
	db = openDb(join(dir, 'hub.db'));
	clock = NOON;
	available = true;
	events = [];
	logs.length = 0;
	unsub = subscribe(['ai'], (e) => events.push(e));
});

afterEach(() => {
	unsub?.();
	rmSync(dir, { recursive: true, force: true });
});

describe('enqueue', () => {
	it('saves the job and announces it without running anything', () => {
		const q = makeQueue();
		q.register('demo', async () => []);
		const id = q.enqueue({
			feature: 'demo',
			modality: 'text',
			priority: 'interactive',
			input: { word: 'hi' }
		});
		expect(job(id)).toMatchObject({
			status: 'queued',
			input: '{"word":"hi"}',
			queuedAt: NOON,
			requestedBy: null
		});
		expect(events.map((e) => e.data)).toEqual([
			{ id, status: 'queued', progress: '', assetIds: '' }
		]);
	});

	it('refuses a feature with no handler', () => {
		expect(() =>
			makeQueue().enqueue({ feature: 'nope', modality: 'text', priority: 'routine', input: 1 })
		).toThrow(/No AI handler/);
	});
});

describe('running jobs', () => {
	it('runs a job, saves its output as a deduplicated file and announces progress', async () => {
		const q = makeQueue();
		q.register('demo', async (input, ctx) => {
			ctx.progress(0.5);
			ctx.progress(7);
			return [{ kind: 'reply', mime: 'application/json', data: JSON.stringify(input) }];
		});
		const a = q.enqueue({ feature: 'demo', modality: 'text', priority: 'routine', input: 'x' });
		const b = q.enqueue({ feature: 'demo', modality: 'text', priority: 'routine', input: 'x' });
		q.tick();
		await q.idle();
		const ja = job(a);
		expect(ja).toMatchObject({ status: 'succeeded', progress: 1, startedAt: NOON });
		const [assetId] = JSON.parse(ja.assetIds!);
		expect(JSON.parse(job(b).assetIds!)).toEqual([assetId]);
		const asset = db.select().from(aiAssets).where(eq(aiAssets.id, assetId)).get()!;
		expect(asset).toMatchObject({ kind: 'reply', mime: 'application/json', bytes: 3 });
		expect(asset.path).toMatch(/^ai\/2026-12\/[0-9a-f]{64}\.json$/);
		expect(readFileSync(join(dir, asset.path), 'utf8')).toBe('"x"');
		expect(db.select().from(aiAssets).all()).toHaveLength(1);
		const forA = events.filter((e) => e.data.id === a).map((e) => e.data.status + e.data.progress);
		expect(forA).toEqual(['queued', 'running', 'running0.5', 'running1', 'succeeded1']);
	});

	it('rewrites a deduplicated file that has gone missing', async () => {
		const q = makeQueue();
		q.register('img', async () => [
			{ kind: 'image', mime: 'image/png', data: new Uint8Array([1]) }
		]);
		const a = q.enqueue({ feature: 'img', modality: 'image', priority: 'routine', input: null });
		q.tick();
		await q.idle();
		const path = db.select().from(aiAssets).get()!.path;
		rmSync(join(dir, path));
		q.enqueue({ feature: 'img', modality: 'image', priority: 'routine', input: null });
		q.tick();
		await q.idle();
		expect(existsSync(join(dir, path))).toBe(true);
		expect(job(a).status).toBe('succeeded');
	});

	it('follows the scheduling rules: one heavy job at a time', async () => {
		const q = makeQueue();
		const g = gate<[]>();
		q.register('video', () => g.promise);
		const a = q.enqueue({ feature: 'video', modality: 'video', priority: 'routine', input: 1 });
		clock += 1;
		const b = q.enqueue({ feature: 'video', modality: 'video', priority: 'routine', input: 2 });
		q.tick();
		q.tick();
		expect([job(a).status, job(b).status]).toEqual(['running', 'queued']);
		g.release([]);
		await q.idle();
		q.tick();
		await q.idle();
		expect(job(b).status).toBe('succeeded');
	});

	it('backs off without using an attempt while the Studio is offline', () => {
		available = false;
		const q = makeQueue();
		q.register('demo', async () => []);
		const id = q.enqueue({ feature: 'demo', modality: 'text', priority: 'routine', input: 1 });
		q.tick();
		expect(job(id)).toMatchObject({
			status: 'queued',
			attempts: 0,
			offlineRetries: 1,
			notBefore: NOON + 30_000
		});
	});

	it('uses up attempts on errors and fails on the third', async () => {
		const q = makeQueue();
		q.register('bad', async () => {
			throw new AiError('malformed', 'junk');
		});
		const id = q.enqueue({ feature: 'bad', modality: 'text', priority: 'routine', input: 1 });
		for (let i = 0; i < 3; i++) {
			q.tick();
			await q.idle();
			clock += 120_000;
		}
		expect(job(id)).toMatchObject({ status: 'failed', attempts: 3, errorCode: 'malformed' });
	});

	it('logs a handler bug and counts it as an attempt', async () => {
		const q = makeQueue();
		q.register('buggy', async () => {
			throw new Error('oops');
		});
		const id = q.enqueue({ feature: 'buggy', modality: 'text', priority: 'routine', input: 1 });
		q.tick();
		await q.idle();
		expect(job(id)).toMatchObject({ status: 'queued', attempts: 1 });
		expect(logs[0]).toMatch(/buggy failed: Error: oops/);
	});

	it('fails a job whose handler is gone after a restart', () => {
		const first = makeQueue();
		first.register('old', async () => []);
		const id = first.enqueue({ feature: 'old', modality: 'text', priority: 'routine', input: 1 });
		makeQueue().tick();
		expect(job(id)).toMatchObject({ status: 'failed', errorCode: 'no-handler' });
	});

	it('expires interactive jobs that waited too long', () => {
		available = false;
		const q = makeQueue();
		q.register('demo', async () => []);
		const id = q.enqueue({ feature: 'demo', modality: 'text', priority: 'interactive', input: 1 });
		clock += 10 * 60 * 1000;
		q.tick();
		expect(job(id)).toMatchObject({ status: 'expired', errorCode: 'expired' });
	});
});

describe('cancel and retry', () => {
	it('throws away the result of a cancelled running job', async () => {
		const q = makeQueue();
		const g = gate<{ kind: string; mime: string; data: string }[]>();
		let signal: AbortSignal | undefined;
		const handler: AiHandler = (_input, ctx) => {
			signal = ctx.signal;
			return g.promise;
		};
		q.register('demo', handler);
		const id = q.enqueue({ feature: 'demo', modality: 'text', priority: 'routine', input: 1 });
		q.tick();
		expect(q.cancel(id)).toBe(true);
		expect(signal?.aborted).toBe(true);
		g.release([{ kind: 'reply', mime: 'text/plain', data: 'late' }]);
		await q.idle();
		expect(job(id)).toMatchObject({ status: 'cancelled', assetIds: null });
		expect(db.select().from(aiAssets).all()).toHaveLength(0);
		expect(q.cancel(id)).toBe(false);
		expect(q.cancel('missing')).toBe(false);
	});

	it('ignores an error from a job that was cancelled meanwhile', async () => {
		const q = makeQueue();
		const g = gate<[]>();
		q.register('demo', () => g.promise);
		const id = q.enqueue({ feature: 'demo', modality: 'text', priority: 'routine', input: 1 });
		q.tick();
		q.cancel(id);
		g.fail(new AiError('timeout', 'slow'));
		await q.idle();
		expect(job(id)).toMatchObject({ status: 'cancelled', attempts: 0 });
	});

	it('retries a failed job as if new, and only failed or expired ones', () => {
		available = false;
		const q = makeQueue();
		q.register('demo', async () => []);
		const id = q.enqueue({ feature: 'demo', modality: 'text', priority: 'interactive', input: 1 });
		expect(q.retry(id)).toBe(false);
		clock += 10 * 60 * 1000;
		q.tick();
		clock += 1000;
		expect(q.retry(id)).toBe(true);
		expect(job(id)).toMatchObject({
			status: 'queued',
			attempts: 0,
			offlineRetries: 0,
			errorCode: null,
			finishedAt: null,
			queuedAt: clock
		});
		expect(q.retry('missing')).toBe(false);
	});
});

describe('restart, cleanup and settings', () => {
	it('re-queues jobs a previous process left running', () => {
		db.insert(aiJobs)
			.values({
				id: 'j1',
				feature: 'demo',
				modality: 'text',
				priority: 'routine',
				status: 'running',
				input: '1',
				queuedAt: NOON
			})
			.run();
		makeQueue().recover();
		expect(job('j1')).toMatchObject({ status: 'queued', attempts: 1 });
	});

	it('deletes old unkept files and keeps the rest', async () => {
		const q = makeQueue();
		let n = 0;
		q.register('img', async () => [
			{ kind: 'image', mime: 'image/png', data: new Uint8Array([n++]) }
		]);
		for (let i = 0; i < 2; i++) {
			q.enqueue({ feature: 'img', modality: 'image', priority: 'routine', input: i });
			q.tick();
			await q.idle();
		}
		const [old, kept] = db.select().from(aiAssets).all();
		db.update(aiAssets).set({ referencedBy: 'avatar:m1' }).where(eq(aiAssets.id, kept.id)).run();
		db.update(aiAssets).set({ createdAt: 0 }).run();
		clock = ASSET_MAX_AGE_MS + 1;
		expect(q.cleanup()).toBe(1);
		expect(existsSync(join(dir, old.path))).toBe(false);
		expect(existsSync(join(dir, kept.path))).toBe(true);
		expect(
			db
				.select()
				.from(aiAssets)
				.all()
				.map((a) => a.id)
		).toEqual([kept.id]);
	});

	it('reads queue settings, falling back on junk', () => {
		expect(readQueueSettings(db).lightLimit).toBe(2);
		db.insert(settings).values({ key: 'ai.queue', value: '{"lightLimit":4}' }).run();
		expect(readQueueSettings(db).lightLimit).toBe(4);
		db.update(settings).set({ value: 'not json' }).where(eq(settings.key, 'ai.queue')).run();
		expect(readQueueSettings(db).lightLimit).toBe(2);
	});

	it('starts by recovering, ticks, and stops cleanly', async () => {
		const q = makeQueue();
		q.register('demo', async () => []);
		const handle = q.start();
		const id = q.enqueue({ feature: 'demo', modality: 'text', priority: 'routine', input: 1 });
		await new Promise((r) => setTimeout(r, 0));
		await q.idle();
		expect(job(id).status).toBe('succeeded');
		handle.stop();
	});
});
