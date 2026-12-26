import { expect, test } from '@playwright/test';
import { ensureHousehold } from './adult';
import { gotoHydrated } from './hydrated';

const READY_STICKER_STATUS = {
	configured: true,
	reachable: true,
	printer: { online: true, state: 'idle', battery_percent: 90 },
	busy: null,
	last_error: null,
	settings: null,
	styles: [],
	models: [],
	sticker_count: 0,
	stickers: []
};

test('prints a sticker from an active drawing, a board drawing, and the Stickers drawer @J18.17', async ({
	page
}) => {
	ensureHousehold();
	const uploads: Array<Record<string, unknown>> = [];

	await page.route('**/api/stickers', (route) => route.fulfill({ json: READY_STICKER_STATUS }));
	await page.route('**/api/stickers/upload', async (route) => {
		const body = route.request().postDataJSON() as Record<string, unknown>;
		uploads.push(body);
		await route.fulfill({
			json: {
				sticker: {
					id: `st_${uploads.length}`,
					prompt: String(body.caption ?? 'Hub Drawing'),
					style: 'custom',
					model: 'upload',
					source: String(body.source ?? 'drawing'),
					dither: String(body.dither ?? 'atkinson'),
					width: 384,
					height: 384,
					elapsed: 0.1,
					created_at: new Date().toISOString(),
					print_count: body.print ? 1 : 0
				},
				print: body.print ? { ok: true } : null
			}
		});
	});
	await page.route('**/api/stickers/*/*', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/png',
			body: Buffer.from(
				'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
				'base64'
			)
		})
	);

	await gotoHydrated(page, '/');

	// 1. Open Drawing sheet, draw a stroke, and print directly from the canvas.
	await page.getByTestId('note-draw').click();
	const canvas = page.getByTestId('draw-canvas');
	const box = (await canvas.boundingBox())!;
	await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 6 });
	await page.mouse.up();

	await page.getByTestId('draw-print-sticker').click();
	await expect(page.getByTestId('draw-note')).toHaveText('Sent to the sticker printer!');
	expect(uploads).toHaveLength(1);
	expect(uploads[0]).toMatchObject({ source: 'drawing', print: true, dither: 'atkinson' });
	expect(String(uploads[0]?.image_base64)).toMatch(/^data:image\/png;base64,/);

	// 2. Post the drawing to the Home board, zoom it, and print a sticker from the zoomed drawing.
	const postedPromise = page.waitForResponse(
		(r) => r.url().endsWith('/api/notes') && r.request().method() === 'POST' && r.ok()
	);
	await page.getByTestId('draw-post').click();
	await page.getByTestId('draw-author').first().click();
	const posted = (await (await postedPromise).json()) as { id: string };

	try {
		const noteImage = page.getByTestId('note-image').last();
		await expect(noteImage).toBeVisible();
		await noteImage.click();

		await expect(page.getByTestId('note-zoom')).toBeVisible();
		await page.getByTestId('note-zoom-sticker').click();
		await expect(page.getByTestId('note-zoom-sticker-note')).toHaveText(
			'Sent to the sticker printer!'
		);
		expect(uploads).toHaveLength(2);
		expect(String(uploads[1]?.image_base64)).toMatch(/^data:image\/png;base64,/);
		await page.getByTestId('note-zoom-close').click();

		// 3. Visit Stickers page, pick an existing hub drawing, and print it.
		await gotoHydrated(page, '/stickers');
		await page.getByTestId('sticker-from-drawing').click();
		const picker = page.getByTestId('sticker-drawing-picker');
		await expect(picker).toBeVisible();
		await picker.getByTestId('sticker-pick-drawing').first().click();
		await expect(page.getByTestId('sticker-preview-card')).toBeVisible();
		expect(uploads).toHaveLength(3);
		expect(uploads[2]).toMatchObject({ source: 'drawing', print: true });
	} finally {
		await page.request.delete(`/api/notes/${posted.id}`, { data: {} });
	}
});
