import { describe, expect, it } from 'vitest';
import {
	ASSET_MAX_AGE_MS,
	DEFAULT_QUEUE_SETTINGS as S,
	afterFailure,
	assetPath,
	assetsToClean,
	canCancel,
	canRetry,
	expireStale,
	extensionFor,
	inNightlyWindow,
	localMinutes,
	offlineDelay,
	parseQueueSettings,
	pickNext,
	recoverOnBoot,
	type QueueJob
} from './ai-queue.js';

const TZ = 'America/New_York';
/** 2026-12-06 in New York (UTC-5): local HH:MM → epoch ms. */
const at = (hhmm: string) => Date.parse(`2026-12-06T${hhmm}:00-05:00`);
const NOON = at('12:00');
const NIGHT = at('02:00');

let seq = 0;
function job(over: Partial<QueueJob> = {}): QueueJob {
	seq++;
	return {
		id: `j${String(seq).padStart(3, '0')}`,
		modality: 'text',
		priority: 'interactive',
		status: 'queued',
		queuedAt: NOON - 1000 + seq,
		attempts: 0,
		offlineRetries: 0,
		notBefore: null,
		...over
	};
}
const ids = (jobs: QueueJob[]) => jobs.map((j) => j.id);

describe('parseQueueSettings', () => {
	it('falls back to defaults for missing or junk values', () => {
		expect(parseQueueSettings(undefined)).toEqual(S);
		expect(parseQueueSettings('nope')).toEqual(S);
		expect(
			parseQueueSettings({
				nightlyStart: '25:00',
				nightlyEnd: 3,
				lightLimit: 0,
				interactiveTtlMs: 1.5
			})
		).toEqual(S);
	});

	it('keeps valid values', () => {
		const raw = {
			nightlyStart: '23:30',
			nightlyEnd: '06:00',
			lightLimit: 4,
			interactiveTtlMs: 120_000
		};
		expect(parseQueueSettings(raw)).toEqual(raw);
	});
});

describe('nightly window', () => {
	it('reads local minutes in the household time zone', () => {
		expect(localMinutes(at('01:30'), TZ)).toBe(90);
		expect(localMinutes(at('00:00'), TZ)).toBe(0);
		expect(localMinutes(at('01:30'), 'UTC')).toBe(6 * 60 + 30);
	});

	it('is [start, end) by default (01:00-05:00)', () => {
		expect(inNightlyWindow(at('00:59'), TZ, S)).toBe(false);
		expect(inNightlyWindow(at('01:00'), TZ, S)).toBe(true);
		expect(inNightlyWindow(at('04:59'), TZ, S)).toBe(true);
		expect(inNightlyWindow(at('05:00'), TZ, S)).toBe(false);
	});

	it('handles a window that crosses midnight', () => {
		const s = { ...S, nightlyStart: '23:00', nightlyEnd: '02:00' };
		expect(inNightlyWindow(at('23:30'), TZ, s)).toBe(true);
		expect(inNightlyWindow(at('01:59'), TZ, s)).toBe(true);
		expect(inNightlyWindow(at('02:00'), TZ, s)).toBe(false);
		expect(inNightlyWindow(at('22:59'), TZ, s)).toBe(false);
	});

	it('is closed when start equals end', () => {
		expect(inNightlyWindow(at('01:00'), TZ, { ...S, nightlyEnd: '01:00' })).toBe(false);
	});
});

describe('pickNext', () => {
	it('starts interactive before routine before nightly, oldest first', () => {
		const n = job({ priority: 'nightly', queuedAt: 1 });
		const r2 = job({ priority: 'routine', queuedAt: 30 });
		const r1 = job({ priority: 'routine', queuedAt: 20 });
		const i = job({ priority: 'interactive', queuedAt: 40 });
		const out = pickNext([n, r2, r1, i], NIGHT, TZ, { ...S, lightLimit: 8 });
		// nightly is held back because an interactive job was waiting when the pick began
		expect(ids(out)).toEqual([i.id, r1.id, r2.id]);
	});

	it('breaks ties on id so the order is stable', () => {
		const b = job({ id: 'b', queuedAt: 5 });
		const a = job({ id: 'a', queuedAt: 5 });
		expect(ids(pickNext([b, a], NOON, TZ, S))).toEqual(['a', 'b']);
	});

	it('runs at most one heavy job, counting one already running', () => {
		const img1 = job({ modality: 'image' });
		const img2 = job({ modality: 'music' });
		expect(ids(pickNext([img1, img2], NOON, TZ, S))).toEqual([img1.id]);
		const busy = job({ modality: 'video', status: 'running' });
		expect(pickNext([busy, img1], NOON, TZ, S)).toEqual([]);
	});

	it('lets light jobs run alongside a heavy one up to the limit', () => {
		const heavy = job({ modality: 'model3d', status: 'running' });
		const t1 = job();
		const t2 = job({ modality: 'vision' });
		const t3 = job({ modality: 'tts' });
		expect(ids(pickNext([heavy, t1, t2, t3], NOON, TZ, S))).toEqual([t1.id, t2.id]);
		const t0 = job({ status: 'running' });
		expect(ids(pickNext([heavy, t0, t1, t2], NOON, TZ, S))).toEqual([t1.id]);
	});

	it('lets a light job pass a heavy job that cannot start', () => {
		const busy = job({ modality: 'image', status: 'running' });
		const heavy = job({ modality: 'image', queuedAt: 1 });
		const light = job({ priority: 'routine', queuedAt: 2 });
		expect(ids(pickNext([busy, heavy, light], NOON, TZ, S))).toEqual([light.id]);
	});

	it('starts nightly jobs only inside the window', () => {
		const n = job({ priority: 'nightly', modality: 'video' });
		expect(pickNext([n], NOON, TZ, S)).toEqual([]);
		expect(ids(pickNext([n], NIGHT, TZ, S))).toEqual([n.id]);
	});

	it('never starts a nightly job while an interactive job waits, even one backing off', () => {
		const n = job({ priority: 'nightly' });
		const i = job({ notBefore: NIGHT + 60_000 });
		expect(pickNext([n, i], NIGHT, TZ, S)).toEqual([]);
	});

	it('lets a heavy nightly job finish after the window closes, holding the heavy slot', () => {
		const late = job({ priority: 'nightly', modality: 'video', status: 'running' });
		const img = job({ modality: 'image' });
		const text = job();
		expect(ids(pickNext([late, img, text], at('06:00'), TZ, S))).toEqual([text.id]);
	});

	it('skips jobs that are backing off and ignores finished ones', () => {
		const waiting = job({ notBefore: NOON + 1 });
		const ready = job({ notBefore: NOON });
		const done = job({ status: 'succeeded' });
		expect(ids(pickNext([waiting, ready, done], NOON, TZ, S))).toEqual([ready.id]);
	});
});

