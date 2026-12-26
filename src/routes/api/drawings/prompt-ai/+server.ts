import { error, json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.js';
import { readJson } from '#lib/server/api.js';
import { getGateway } from '#lib/server/ai/gateway.js';
import { aiFeatureOn } from '#lib/server/ai/settings.js';
import {
	parseAiPrompts,
	parseAiStarter,
	promptSeasonHint,
	type AiStarterSketch
} from '#lib/domain/drawing-ai-starter.js';
import type { RequestHandler } from './$types';

const SHUFFLE_SYSTEM = [
	'You invent whimsical, calm, kid-friendly drawing prompts for a family touchscreen board.',
	'Each prompt starts with "Draw " and is 5 to 12 words long, concrete, imaginative, and joyful.',
	'No scary, violent, or brand-trademarked content. Reply with JSON only: {"prompts": ["..."]}.'
].join(' ');

const START_SYSTEM = [
	'You design clean, minimal half-done starter line-art sketches on a 1000x700 canvas for kids.',
	'Draw ONLY the setting, stage, or frame (6 to 14 simple primitives) and leave generous empty space in the middle for the child to draw the main character or hero!',
	'Use ONLY JSON: {"shapes":[...]} where each shape is one of:',
	'{"kind":"curve","points":[[x,y],...]}, {"kind":"line","points":[[x,y],...]}, {"kind":"poly","points":[[x,y],...]},',
	'{"kind":"rect","x":n,"y":n,"w":n,"h":n,"r"?:n}, {"kind":"circle","cx":n,"cy":n,"r":n},',
	'{"kind":"oval","cx":n,"cy":n,"rx":n,"ry":n}, {"kind":"arc","cx":n,"cy":n,"rx":n,"ry":n,"startDeg":n,"endDeg":n},',
	'{"kind":"stamp","name":"cloud"|"sun"|"moon"|"star"|"tree"|"house"|"flower"|"rainbow"|"rocket"|"car","x":n,"y":n,"w":n,"h":n}.',
	'Keep all coordinates cleanly within x: 60..940, y: 60..640. No text, no overlapping clutter.'
].join(' ');

const FAKE_PROMPTS = {
	prompts: [
		'Draw a sleepy bear floating on a giant pancake',
		'Draw a friendly robot planting rainbow flowers',
		'Draw a tiny fox sailing in a teacup boat',
		'Draw a cheerful cloud watering a candy garden'
	]
};

const FAKE_STARTER: AiStarterSketch = {
	shapes: [
		{
			kind: 'curve',
			points: [
				[60, 560],
				[320, 510],
				[660, 540],
				[940, 500]
			]
		},
		{ kind: 'stamp', name: 'sun', x: 760, y: 70, w: 120, h: 120 },
		{ kind: 'stamp', name: 'cloud', x: 110, y: 90, w: 160, h: 100 },
		{ kind: 'stamp', name: 'tree', x: 100, y: 360, w: 150, h: 200 }
	]
};

/**
 * Local-AI helper for the drawing board: invents fresh Shuffle prompts and bespoke Start-it
 * starter sketches via the Mac Studio text model. Always degrades gracefully to { available: false }
 * when AI is off, the Studio is unreachable, or the reply is malformed.
 */
export const POST: RequestHandler = async ({ request }) => {
	const raw = (await readJson(request)) as Record<string, unknown> | null;
	if (!raw || typeof raw !== 'object') error(400, 'body must be a JSON object');
	const action = raw.action;
	if (action !== 'shuffle' && action !== 'start') error(400, 'action must be shuffle or start');

	const gateway = getGateway();
	if (!aiFeatureOn(getDb(), 'drawing-ideas') || !gateway.isAvailable('text')) {
		return json({ available: false });
	}

	if (action === 'shuffle') {
		const recent = Array.isArray(raw.recent)
			? raw.recent.filter((x): x is string => typeof x === 'string').slice(-20)
			: [];
		const date = typeof raw.date === 'string' ? raw.date : '';
		const season = promptSeasonHint(date);
		const avoidLine = recent.length
			? ` Avoid anything similar to: ${recent.slice(-8).join('; ')}.`
			: '';
		try {
			const prompts = await gateway.chat({
				system: SHUFFLE_SYSTEM,
				user: `Give 4 fresh, playful drawing prompts (at most one gently inspired by ${season}).${avoidLine}`,
				parse: (v) => parseAiPrompts(v, recent),
				fake: FAKE_PROMPTS,
				maxTokens: 320,
				timeoutMs: 25_000
			});
			return json({ available: true, prompts });
		} catch {
			return json({ available: false });
		}
	}

	const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim().slice(0, 160) : '';
	if (!prompt) error(400, 'prompt is required');
	try {
		const sketch = await gateway.chat({
			system: START_SYSTEM,
			user: `Create a clean half-done starter scene for: "${prompt}". Leave open space for the child to draw the main subject!`,
			parse: parseAiStarter,
			fake: FAKE_STARTER,
			maxTokens: 700,
			timeoutMs: 30_000
		});
		return json({ available: true, sketch });
	} catch {
		return json({ available: false });
	}
};
