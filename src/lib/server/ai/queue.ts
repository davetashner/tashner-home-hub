/**
 * The local-AI job queue (hub-rv0.7): features enqueue work through their own domain functions,
 * and a worker runs it on the Studio through the gateway, following the pure rules in
 * `domain/ai-queue.ts`. Results are files under DATA_DIR/ai, deduplicated by hash.
 * Every status change is published on the `ai` SSE topic.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Cron } from 'croner';
import { desc, eq, inArray } from 'drizzle-orm';
import type { AiJobView } from '#lib/domain/ai-job.js';
import { getDb, type Db } from '#lib/server/db/index.js';
import { aiAssets, aiJobs, settings } from '#lib/server/db/schema.js';
import type { Modality } from '#lib/server/domain/ai-config.js';
import {
	afterFailure,
	assetPath,
	assetsToClean,
	canCancel,
	canRetry,
	expireStale,
	parseQueueSettings,
	pickNext,
	recoverOnBoot,
	type JobPriority,
	type JobUpdate,
	type QueueJob,
	type QueueSettings
} from '#lib/server/domain/ai-queue.js';
import { publish } from '#lib/server/domain/events.js';
import { householdTimeZone } from '#lib/server/household.js';
import { getGateway, type AiGateway } from './gateway.js';
import { AiError } from './text.js';

export interface AiOutput {
	kind: string;
	mime: string;
	data: Uint8Array | string;
}

export interface HandlerContext {
	gateway: AiGateway;
	/** Aborted when the job is cancelled. */
	signal: AbortSignal;
	/** Reports progress from 0 to 1. */
	progress(fraction: number): void;
}

export type AiHandler = (input: unknown, ctx: HandlerContext) => Promise<AiOutput[]>;

export interface EnqueueRequest {
	feature: string;
	modality: Modality;
	priority: JobPriority;
	input: unknown;
	requestedBy?: string | null;
}

export interface AiQueueDeps {
	db?: () => Db;
	gateway?: () => AiGateway;
	dataDir?: string;
	now?: () => number;
	timeZone?: (db: Db) => string;
	log?: (message: string) => void;
}

const SETTINGS_KEY = 'ai.queue';
const RANK: Record<JobPriority, number> = { interactive: 0, routine: 1, nightly: 2 };
const TICK_MS = 15_000;

export function readQueueSettings(db: Db): QueueSettings {
	const row = db.select().from(settings).where(eq(settings.key, SETTINGS_KEY)).get();
	try {
		return parseQueueSettings(row ? JSON.parse(row.value) : null);
	} catch {
		return parseQueueSettings(null);
	}
}

type JobRow = typeof aiJobs.$inferSelect;

const toQueueJob = (r: JobRow): QueueJob => ({
	id: r.id,
	modality: r.modality as Modality,
	priority: r.priority,
	status: r.status,
	queuedAt: r.queuedAt,
	attempts: r.attempts,
	offlineRetries: r.offlineRetries,
	notBefore: r.notBefore
});

const toView = (r: JobRow): AiJobView => ({
	id: r.id,
	feature: r.feature,
	status: r.status,
	progress: r.progress,
	assetIds: JSON.parse(r.assetIds ?? '[]') as string[],
	errorCode: r.errorCode
});

export interface QueueSummaryJob extends AiJobView {
	modality: string;
	priority: JobPriority;
	queuedAt: number;
	/** Run time in ms once finished, else null. */
	durationMs: number | null;
}

export interface QueueSummary {
	running: QueueSummaryJob[];
	/** Waiting jobs in the order they will start (up to the limit). */
	waiting: QueueSummaryJob[];
	queued: Record<JobPriority, number>;
	recent: QueueSummaryJob[];
}

const toSummaryJob = (r: JobRow): QueueSummaryJob => ({
	...toView(r),
	modality: r.modality,
	priority: r.priority,
	queuedAt: r.queuedAt,
	durationMs: r.startedAt !== null && r.finishedAt !== null ? r.finishedAt - r.startedAt : null
});

