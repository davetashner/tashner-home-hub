/**
 * Pure scheduling rules for the local-AI job queue (hub-rv0.7). The worker (hub-rv0.7.2) loads
 * jobs from `ai_jobs`, asks these functions what to do, and writes the answer back. No clock, DB
 * or network here: `now` and the household time zone are always passed in.
 */
import type { AiErrorCode } from '../ai/text.js';
import type { AI_JOB_PRIORITIES, AI_JOB_STATUSES } from '../db/schema.js';
import type { Modality } from './ai-config.js';

export type JobPriority = (typeof AI_JOB_PRIORITIES)[number];
export type JobStatus = (typeof AI_JOB_STATUSES)[number];

/** The Studio renders these one at a time; text, vision and speech can run alongside. */
export const HEAVY_MODALITIES: ReadonlySet<Modality> = new Set([
	'image',
	'video',
	'music',
	'model3d'
]);

export const MAX_ATTEMPTS = 3;
export const RETRY_BASE_MS = 30_000;
export const OFFLINE_MAX_MS = 300_000;
export const ASSET_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const PRIORITY_RANK: Record<JobPriority, number> = { interactive: 0, routine: 1, nightly: 2 };

export interface QueueJob {
	id: string;
	modality: Modality;
	priority: JobPriority;
	status: JobStatus;
	queuedAt: number;
	attempts: number;
	offlineRetries: number;
	notBefore: number | null;
}

export interface QueueSettings {
	/** Household-time `HH:MM` when heavy batch work may start. */
	nightlyStart: string;
	/** Household-time `HH:MM` after which no new nightly job starts. */
	nightlyEnd: string;
	/** How many text/vision/speech jobs may run at once (the Studio's text slots). */
	lightLimit: number;
	/** How long an interactive job may wait before its feature gives up and shows its fallback. */
	interactiveTtlMs: number;
}

export const DEFAULT_QUEUE_SETTINGS: QueueSettings = {
	nightlyStart: '01:00',
	nightlyEnd: '05:00',
	lightLimit: 2,
	interactiveTtlMs: 10 * 60 * 1000
};

const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/;

function minutesOf(hhmm: string): number {
	const m = HH_MM.exec(hhmm);
	return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

/** Stored queue settings, tolerating junk: each unreadable field falls back to its default. */
export function parseQueueSettings(raw: unknown): QueueSettings {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const time = (v: unknown, d: string) => (typeof v === 'string' && HH_MM.test(v) ? v : d);
	const int = (v: unknown, d: number, min: number, max: number) =>
		Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : d;
	const d = DEFAULT_QUEUE_SETTINGS;
	return {
		nightlyStart: time(r.nightlyStart, d.nightlyStart),
		nightlyEnd: time(r.nightlyEnd, d.nightlyEnd),
		lightLimit: int(r.lightLimit, d.lightLimit, 1, 8),
		interactiveTtlMs: int(r.interactiveTtlMs, d.interactiveTtlMs, 60_000, 24 * 60 * 60 * 1000)
	};
}

/** Minutes since local midnight in `timeZone`. */
export function localMinutes(now: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-GB', {
		timeZone,
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).formatToParts(new Date(now));
	const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
	return get('hour') * 60 + get('minute');
}

/** True inside [start, end). A window whose end is before its start crosses midnight. */
export function inNightlyWindow(now: number, timeZone: string, s: QueueSettings): boolean {
	const start = minutesOf(s.nightlyStart);
	const end = minutesOf(s.nightlyEnd);
	const t = localMinutes(now, timeZone);
	if (start === end) return false;
	return start < end ? t >= start && t < end : t >= start || t < end;
}

function byQueueOrder(a: QueueJob, b: QueueJob): number {
	return (
		PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
		a.queuedAt - b.queuedAt ||
		a.id.localeCompare(b.id)
	);
}

/**
 * Which queued jobs to start now, in start order. Interactive before routine before nightly,
 * oldest first. At most one heavy job at a time (counting any already running, including a
 * nightly one still finishing after its window closed); light jobs fill up to `lightLimit`.
 * Nightly jobs start only inside the window and never while an interactive job is waiting.
 * Jobs backing off (`notBefore` in the future) are skipped.
 */
