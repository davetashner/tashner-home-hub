import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDb } from '#lib/server/db/index.js';
import { createGateway } from './gateway.js';
import { aiFeatureOn, readAiSettings, saveAiSettings } from './settings.js';
import type { Fetch } from './text.js';

const env = {
	HUB_AI_TEXT_URL: 'http://192.168.0.10:8080/v1',
	HUB_AI_TEXT_KEY: 'sk-test',
	HUB_AI_TEXT_MODEL: 'text-model'
};
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A Studio that offers `ids` and answers chats with {"ok":true}. */
function studio(ids = ['text-model'], down = false) {
	const urls: string[] = [];
	const doFetch: Fetch = async (url) => {
		urls.push(url);
		if (down) throw new TypeError('fetch failed');
		if (url.endsWith('/models')) return ok({ data: ids.map((id) => ({ id })) });
		return ok({ choices: [{ message: { content: '{"ok":true}' } }] });
	};
	return { urls, doFetch };
}
const quiet = () => undefined;
const state = (g: ReturnType<typeof createGateway>, m: string) =>
	g.statuses().find((s) => s.modality === m)!;

describe('createGateway', () => {
	afterEach(() => vi.useRealTimers());

	it('is off with every modality off when nothing is set', async () => {
		const logs: string[] = [];
		const g = createGateway({ env: {}, log: (m) => logs.push(m) });
		expect(g.config.mode).toBe('off');
		expect(g.statuses().every((s) => s.state === 'off')).toBe(true);
		g.start().stop();
		expect(logs).toEqual(['[ai] off: no HUB_AI_* settings.']);
		await expect(g.chat({ user: 'x', parse: () => 1, fake: 1 })).rejects.toMatchObject({
			code: 'unavailable'
		});
	});

	it('logs config problems once at start', () => {
		const logs: string[] = [];
		createGateway({ env: { ...env, HUB_AI_TEXT_MODEL: '' }, log: (m) => logs.push(m) })
			.start()
			.stop();
		expect(logs[0]).toMatch(/HUB_AI_TEXT_MODEL/);
	});

	it('checks text and vision, and marks media as not set up yet', async () => {
		const { doFetch } = studio();
		const g = createGateway({ env, fetch: doFetch, now: () => 1000, log: quiet });
		expect(state(g, 'text').state).toBe('checking');
		await g.checkNow();
		expect(state(g, 'text')).toMatchObject({ state: 'available', checkedAt: 1000, error: null });
		expect(g.isAvailable('text')).toBe(true);
		expect(state(g, 'vision')).toMatchObject({ state: 'unavailable' });
		expect(state(g, 'image')).toMatchObject({ state: 'unavailable', error: 'Not set up yet.' });
	});

	it('reports an unreachable Studio as unavailable and a refused key as a problem', async () => {
		const down = createGateway({ env, fetch: studio([], true).doFetch, log: quiet });
		await down.checkNow();
		expect(state(down, 'text').state).toBe('unavailable');

		const refused = createGateway({ env, fetch: async () => ok({}, 401), log: quiet });
		await refused.checkNow();
		expect(state(refused, 'text').state).toBe('error');
	});

	it('refuses an address outside the house, without sending anything', async () => {
		const { urls, doFetch } = studio();
		const g = createGateway({
			env: { ...env, HUB_AI_TEXT_URL: 'http://8.8.8.8/v1' },
			fetch: doFetch,
			log: quiet
		});
		await g.checkNow();
		expect(state(g, 'text')).toMatchObject({ state: 'error' });
		expect(state(g, 'text').error).toMatch(/not on the home network/);
		await expect(g.chat({ user: 'x', parse: () => 1, fake: 1 })).rejects.toMatchObject({
			code: 'refused'
		});
		expect(urls).toEqual([]);
	});

	it('resolves names: private answers pass, public or failed lookups are refused', async () => {
		const run = async (lookup: (h: string) => Promise<string[]>) => {
			const g = createGateway({
				env: { ...env, HUB_AI_TEXT_URL: 'http://studio.example/v1' },
				fetch: studio().doFetch,
				lookup,
				log: quiet
			});
			await g.checkNow();
			return state(g, 'text').state;
		};
		expect(await run(async () => ['192.168.0.10'])).toBe('available');
		expect(await run(async () => ['192.168.0.10', '8.8.8.8'])).toBe('error');
		expect(await run(async () => [])).toBe('error');
		expect(
			await run(async () => {
				throw new Error('ENOTFOUND');
			})
		).toBe('error');

		const local = createGateway({
			env: { ...env, HUB_AI_TEXT_URL: 'http://studio.local/v1' },
			fetch: studio().doFetch,
			lookup: async () => {
				throw new Error('should not look up .local');
			},
			log: quiet
		});
		await local.checkNow();
		expect(state(local, 'text').state).toBe('available');
	});

	it('runs a test job per modality', async () => {
		let t = 0;
		const g = createGateway({ env, fetch: studio().doFetch, now: () => (t += 50), log: quiet });
		const result = await g.test('text');
		expect(result).toMatchObject({ ok: true });
		expect(result.ms).toBeGreaterThan(0);
		expect(state(g, 'text').state).toBe('available');
		expect(await g.test('vision')).toMatchObject({ ok: false, error: /picture-reading/ });
		expect(await g.test('music')).toMatchObject({ ok: false, error: 'Not set up yet.' });
	});

	it('uses the fake provider, including its offline mode', async () => {
		const fake = createGateway({ env: { HUB_AI: 'fake' }, log: quiet });
		await fake.checkNow();
		expect(state(fake, 'text').state).toBe('available');
		expect(await fake.test('vision')).toMatchObject({ ok: true });

		const offline = createGateway({ env: { HUB_AI: 'fake', HUB_AI_FAKE: 'offline' }, log: quiet });
		expect(await offline.test('text')).toMatchObject({ ok: false });
		expect(state(offline, 'text').state).toBe('unavailable');
	});

	it('checks in the background, backing off while down, and stops', async () => {
		vi.useFakeTimers();
		const { urls, doFetch } = studio([], true);
		const g = createGateway({ env, fetch: doFetch, log: quiet });
		const job = g.start();
		await vi.advanceTimersByTimeAsync(0);
		const first = urls.length;
		expect(first).toBeGreaterThan(0);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(urls.length).toBeGreaterThan(first);
		const second = urls.length;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(urls.length).toBe(second); // backed off to 2 minutes
		job.stop();
		await vi.advanceTimersByTimeAsync(600_000);
		expect(urls.length).toBeLessThanOrEqual(second + 2);
	});
});

describe('AI settings store', () => {
	let dir = '';
	afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

	it('defaults off, saves patches and checks feature switches', () => {
		dir = mkdtempSync(join(tmpdir(), 'ai-settings-'));
		const db = openDb(join(dir, 'a.db'));
		expect(readAiSettings(db)).toEqual({ enabled: false, features: {} });
		expect(saveAiSettings(db, { nope: 1 })).toBeNull();
		expect(saveAiSettings(db, { features: { 'quick-add': true } })).toEqual({
			enabled: false,
			features: { 'quick-add': true }
		});
		expect(aiFeatureOn(db, 'quick-add')).toBe(false);
		saveAiSettings(db, { enabled: true });
		expect(aiFeatureOn(db, 'quick-add')).toBe(true);
		db.$client.prepare(`update settings set value = '{bad' where key = 'ai.settings'`).run();
		expect(readAiSettings(db)).toEqual({ enabled: false, features: {} });
		db.$client.close();
	});
});
