import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '#lib/server/db/index.js';
import { requireAdult } from '#lib/server/auth.js';
import { readJson } from '#lib/server/api.js';
import { localDate } from '#lib/domain/kid-chores.js';
import { parsePromptsEnabled, parsePromptsPatch } from '#lib/domain/drawing-prompts.js';
import { householdTimeZone } from '#lib/server/household.js';
import { getGateway } from '#lib/server/ai/gateway.js';
import { aiFeatureOn } from '#lib/server/ai/settings.js';
import type { RequestHandler } from './$types';

const KEY = 'drawing.prompts';

function read(): boolean {
	const row = getDb().select().from(schema.settings).where(eq(schema.settings.key, KEY)).get();
	if (!row) return true;
	try {
		return parsePromptsEnabled(JSON.parse(row.value));
	} catch {
		return true;
	}
}

/** { enabled, date, aiAvailable }: `date` is the household's local day. */
export const GET: RequestHandler = () => {
	const db = getDb();
	return json({
		enabled: read(),
		date: localDate(Date.now(), householdTimeZone(db)),
		aiAvailable: aiFeatureOn(db, 'drawing-ideas') && getGateway().isAvailable('text')
	});
};

/** Adult only. Body: { enabled: boolean }. Daily drawing prompts are on unless turned off. */
export const PUT: RequestHandler = async (event) => {
	requireAdult(event);
	const enabled = parsePromptsPatch(await readJson(event.request));
	if (typeof enabled === 'string') error(400, enabled);
	const value = JSON.stringify(enabled);
	getDb()
		.insert(schema.settings)
		.values({ key: KEY, value })
		.onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: Date.now() } })
		.run();
	return json({ enabled: read() });
};
