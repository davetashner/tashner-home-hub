/**
 * Pure domain helpers for the local AI sticker printer integration.
 * No I/O, no framework imports.
 */

export type StickerDarkness = 'light' | 'normal' | 'dark';
export type StickerDither = 'lineart' | 'atkinson' | 'floyd';
export type StickerFileKind = 'image.png' | 'thermal.png' | 'preview.jpg';

export interface StickerStyleOption {
	id: string;
	name: string;
	card_name: string;
	description: string;
	default_dither: StickerDither;
}

export interface StickerModelOption {
	id: string;
	name: string;
	steps: string;
}

export interface StickerSettings {
	timezone: string;
	volume: number;
	darkness: StickerDarkness;
	default_style: string;
	model: string;
	auto_print_voice: boolean;
	caption_on_screen: boolean;
}

export interface StickerPrinterInfo {
	online: boolean;
	state: string;
	device_sn?: string | null;
	firmware_version?: string | null;
	board_version?: string | null;
	battery_percent?: number | null;
	battery_raw?: string | null;
	last_seen?: string | null;
}

export interface StickerStatusPayload {
	configured: boolean;
	reachable: boolean;
	printer: StickerPrinterInfo;
	busy: string | null;
	last_error: string | null;
	settings: StickerSettings | null;
	styles: StickerStyleOption[];
	models: StickerModelOption[];
	sticker_count: number;
}

export interface StickerItem {
	id: string;
	prompt: string;
	style: string;
	model: string;
	source: string;
	dither: string;
	width: number;
	height: number;
	elapsed: number;
	created_at: string;
	print_count: number;
}

export interface StickerCharacter {
	id: string;
	name: string;
	aliases: string[];
	image: string;
	description: string;
}

export interface QuickIdea {
	emoji: string;
	label: string;
	prompt: string;
}

export const QUICK_IDEAS: readonly QuickIdea[] = [
	{ emoji: '🦄', label: 'Unicorn', prompt: 'happy unicorn with stars' },
	{ emoji: '🐱', label: 'Kitten', prompt: 'cute sleepy kitten in a teacup' },
	{ emoji: '🦕', label: 'Dino', prompt: 'friendly baby dinosaur smiling' },
	{ emoji: '🦋', label: 'Butterfly', prompt: 'butterfly with patterned wings' },
	{ emoji: '🌈', label: 'Rainbow', prompt: 'smiling rainbow with fluffy clouds' },
	{ emoji: '🚀', label: 'Rocket', prompt: 'rocket ship flying past planets' },
	{ emoji: '🐶', label: 'Puppy', prompt: 'playful puppy wearing a crown' },
	{ emoji: '🧜‍♀️', label: 'Mermaid', prompt: 'cheerful mermaid with little fish' }
];

export const STICKER_ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/;
export const CHARACTER_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
export const STICKER_FILE_KINDS: ReadonlySet<string> = new Set<StickerFileKind>([
	'image.png',
	'thermal.png',
	'preview.jpg'
]);

export function validateStickerPrompt(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const cleaned = raw.trim().replace(/\s+/g, ' ');
	if (cleaned.length < 1 || cleaned.length > 240) return null;
	return cleaned;
}

export function validateStickerId(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	return STICKER_ID_PATTERN.test(raw) ? raw : null;
}

export function validateCharacterId(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	return CHARACTER_ID_PATTERN.test(raw) ? raw : null;
}

export function validateCharacterName(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const cleaned = raw.trim().replace(/\s+/g, ' ');
	if (cleaned.length < 1 || cleaned.length > 48) return null;
	return cleaned;
}

export function isValidStickerFileKind(raw: unknown): raw is StickerFileKind {
	return typeof raw === 'string' && STICKER_FILE_KINDS.has(raw);
}

export function formatBatteryLabel(percent: number | null | undefined): string {
	if (typeof percent !== 'number' || !Number.isFinite(percent)) return '';
	return `${Math.max(0, Math.min(100, Math.round(percent)))}%`;
}

export function printerBadgeLabel(
	status: Pick<StickerStatusPayload, 'configured' | 'reachable' | 'printer' | 'busy'>
): string {
	if (!status.configured) return 'Not set up';
	if (!status.reachable) return 'Server offline';
	if (status.busy) return status.busy;
	if (!status.printer.online) return 'Printer sleeping';
	if (status.printer.state === 'printing') return 'Printing...';
	if (status.printer.state === 'listening') return 'Listening...';
	if (status.printer.state === 'generating') return 'Drawing...';
	const bat = formatBatteryLabel(status.printer.battery_percent);
	return bat ? `Ready · ${bat}` : 'Ready';
}