describe('recoverOnBoot', () => {
	it('re-queues running jobs with one more attempt and fails them on the third', () => {
		const a = job({ status: 'running', attempts: 0, notBefore: 5 });
		const b = job({ status: 'running', attempts: 2 });
		const c = job({ status: 'queued' });
		expect(recoverOnBoot([a, b, c], NOON)).toEqual([
			{ id: a.id, status: 'queued', attempts: 1, notBefore: null },
			{ id: b.id, status: 'failed', attempts: 3, errorCode: 'interrupted', finishedAt: NOON }
		]);
	});
});

describe('afterFailure', () => {
	it('keeps attempts and backs off while the Studio is unreachable', () => {
		const j = job({ attempts: 2, offlineRetries: 0 });
		expect(afterFailure(j, 'unavailable', NOON)).toEqual({
			id: j.id,
			status: 'queued',
			offlineRetries: 1,
			notBefore: NOON + 30_000
		});
		const many = job({ offlineRetries: 20 });
		expect(afterFailure(many, 'unavailable', NOON).notBefore).toBe(NOON + 300_000);
	});

	it('doubles the offline wait up to five minutes', () => {
		expect([0, 1, 2, 3, 4].map(offlineDelay)).toEqual([30_000, 60_000, 120_000, 240_000, 300_000]);
		expect(offlineDelay(-1)).toBe(30_000);
	});

	it('uses up an attempt on other errors and fails after the third', () => {
		const j = job({ attempts: 0 });
		expect(afterFailure(j, 'timeout', NOON)).toEqual({
			id: j.id,
			status: 'queued',
			attempts: 1,
			notBefore: NOON + 30_000
		});
		const last = job({ attempts: 2 });
		expect(afterFailure(last, 'malformed', NOON)).toEqual({
			id: last.id,
			status: 'failed',
			attempts: 3,
			errorCode: 'malformed',
			finishedAt: NOON
		});
		expect(afterFailure(job({ attempts: 1 }), 'handler', NOON).notBefore).toBe(NOON + 60_000);
	});
});

describe('expireStale', () => {
	it('expires only interactive jobs still queued past the TTL', () => {
		const old = job({ queuedAt: NOON - S.interactiveTtlMs });
		const fresh = job({ queuedAt: NOON - S.interactiveTtlMs + 1 });
		const routine = job({ priority: 'routine', queuedAt: 0 });
		const nightly = job({ priority: 'nightly', queuedAt: 0 });
		const running = job({ status: 'running', queuedAt: 0 });
		expect(expireStale([old, fresh, routine, nightly, running], NOON, S)).toEqual([
			{ id: old.id, status: 'expired', errorCode: 'expired', finishedAt: NOON }
		]);
	});
});

describe('cancel and retry', () => {
	it('cancels only queued or running jobs and retries only failed or expired ones', () => {
		expect(['queued', 'running', 'succeeded', 'failed'].map((s) => canCancel(s as never))).toEqual([
			true,
			true,
			false,
			false
		]);
		expect(['failed', 'expired', 'cancelled', 'queued'].map((s) => canRetry(s as never))).toEqual([
			true,
			true,
			false,
			false
		]);
	});
});

describe('result files', () => {
	const sha = 'a'.repeat(64);

	it('maps MIME types to extensions, unknown to .bin', () => {
		expect(extensionFor('image/png')).toBe('png');
		expect(extensionFor('Audio/MPEG; charset=binary')).toBe('mp3');
		expect(extensionFor('model/gltf-binary')).toBe('glb');
		expect(extensionFor('application/x-weird')).toBe('bin');
	});

	it('stores files by UTC month and hash', () => {
		expect(assetPath(sha, 'video/mp4', Date.parse('2026-12-31T23:30:00Z'))).toBe(
			`ai/2026-12/${sha}.mp4`
		);
	});

	it('rejects anything that is not a sha256', () => {
		expect(() => assetPath('../etc/passwd', 'image/png', NOON)).toThrow(/sha256/);
		expect(() => assetPath('A'.repeat(64), 'image/png', NOON)).toThrow(/sha256/);
	});

	it('cleans up only unkept files older than 30 days', () => {
		const old = NOON - ASSET_MAX_AGE_MS - 1;
		expect(
			assetsToClean(
				[
					{ id: 'gone', referencedBy: null, createdAt: old },
					{ id: 'kept', referencedBy: 'avatar:m1', createdAt: old },
					{ id: 'young', referencedBy: null, createdAt: NOON - ASSET_MAX_AGE_MS }
				],
				NOON
			)
		).toEqual(['gone']);
	});
});
