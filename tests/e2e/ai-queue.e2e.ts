import { expect, test } from '@playwright/test';
import { ensureHousehold, signInAsAdult } from './adult';
import { expectTappable } from './tap';
import { gotoHydrated } from './hydrated';

// The Studio and the queue are mocked API responses, so nothing leaves the test server.
test.use({ serviceWorkers: 'block' });
test.beforeAll(ensureHousehold);

const studioDown = {
	mode: 'on',
	problems: [],
	enabled: true,
	features: [],
	modalities: [
		{
			modality: 'text',
			label: 'Writing',
			state: 'unavailable',
			checkedAt: 1_700_000_000_000,
			error: 'The Studio is not answering.'
		}
	]
};

const job = (id: string, over: object) => ({
	id,
	feature: 'quick-add',
	status: 'queued',
	progress: null,
	assetIds: [],
	errorCode: null,
	modality: 'text',
	priority: 'interactive',
	queuedAt: 1_700_000_000_000,
	durationMs: null,
	...over
});

function queueState() {
	return {
		running: [] as object[],
		waiting: [
			job('w1', {}),
			job('w2', { feature: 'wall-art', priority: 'nightly', modality: 'image' })
		],
		queued: { interactive: 1, routine: 0, nightly: 1 },
		recent: [
			job('f1', {
				feature: 'morning-briefing',
				status: 'failed',
				errorCode: 'timeout',
				priority: 'routine',
				durationMs: 61_000
			})
		]
	};
}

test('with the Studio offline, a grown-up sees waiting jobs, cancels one and retries a failure @J21.2', async ({
	page
}, info) => {
	const state = queueState();
	const calls: string[] = [];
	await page.route('**/api/ai/status', (route) => route.fulfill({ json: studioDown }));
	await page.route('**/api/ai/queue', (route) => route.fulfill({ json: state }));
	await page.route('**/api/ai/jobs/**', (route) => {
		const req = route.request();
		calls.push(`${req.method()} ${new URL(req.url()).pathname}`);
		if (req.method() === 'DELETE') {
			state.waiting = state.waiting.filter((j) => (j as { id: string }).id !== 'w1');
			state.queued.interactive = 0;
		} else {
			state.recent = [];
			state.waiting.push(job('f1', { feature: 'morning-briefing', priority: 'routine' }));
			state.queued.routine = 1;
		}
		return route.fulfill({ json: {} });
	});
	await signInAsAdult(page, `e2e-ai-queue-${info.project.name}`);
	await gotoHydrated(page, '/settings/ai');

	// Offline: jobs wait, and the page says why.
	await expect(page.getByTestId('ai-queue-offline')).toBeVisible();
	await expect(page.getByTestId('ai-queue-counts')).toContainText('0 running · 2 waiting');
	await expect(page.getByTestId('ai-queue-active')).toHaveCount(2);

	// Cancelling removes the row at once.
	const cancel = page.getByRole('button', { name: 'Cancel quick add' });
	await expectTappable(cancel);
	await cancel.click();
	await expect(page.getByTestId('ai-queue-active')).toHaveCount(1);
	await expect(page.getByTestId('ai-queue-counts')).toContainText('1 waiting');

	// A failed job says what went wrong, and Retry puts it back in the queue.
	const failed = page.getByTestId('ai-queue-recent').filter({ hasText: 'morning briefing' });
	await expect(failed.getByTestId('ai-queue-outcome')).toHaveText(
		'Failed · 61 s · The Studio took too long'
	);
	const retry = page.getByRole('button', { name: 'Retry morning briefing' });
	await expectTappable(retry);
	await retry.click();
	await expect(page.getByTestId('ai-queue-active')).toHaveCount(2);
	expect(calls).toEqual(['DELETE /api/ai/jobs/w1', 'POST /api/ai/jobs/f1/retry']);
});

test('a cancel the hub refuses puts the job back and says so @J21.2', async ({ page }, info) => {
	await page.route('**/api/ai/status', (route) => route.fulfill({ json: studioDown }));
	await page.route('**/api/ai/queue', (route) => route.fulfill({ json: queueState() }));
	await page.route('**/api/ai/jobs/**', (route) => route.fulfill({ status: 409, json: {} }));
	await signInAsAdult(page, `e2e-ai-queue-fail-${info.project.name}`);
	await gotoHydrated(page, '/settings/ai');
	await expect(page.getByTestId('ai-queue-active')).toHaveCount(2);
	await page.getByRole('button', { name: 'Cancel quick add' }).click();
	await expect(page.getByRole('alert')).toHaveText('Could not do that. Try again.');
	await expect(page.getByTestId('ai-queue-active')).toHaveCount(2);
});
