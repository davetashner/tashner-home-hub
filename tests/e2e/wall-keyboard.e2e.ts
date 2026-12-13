import { expect, test, type Page } from '@playwright/test';
import { asWallDisplay } from './display';
import { openKid, seedKid } from './kid';
import { expectTappable } from './tap';

// The kiosk has no OS keyboard: tapping any text field on the wall brings up the hub's own.

const keyboard = (page: Page) => page.getByTestId('wall-keyboard');
const key = (page: Page, name: string) => page.getByTestId(`wall-key-${name}`);
const tapKeys = async (page: Page, text: string) => {
	for (const ch of text) await key(page, ch === ' ' ? 'space' : ch).click();
};

async function openGoalForm(page: Page, label: string) {
	const s = await seedKid(page, label);
	await openKid(page, s);
	await page.getByTestId('open-goals').click();
	await page.getByTestId('goal-new').click();
	return page.getByTestId('goal-title');
}

test('tapping a text field on the wall opens a keyboard that types into it @J1.17', async ({
	page,
	context
}, info) => {
	await asWallDisplay(context);
	const title = await openGoalForm(page, `wall kb ${info.project.name}`);
	await expect(keyboard(page)).toBeHidden();

	await title.click();
	await expect(keyboard(page)).toBeVisible();
	await expectTappable(key(page, 'q'));
	await expectTappable(key(page, 'done'));
	// The field stays in view above the keyboard, and keeps the focus while keys are tapped.
	const field = (await title.boundingBox())!;
	const panel = (await keyboard(page).boundingBox())!;
	expect(field.y + field.height).toBeLessThanOrEqual(panel.y);

	// The first letter is a capital on its own; the rest are not.
	await tapKeys(page, 'lego 2x');
	await key(page, 'backspace').click();
	await expect(title).toHaveValue('Lego 2');
	await expect(title).toBeFocused();
	await expect(page.getByTestId('wall-keyboard-text')).toHaveText('Lego 2');

	// Symbols are one tap away, and letters come back.
	await key(page, 'layer').click();
	await key(page, '!').click();
	await key(page, 'layer').click();
	await expect(key(page, 'q')).toBeVisible();
	await expect(title).toHaveValue('Lego 2!');

	// Keys type at the caret, not only at the end.
	await title.evaluate((el: HTMLInputElement) => el.setSelectionRange(4, 4));
	await tapKeys(page, 's');
	await expect(title).toHaveValue('Legos 2!');

	// Done puts the keyboard away; the form saves what was typed.
	await key(page, 'done').click();
	await expect(keyboard(page)).toBeHidden();
	await page.getByTestId('goal-save').click();
	await expect(page.getByTestId('goal-card')).toContainText('Legos 2!');
});

test('the wall keyboard goes away when something else is tapped or the field closes @J1.17', async ({
	page,
	context
}, info) => {
	await asWallDisplay(context);
	const title = await openGoalForm(page, `wall kb away ${info.project.name}`);

	await title.click();
	await expect(keyboard(page)).toBeVisible();
	await page.getByTestId('goal-emoji').first().click();
	await expect(keyboard(page)).toBeHidden();

	// Tapping the field again brings it back; closing the sheet under it puts it away.
	await title.click();
	await tapKeys(page, 'a');
	await expect(title).toHaveValue('A');
	await page.getByTestId('goals-close').click();
	await expect(keyboard(page)).toBeHidden();
});

test('a personal device keeps its own keyboard: no on-screen one @J1.17', async ({
	page
}, info) => {
	const title = await openGoalForm(page, `no wall kb ${info.project.name}`);
	await title.click();
	await expect(title).toBeFocused();
	await expect(keyboard(page)).toBeHidden();
});