export function createAiQueue(deps: AiQueueDeps = {}) {
	const db = deps.db ?? getDb;
	const gateway = deps.gateway ?? getGateway;
	const dataDir = deps.dataDir ?? process.env.DATA_DIR ?? './data';
	const now = deps.now ?? Date.now;
	const timeZone = deps.timeZone ?? householdTimeZone;
	const log = deps.log ?? ((m: string) => console.warn(m));
	const handlers = new Map<string, AiHandler>();
	const running = new Map<string, { abort: AbortController; done: Promise<void> }>();
	let wake: (() => void) | null = null;

	function announce(id: string): void {
		const row = db().select().from(aiJobs).where(eq(aiJobs.id, id)).get();
		if (!row) return;
		publish('ai', {
			id,
			status: row.status,
			progress: row.progress === null ? '' : String(row.progress),
			assetIds: (JSON.parse(row.assetIds ?? '[]') as string[]).join(',')
		});
	}

	function apply(u: JobUpdate): void {
		const { id, ...set } = u;
		db().update(aiJobs).set(set).where(eq(aiJobs.id, id)).run();
		announce(id);
	}

	function status(id: string): JobRow['status'] | undefined {
		return db().select({ s: aiJobs.status }).from(aiJobs).where(eq(aiJobs.id, id)).get()?.s;
	}

	/** Writes a result file (once per hash) and returns its asset id. */
	function saveOutput(out: AiOutput, jobId: string): string {
		const bytes = typeof out.data === 'string' ? new TextEncoder().encode(out.data) : out.data;
		const sha256 = createHash('sha256').update(bytes).digest('hex');
		const existing = db().select().from(aiAssets).where(eq(aiAssets.sha256, sha256)).get();
		const path = existing?.path ?? assetPath(sha256, out.mime, now());
		const file = join(dataDir, path);
		if (!existsSync(file)) {
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, bytes);
		}
		if (existing) return existing.id;
		const id = randomUUID();
		db()
			.insert(aiAssets)
			.values({ id, jobId, kind: out.kind, mime: out.mime, path, bytes: bytes.length, sha256 })
			.run();
		return id;
	}

	async function run(row: JobRow): Promise<void> {
		const job = toQueueJob(row);
		const handler = handlers.get(row.feature);
		if (!handler) {
			apply({ id: row.id, status: 'failed', errorCode: 'no-handler', finishedAt: now() });
			return;
		}
		if (!gateway().isAvailable(job.modality)) {
			apply(afterFailure(job, 'unavailable', now()));
			return;
		}
		const abort = new AbortController();
		const ctx: HandlerContext = {
			gateway: gateway(),
			signal: abort.signal,
			progress(fraction) {
				if (abort.signal.aborted) return;
				const p = Math.min(1, Math.max(0, fraction));
				db().update(aiJobs).set({ progress: p }).where(eq(aiJobs.id, row.id)).run();
				announce(row.id);
			}
		};
		db()
			.update(aiJobs)
			.set({ status: 'running', startedAt: now(), progress: null })
			.where(eq(aiJobs.id, row.id))
			.run();
		announce(row.id);
		const done = (async () => {
			try {
				const outputs = await handler(JSON.parse(row.input), ctx);
				if (status(row.id) !== 'running') return; // cancelled: throw the result away
				const assetIds = outputs.map((o) => saveOutput(o, row.id));
				db()
					.update(aiJobs)
					.set({
						status: 'succeeded',
						finishedAt: now(),
						assetIds: JSON.stringify(assetIds),
						progress: 1,
						errorCode: null
					})
					.where(eq(aiJobs.id, row.id))
					.run();
				announce(row.id);
			} catch (e) {
				if (status(row.id) !== 'running') return;
				const code = e instanceof AiError ? e.code : 'handler';
				if (!(e instanceof AiError)) log(`AI job ${row.feature} failed: ${String(e)}`);
				apply(afterFailure(job, code, now()));
			} finally {
				running.delete(row.id);
				wake?.();
			}
		})();
		running.set(row.id, { abort, done });
	}

	function activeRows(): JobRow[] {
		return db()
			.select()
			.from(aiJobs)
			.where(inArray(aiJobs.status, ['queued', 'running']))
			.all();
	}

	return {
		/** Registers the function that does a feature's work. One per feature. */
		register(feature: string, handler: AiHandler): void {
			handlers.set(feature, handler);
		},

		/** Saves a job and returns its id at once, whether the Studio is up or not. */
		enqueue(req: EnqueueRequest): string {
			if (!handlers.has(req.feature)) throw new Error(`No AI handler for ${req.feature}`);
			const id = randomUUID();
			db()
				.insert(aiJobs)
				.values({
					id,
					feature: req.feature,
					modality: req.modality,
					priority: req.priority,
					input: JSON.stringify(req.input ?? null),
					requestedBy: req.requestedBy ?? null,
					queuedAt: now()
				})
				.run();
			announce(id);
			queueMicrotask(() => wake?.());
			return id;
		},

		/** What a screen may see about one job, or null when there is no such job. */
		view(id: string): AiJobView | null {
			const row = db().select().from(aiJobs).where(eq(aiJobs.id, id)).get();
			return row ? toView(row) : null;
		},

		/** For Settings > AI: what is running, how many wait per priority, the last `limit` jobs. */
		summary(limit = 20): QueueSummary {
			const active = activeRows();
			const queued: Record<JobPriority, number> = { interactive: 0, routine: 0, nightly: 0 };
			for (const r of active) if (r.status === 'queued') queued[r.priority]++;
			const recent = db()
				.select()
				.from(aiJobs)
				.where(inArray(aiJobs.status, ['succeeded', 'failed', 'cancelled', 'expired']))
				.orderBy(desc(aiJobs.finishedAt), desc(aiJobs.queuedAt))
				.limit(limit)
				.all();
			return {
				running: active.filter((r) => r.status === 'running').map(toSummaryJob),
				waiting: active
					.filter((r) => r.status === 'queued')
					.sort((a, b) => RANK[a.priority] - RANK[b.priority] || a.queuedAt - b.queuedAt)
					.slice(0, limit)
					.map(toSummaryJob),
				queued,
				recent: recent.map(toSummaryJob)
			};
		},

		/** An asset's file location and type, or null. */
		asset(id: string): { file: string; mime: string; bytes: number; sha256: string } | null {
			const row = db().select().from(aiAssets).where(eq(aiAssets.id, id)).get();
			if (!row) return null;
			const file = join(dataDir, row.path);
			return existsSync(file)
				? { file, mime: row.mime, bytes: row.bytes, sha256: row.sha256 }
				: null;
		},

		/** Cancels a queued or running job. A running job's result is thrown away. */
		cancel(id: string): boolean {
			const s = status(id);
			if (!s || !canCancel(s)) return false;
			apply({ id, status: 'cancelled', finishedAt: now() });
			running.get(id)?.abort.abort();
			return true;
		},

		/** Puts a failed or expired job back in the queue as if new. */
		retry(id: string): boolean {
			const s = status(id);
			if (!s || !canRetry(s)) return false;
			db()
				.update(aiJobs)
				.set({
					attempts: 0,
					offlineRetries: 0,
					notBefore: null,
					errorCode: null,
					startedAt: null,
					finishedAt: null,
					progress: null,
					queuedAt: now()
				})
				.where(eq(aiJobs.id, id))
				.run();
			apply({ id, status: 'queued' });
			queueMicrotask(() => wake?.());
			return true;
		},

		/** One scheduling pass: expire stale interactive jobs, then start what the rules allow. */
		tick(): void {
			const d = db();
			const s = readQueueSettings(d);
			const t = now();
			for (const u of expireStale(activeRows().map(toQueueJob), t, s)) apply(u);
			const rows = activeRows();
			const byId = new Map(rows.map((r) => [r.id, r]));
			for (const j of pickNext(rows.map(toQueueJob), t, timeZone(d), s)) void run(byId.get(j.id)!);
		},

		/** After a restart, jobs the last process left running go back in the queue (or fail). */
		recover(): void {
			for (const u of recoverOnBoot(activeRows().map(toQueueJob), now())) apply(u);
		},

		/** Deletes result files nothing kept, once older than 30 days. Returns how many. */
		cleanup(): number {
			const ids = assetsToClean(db().select().from(aiAssets).all(), now());
			for (const id of ids) {
				const row = db().select().from(aiAssets).where(eq(aiAssets.id, id)).get();
				if (row) rmSync(join(dataDir, row.path), { force: true });
				db().delete(aiAssets).where(eq(aiAssets.id, id)).run();
			}
			return ids.length;
		},

		/** Resolves once every running job has settled (tests and shutdown). */
		async idle(): Promise<void> {
			while (running.size > 0) await Promise.all([...running.values()].map((r) => r.done));
		},

		start(): { stop: () => void } {
			this.recover();
			let timer: ReturnType<typeof setTimeout> | undefined;
			let stopped = false;
			const loop = () => {
				if (stopped) return;
				clearTimeout(timer);
				try {
					this.tick();
				} catch (e) {
					log(`AI queue tick failed: ${String(e)}`);
				}
				timer = setTimeout(loop, TICK_MS);
			};
			wake = loop;
			const nightly = new Cron('45 5 * * *', { protect: true }, () => {
				try {
					this.cleanup();
				} catch (e) {
					log(`AI asset cleanup failed: ${String(e)}`);
				}
			});
			loop();
			return {
				stop: () => {
					stopped = true;
					wake = null;
					clearTimeout(timer);
					nightly.stop();
				}
			};
		}
	};
}

export type AiQueue = ReturnType<typeof createAiQueue>;

let queue: AiQueue | undefined;

export function getAiQueue(): AiQueue {
	queue ??= createAiQueue();
	return queue;
}

export function startAiQueue(): { stop: () => void } {
	return getAiQueue().start();
}
