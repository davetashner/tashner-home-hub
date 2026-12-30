import { describe, expect, it } from 'vitest';
import {
	QUICK_IDEAS,
	formatBatteryLabel,
	isValidStickerFileKind,
	printerBadgeLabel,
	validateCharacterId,
	validateCharacterName,
	validateStickerId,
	validateStickerPrompt
} from './stickers.js';

describe('stickers domain', () => {
	it('validates prompts, IDs, and file kinds', () => {
		expect(validateStickerPrompt('  happy   cat  ')).toBe('happy cat');
		expect(validateStickerPrompt('')).toBeNull();
		expect(validateStickerPrompt('   ')).toBeNull();
		expect(validateStickerPrompt(42)).toBeNull();
		expect(validateStickerPrompt('a'.repeat(241))).toBeNull();

		expect(validateStickerId('20261225_212432_600b3f')).toBe('20261225_212432_600b3f');
		expect(validateStickerId('../secret')).toBeNull();
		expect(validateStickerId('ab')).toBeNull();
		expect(validateStickerId(null)).toBeNull();

		expect(validateCharacterId('sparky')).toBe('sparky');
		expect(validateCharacterId('blue_bear')).toBe('blue_bear');
		expect(validateCharacterId('../bad')).toBeNull();
		expect(validateCharacterId('')).toBeNull();
		expect(validateCharacterName('  Captain   Whiskers  ')).toBe('Captain Whiskers');
		expect(validateCharacterName('')).toBeNull();
		expect(validateCharacterName('a'.repeat(49))).toBeNull();

		expect(isValidStickerFileKind('image.png')).toBe(true);
		expect(isValidStickerFileKind('thermal.png')).toBe(true);
		expect(isValidStickerFileKind('preview.jpg')).toBe(true);
		expect(isValidStickerFileKind('meta.json')).toBe(false);
		expect(isValidStickerFileKind(123)).toBe(false);
	});

	it('formats battery percent and status badges', () => {
		expect(formatBatteryLabel(85)).toBe('85%');
		expect(formatBatteryLabel(120)).toBe('100%');
		expect(formatBatteryLabel(-5)).toBe('0%');
		expect(formatBatteryLabel(null)).toBe('');
		expect(formatBatteryLabel(undefined)).toBe('');

		const badge = (
			configured: boolean,
			reachable: boolean,
			busy: string | null,
			online: boolean,
			state: string,
			battery_percent?: number | null
		) =>
			printerBadgeLabel({
				configured,
				reachable,
				busy,
				printer: { online, state, battery_percent }
			});

		expect(badge(false, false, null, false, 'offline')).toBe('Not set up');
		expect(badge(true, false, null, false, 'offline')).toBe('Server offline');
		expect(badge(true, true, 'Drawing: dragon', true, 'idle')).toBe('Drawing: dragon');
		expect(badge(true, true, null, false, 'offline')).toBe('Printer sleeping');
		expect(badge(true, true, null, true, 'printing')).toBe('Printing...');
		expect(badge(true, true, null, true, 'listening')).toBe('Listening...');
		expect(badge(true, true, null, true, 'generating')).toBe('Drawing...');
		expect(badge(true, true, null, true, 'idle', 82)).toBe('Ready · 82%');
		expect(badge(true, true, null, true, 'idle', null)).toBe('Ready');
	});

	it('ships valid quick idea chips', () => {
		expect(QUICK_IDEAS.length).toBeGreaterThanOrEqual(6);
		for (const idea of QUICK_IDEAS) expect(validateStickerPrompt(idea.prompt)).toBe(idea.prompt);
	});
});
