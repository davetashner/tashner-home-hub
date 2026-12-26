import { eq } from 'drizzle-orm';
import type { Db } from '#lib/server/db/index.js';
import { settings } from '#lib/server/db/schema.js';
import {
	applyAiSettingsPatch,
	isFeatureOn,
	parseAiSettings,
	type AiSettings
} from '#lib/server/domain/ai-config.js';

const KEY = 'ai.settings';

export interface AiFeature {
	id: string;
	label: string;
	line: string;
}

/**
 * Features that use the Studio, shown as switches in Settings > AI. Each feature bead adds its
 * entry here (e.g. quick add, hub-rv0.3).
 */
export const AI_FEATURES: readonly AiFeature[] = [
	{
		id: 'drawing-ideas',
		label: 'Drawing ideas & starters',
		line: 'Invents fresh prompts for Shuffle and custom starter sketches for Start it.'
	}
];

export function readAiSettings(db: Db): AiSettings {
	const row = db.select().from(settings).where(eq(settings.key, KEY)).get();
	if (!row) return parseAiSettings(null);
	try {
		return parseAiSettings(JSON.parse(row.value));
	} catch {
		return parseAiSettings(null);
	}
}

/** Saves a grown-up's change. Returns null when the patch is malformed. */
export function saveAiSettings(db: Db, patch: unknown): AiSettings | null {
	const next = applyAiSettingsPatch(readAiSettings(db), patch);
	if (!next) return null;
	const value = JSON.stringify(next);
	db.insert(settings)
		.values({ key: KEY, value })
		.onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: Date.now() } })
		.run();
	return next;
}

/** True when the household and this feature's switch are both on. */
export function aiFeatureOn(db: Db, id: string): boolean {
	return isFeatureOn(readAiSettings(db), id);
}