export function pickNext(
	jobs: readonly QueueJob[],
	now: number,
	timeZone: string,
	settings: QueueSettings
): QueueJob[] {
	const running = jobs.filter((j) => j.status === 'running');
	let heavyBusy = running.some((j) => HEAVY_MODALITIES.has(j.modality));
	let light = running.filter((j) => !HEAVY_MODALITIES.has(j.modality)).length;
	const queued = jobs.filter((j) => j.status === 'queued');
	const interactiveWaiting = queued.some((j) => j.priority === 'interactive');
	const nightlyOk = !interactiveWaiting && inNightlyWindow(now, timeZone, settings);
	const start: QueueJob[] = [];
	for (const job of queued.filter((j) => (j.notBefore ?? 0) <= now).sort(byQueueOrder)) {
		if (job.priority === 'nightly' && !nightlyOk) continue;
		if (HEAVY_MODALITIES.has(job.modality)) {
			if (heavyBusy) continue;
			heavyBusy = true;
		} else {
			if (light >= settings.lightLimit) continue;
			light++;
		}
		start.push(job);
	}
	return start;
}

export interface JobUpdate {
	id: string;
	status: JobStatus;
	attempts?: number;
	offlineRetries?: number;
	notBefore?: number | null;
	errorCode?: string | null;
	finishedAt?: number;
}

/** After a restart: jobs left running go back to the queue, unless that was their last attempt. */
export function recoverOnBoot(jobs: readonly QueueJob[], now: number): JobUpdate[] {
	return jobs
		.filter((j) => j.status === 'running')
		.map((j) => {
			const attempts = j.attempts + 1;
			return attempts >= MAX_ATTEMPTS
				? { id: j.id, status: 'failed', attempts, errorCode: 'interrupted', finishedAt: now }
				: { id: j.id, status: 'queued', attempts, notBefore: null };
		});
}

/** Waits while the Studio is down: 30 s, doubling, capped at 5 minutes. */
export function offlineDelay(offlineRetries: number): number {
	return Math.min(OFFLINE_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, offlineRetries));
}

/**
 * What happens after a run fails. The Studio being unreachable is not the job's fault: it goes
 * back to the queue with backoff and keeps its attempts. Anything else uses up an attempt;
 * after the third the job fails with that error code.
 */
export function afterFailure(job: QueueJob, code: AiErrorCode | 'handler', now: number): JobUpdate {
	if (code === 'unavailable') {
		return {
			id: job.id,
			status: 'queued',
			offlineRetries: job.offlineRetries + 1,
			notBefore: now + offlineDelay(job.offlineRetries)
		};
	}
	const attempts = job.attempts + 1;
	if (attempts >= MAX_ATTEMPTS) {
		return { id: job.id, status: 'failed', attempts, errorCode: code, finishedAt: now };
	}
	return { id: job.id, status: 'queued', attempts, notBefore: now + RETRY_BASE_MS * attempts };
}

/** Interactive jobs still queued after the TTL expire; routine and nightly jobs never do. */
export function expireStale(
	jobs: readonly QueueJob[],
	now: number,
	settings: QueueSettings
): JobUpdate[] {
	return jobs
		.filter(
			(j) =>
				j.status === 'queued' &&
				j.priority === 'interactive' &&
				now - j.queuedAt >= settings.interactiveTtlMs
		)
		.map((j) => ({ id: j.id, status: 'expired', errorCode: 'expired', finishedAt: now }));
}

export const canCancel = (status: JobStatus): boolean =>
	status === 'queued' || status === 'running';

export const canRetry = (status: JobStatus): boolean => status === 'failed' || status === 'expired';

const EXTENSIONS: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/webp': 'webp',
	'video/mp4': 'mp4',
	'audio/mpeg': 'mp3',
	'audio/wav': 'wav',
	'audio/flac': 'flac',
	'model/gltf-binary': 'glb',
	'model/stl': 'stl',
	'application/json': 'json',
	'text/plain': 'txt'
};

/** File extension for a result's MIME type; unknown types are stored as .bin. */
export const extensionFor = (mime: string): string =>
	EXTENSIONS[mime.split(';')[0].trim().toLowerCase()] ?? 'bin';

/** Where a result file lives under DATA_DIR: ai/<yyyy-mm>/<sha256>.<ext> (UTC month). */
export function assetPath(sha256: string, mime: string, now: number): string {
	if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('sha256 must be 64 lowercase hex digits');
	const month = new Date(now).toISOString().slice(0, 7);
	return `ai/${month}/${sha256}.${extensionFor(mime)}`;
}

export interface AssetRow {
	id: string;
	referencedBy: string | null;
	createdAt: number;
}

/** Nightly cleanup: files no feature has kept and older than 30 days. Kept files stay forever. */
export function assetsToClean(assets: readonly AssetRow[], now: number): string[] {
	return assets
		.filter((a) => a.referencedBy === null && now - a.createdAt > ASSET_MAX_AGE_MS)
		.map((a) => a.id);
}
