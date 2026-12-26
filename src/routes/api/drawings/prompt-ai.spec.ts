import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hub-drawing-prompt-ai-'));
process.env.HUB_AI = 'fake';
process.env.HUB_AI_FAKE = 'ok';

const { getDb } = await import('#lib/server/db/index.js');
const { getGateway } = await import('#lib/server/ai/gateway.js');
const { saveAiSettings } = await import('#lib/server/ai/settings.js');
const api = await import('./prompt-ai/+server.js');

const post = async (body: unknown) => {
	const res = await api.POST({
		request: new Request('http://example.com/api/drawings/prompt-ai', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		})
	} as Parameters<typeof api.POST>[0]);
	return res.json();
};

describe('POST /api/drawings/prompt-ai', () => {
	it('returns available:false while AI or the feature switch is off', async () => {
		await getGateway().checkNow();
		expect(await post({ action: 'shuffle', date: '2026-12-26' })).toEqual({ available: false });
		expect(await post({ action: 'start', prompt: 'Draw a fox' })).toEqual({ available: false });
	});

	it('returns AI prompts and starter sketches when enabled and validates bad requests', async () => {
		saveAiSettings(getDb(), { enabled: true, features: { 'drawing-ideas': true } });
		const shuffled = await post({
			action: 'shuffle',
			date: '2026-12-26',
			recent: ['Draw a dog driving a bus']
		});
		expect(shuffled.available).toBe(true);
		expect(shuffled.prompts.length).toBeGreaterThanOrEqual(2);

		const started = await post({ action: 'start', prompt: 'Draw a sleepy bear' });
		expect(started.available).toBe(true);
		expect(started.sketch.shapes.length).toBeGreaterThanOrEqual(2);

		await expect(post({ action: 'nope' })).rejects.toMatchObject({ status: 400 });
		await expect(post({ action: 'start', prompt: '   ' })).rejects.toMatchObject({ status: 400 });
	});
});
