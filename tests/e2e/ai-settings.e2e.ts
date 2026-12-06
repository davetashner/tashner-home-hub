import { expect, test } from '@playwright/test';
import { ensureHousehold, signInAsAdult } from './adult';
import { expectTappable } from './tap';
import { gotoHydrated } from './hydrated';

// The Studio is simulated: every /api/ai request is mocked, so nothing leaves the test server.
test.use({ serviceWorkers: 'block' });
test.beforeAll(ensureHousehold);

const modality = (id: string, label: string, state: string, error: string | null = null) => ({
	modality: id,
	label,
	state,
	checkedAt: 1_700_000_000_000,
	error
});

const status = {
	mode: 'on',
	problems: [],
	enabled: false,
	features: [],
	modalities: [
		modality('text', 'Writing', 'unavailable', 'The Studio is not answering.'),
		modality(
			'vision',
			'Reading pictures',
			'unavailable',
			'No picture-reading model is set up yet.'
		),
		modality('image', 'Pictures', 'unavailable', 'Not set up yet.')
	]
};

test('a grown-up checks the Studio, tests a model and turns AI on @J21.1', async ({
	page
}, info) => {
	const patches: unknown[] = [];
	await page.route('**/api/ai/status', (route) => route.fulfill({ json: status }));
	await page.route('**/api/ai/settings', (route) => {
		patches.push(route.request().postDataJSON());
		return route.fulfill({ json: { enabled: true, features: {} } });
	});
	await page.route('**/api/ai/test', (route) =>
		route.fulfill({
			json: {
				result: { ok: true, ms: 3400 },
				status: modality('text', 'Writing', 'available')
			}
		})
	);
	await signInAsAdult(page, `e2e-ai-adult-${info.project.name}`);
	await gotoHydrated(page, '/settings');
	await page.getByRole('link', { name: /AI helpers/ }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'AI helpers' })).toBeVisible();

	// Off until a grown-up turns it on; no helpers yet.
	const group = page.getByRole('group', { name: 'Use AI helpers' });
	await expect(group.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByTestId('ai-no-features')).toBeVisible();

	// The Studio is down: the row says so, and a test brings it back.
	const writing = page.getByTestId('ai-modality').filter({ hasText: 'Writing' });
	await expect(writing.getByTestId('ai-modality-state')).toContainText('Not available');
	const testButton = page.getByRole('button', { name: 'Test Writing' });
	await expectTappable(testButton);
	await testButton.click();
	await expect(writing.getByTestId('ai-test-result')).toHaveText('Answered in 3.4 s.');
	await expect(writing.getByTestId('ai-modality-state')).toHaveText('Working');

	// Turning AI on flips at once and saves.
	const on = group.getByRole('button', { name: 'On' });
	await expectTappable(on);
	await on.click();
	await expect(on).toHaveAttribute('aria-pressed', 'true');
	await expect.poll(() => patches).toEqual([{ enabled: true }]);
});

test('a failed save puts the switch back and says so @J21.1', async ({ page }, info) => {
	await page.route('**/api/ai/status', (route) => route.fulfill({ json: status }));
	await page.route('**/api/ai/settings', (route) => route.fulfill({ status: 500, json: {} }));
	await signInAsAdult(page, `e2e-ai-fail-${info.project.name}`);
	await gotoHydrated(page, '/settings/ai');
	const group = page.getByRole('group', { name: 'Use AI helpers' });
	await group.getByRole('button', { name: 'On' }).click();
	await expect(page.getByRole('alert')).toHaveText('Could not save that. Try again.');
	await expect(group.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
});

test('with AI not set up, the page explains how @J21.1', async ({ page }, info) => {
	// Not mocked: the test server has no HUB_AI_* settings, so this is the real "off" answer.
	await signInAsAdult(page, `e2e-ai-off-${info.project.name}`);
	await gotoHydrated(page, '/settings/ai');
	await expect(page.getByTestId('ai-not-set-up')).toBeVisible();
	await expect(page.getByRole('group', { name: 'Use AI helpers' })).toHaveCount(0);
});
