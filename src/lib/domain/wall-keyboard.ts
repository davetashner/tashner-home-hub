/**
 * Editing rules behind the wall's pop-up keyboard, which types into whatever text field was tapped
 * (the kiosk has no OS keyboard). No DOM: the component reads the field, asks here, writes back.
 */
import { KEYBOARD_ROWS } from './keyboard.js';

export type Layer = 'letters' | 'symbols';

export const LAYERS: Record<Layer, readonly (readonly string[])[]> = {
	letters: KEYBOARD_ROWS,
	symbols: [
		KEYBOARD_ROWS[0]!,
		['@', '#', '$', '%', '&', '*', '(', ')', '+', '='],
		['!', '?', "'", '"', ':', ';', '/', '_', '~'],
		[',', '.', '-', '<', '>', '[', ']', '{', '}', '\\']
	]
};

/**
 * How a field takes keys: `sentence` starts with a capital, `plain` never does (email, password,
 * web address), `numeric` accepts only digits, a dot and a minus.
 */
export type FieldKind = 'sentence' | 'plain' | 'numeric';

const INPUT_KINDS: Record<string, FieldKind> = {
	text: 'sentence',
	search: 'sentence',
	email: 'plain',
	url: 'plain',
	password: 'plain',
	tel: 'numeric',
	number: 'numeric'
};

export interface FieldInfo {
	tag: string;
	/** The `type` attribute of an input; ignored for a textarea. */
	type?: string;
	readOnly?: boolean;
	disabled?: boolean;
	/** `inputmode="none"` opts a field out: it brings its own way to type. */
	inputMode?: string;
	autocapitalize?: string;
}

/** The kind of keyboard a tapped element needs, or null when it is not a field to type in. */
export function fieldKind(field: FieldInfo): FieldKind | null {
	if (field.readOnly || field.disabled || field.inputMode === 'none') return null;
	const tag = field.tag.toLowerCase();
	let kind: FieldKind | undefined;
	if (tag === 'textarea') kind = 'sentence';
	else if (tag === 'input') kind = INPUT_KINDS[(field.type || 'text').toLowerCase()];
	if (!kind) return null;
	if (field.inputMode === 'numeric' || field.inputMode === 'decimal') return 'numeric';
	const noCaps = field.autocapitalize === 'off' || field.autocapitalize === 'none';
	return kind === 'sentence' && noCaps ? 'plain' : kind;
}

/** A field's text and its selection (start === end is a caret). */
export interface Edit {
	value: string;
	start: number;
	end: number;
}

export type WallKey = { type: 'char'; char: string } | { type: 'backspace' };

export interface FieldRules {
	kind: FieldKind;
	/** The field's `maxlength`, or null for no limit. */
	max: number | null;
}

const NUMERIC = /^[0-9.-]$/;

/** Applies one key at the selection. A key the field cannot take returns the same edit. */
export function typeKey(edit: Edit, key: WallKey, rules: FieldRules): Edit {
	const before = edit.value.slice(0, edit.start);
	const after = edit.value.slice(edit.end);
	if (key.type === 'backspace') {
		if (edit.end > edit.start) return { value: before + after, start: edit.start, end: edit.start };
		// An emoji is two UTF-16 units: remove both, never half.
		const last = before.charCodeAt(before.length - 1);
		const kept = before.slice(0, last >= 0xdc00 && last <= 0xdfff ? -2 : -1);
		return { value: kept + after, start: kept.length, end: kept.length };
	}
	if (rules.kind === 'numeric' && !NUMERIC.test(key.char)) return edit;
	const value = before + key.char + after;
	if (rules.max !== null && value.length > rules.max) return edit;
	const caret = before.length + key.char.length;
	return { value, start: caret, end: caret };
}

/** Whether the next letter should be a capital: the start of the text, a sentence or a line. */
export function wantsCapital(before: string, kind: FieldKind): boolean {
	return kind === 'sentence' && /(^|[.!?]\s|\n)$/.test(before);
}

/**
 * A number input empties itself when given a half-typed number such as "1." or "-". This is the
 * longest finished number in what was typed, so the field keeps a value while the rest arrives.
 */
export function finishedNumber(typed: string): string {
	return /^-?\d+(\.\d+)?/.exec(typed)?.[0] ?? '';
}

/** What the keyboard's own text line shows: passwords stay hidden. */
export function previewText(value: string, type: string | undefined): string {
	return type === 'password' ? '•'.repeat(value.length) : value;
}
