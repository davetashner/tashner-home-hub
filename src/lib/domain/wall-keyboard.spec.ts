import { describe, expect, it } from 'vitest';
import {
	fieldKind,
	finishedNumber,
	LAYERS,
	previewText,
	typeKey,
	wantsCapital,
	type Edit,
	type FieldRules,
	type WallKey
} from './wall-keyboard.js';

const ch = (char: string): WallKey => ({ type: 'char', char });
const back: WallKey = { type: 'backspace' };
const at = (value: string, start = value.length, end = start): Edit => ({ value, start, end });
const text: FieldRules = { kind: 'sentence', max: null };

describe('fieldKind', () => {
	it('knows the fields a keyboard can type in', () => {
		expect(fieldKind({ tag: 'INPUT' })).toBe('sentence');
		expect(fieldKind({ tag: 'input', type: '' })).toBe('sentence');
		expect(fieldKind({ tag: 'input', type: 'Search' })).toBe('sentence');
		expect(fieldKind({ tag: 'TEXTAREA', type: 'textarea' })).toBe('sentence');
		expect(fieldKind({ tag: 'input', type: 'email' })).toBe('plain');
		expect(fieldKind({ tag: 'input', type: 'password' })).toBe('plain');
		expect(fieldKind({ tag: 'input', type: 'number' })).toBe('numeric');
	});
	it('ignores everything else', () => {
		for (const type of ['checkbox', 'range', 'date', 'time', 'file', 'color'])
			expect(fieldKind({ tag: 'input', type })).toBeNull();
		expect(fieldKind({ tag: 'button' })).toBeNull();
		expect(fieldKind({ tag: 'select' })).toBeNull();
	});
	it('skips fields that cannot be edited or opt out', () => {
		expect(fieldKind({ tag: 'input', readOnly: true })).toBeNull();
		expect(fieldKind({ tag: 'input', disabled: true })).toBeNull();
		expect(fieldKind({ tag: 'textarea', inputMode: 'none' })).toBeNull();
	});
	it('follows inputmode and autocapitalize hints', () => {
		expect(fieldKind({ tag: 'input', inputMode: 'numeric' })).toBe('numeric');
		expect(fieldKind({ tag: 'input', inputMode: 'decimal' })).toBe('numeric');
		expect(fieldKind({ tag: 'input', autocapitalize: 'off' })).toBe('plain');
		expect(fieldKind({ tag: 'input', autocapitalize: 'none' })).toBe('plain');
		expect(fieldKind({ tag: 'input', type: 'number', autocapitalize: 'off' })).toBe('numeric');
	});
});

describe('typeKey', () => {
	it('types at the caret', () => {
		expect(typeKey(at('mlk', 1), ch('i'), text)).toEqual(at('milk', 2));
		expect(typeKey(at(''), ch('a'), text)).toEqual(at('a'));
	});
	it('replaces a selection', () => {
		expect(typeKey(at('good dog', 0, 4), ch('b'), text)).toEqual(at('b dog', 1));
	});
	it('backspace removes the character before the caret', () => {
		expect(typeKey(at('milk', 2), back, text)).toEqual(at('mlk', 1));
		expect(typeKey(at('milk', 0), back, text)).toEqual(at('milk', 0));
		expect(typeKey(at(''), back, text)).toEqual(at(''));
	});
	it('backspace removes a selection', () => {
		expect(typeKey(at('good dog', 4, 8), back, text)).toEqual(at('good', 4));
	});
	it('backspace removes a whole emoji', () => {
		expect(typeKey(at('a🐶'), back, text)).toEqual(at('a'));
	});
	it('stops at maxlength, but still lets a selection be replaced', () => {
		const rules: FieldRules = { kind: 'sentence', max: 3 };
		const full = at('abc');
		expect(typeKey(full, ch('d'), rules)).toBe(full);
		expect(typeKey(at('abc', 0, 3), ch('d'), rules)).toEqual(at('d'));
	});
	it('a number field takes only digits, a dot and a minus', () => {
		const rules: FieldRules = { kind: 'numeric', max: null };
		const one = at('1');
		expect(typeKey(one, ch('x'), rules)).toBe(one);
		expect(typeKey(one, ch('.'), rules)).toEqual(at('1.'));
		expect(typeKey(at(''), ch('-'), rules)).toEqual(at('-'));
	});
});

describe('wantsCapital', () => {
	it('capitalises the start of text, sentences and lines', () => {
		expect(wantsCapital('', 'sentence')).toBe(true);
		expect(wantsCapital('Done. ', 'sentence')).toBe(true);
		expect(wantsCapital('Really? ', 'sentence')).toBe(true);
		expect(wantsCapital('one\n', 'sentence')).toBe(true);
	});
	it('leaves the middle of a sentence alone', () => {
		expect(wantsCapital('Feed the ', 'sentence')).toBe(false);
		expect(wantsCapital('v1.', 'sentence')).toBe(false);
	});
	it('never capitalises emails, passwords or numbers', () => {
		expect(wantsCapital('', 'plain')).toBe(false);
		expect(wantsCapital('', 'numeric')).toBe(false);
	});
});

describe('finishedNumber', () => {
	it('keeps the finished part of a half-typed number', () => {
		expect(finishedNumber('12')).toBe('12');
		expect(finishedNumber('1.')).toBe('1');
		expect(finishedNumber('1.5')).toBe('1.5');
		expect(finishedNumber('-3')).toBe('-3');
		expect(finishedNumber('-')).toBe('');
		expect(finishedNumber('.')).toBe('');
		expect(finishedNumber('1.2.3')).toBe('1.2');
	});
});

describe('previewText', () => {
	it('hides a password and shows everything else', () => {
		expect(previewText('abc', 'password')).toBe('•••');
		expect(previewText('abc', 'text')).toBe('abc');
		expect(previewText('abc', undefined)).toBe('abc');
	});
});

describe('LAYERS', () => {
	it('gives both layers four rows of single, unique keys', () => {
		for (const rows of Object.values(LAYERS)) {
			expect(rows).toHaveLength(4);
			const keys = rows.flat();
			expect(new Set(keys).size).toBe(keys.length);
			expect(keys.every((k) => k.length === 1)).toBe(true);
		}
	});
});
