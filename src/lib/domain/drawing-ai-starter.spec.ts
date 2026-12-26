import { describe, expect, it } from 'vitest';
import {
	aiStarterToStrokes,
	parseAiPrompts,
	parseAiStarter,
	promptSeasonHint,
	type AiPt,
	type AiStarterSketch
} from './drawing-ai-starter.js';
import { PAGE_SIZE, pageFit } from './drawing-pages.js';
import { FIXED_WIDTH } from './drawing.js';

const pts = (...ns: number[]): AiPt[] =>
	Array.from({ length: ns.length / 2 }, (_, i) => [ns[i * 2], ns[i * 2 + 1]]);

describe('parseAiPrompts', () => {
	it('keeps clean prompts, deduplicates, and rejects malformed payloads', () => {
		const res = parseAiPrompts(
			{
				prompts: [
					'  Draw a fox sailing a leaf boat! ',
					'draw a fox sailing a leaf boat',
					'Draw a robot baking cookies.',
					'short',
					123,
					'Draw a cat in a cozy fort'
				]
			},
			['Draw a cat in a cozy fort']
		);
		expect(res).toEqual(['Draw a fox sailing a leaf boat', 'Draw a robot baking cookies']);
		expect(parseAiPrompts(null)).toBeNull();
		expect(parseAiPrompts({ prompts: ['too short'] })).toBeNull();
		expect(parseAiPrompts({ prompts: 'bad' })).toBeNull();
	});
});

describe('promptSeasonHint', () => {
	it('maps calendar months to seasons and falls back', () => {
		expect(promptSeasonHint('2026-12-26')).toBe('winter');
		expect(promptSeasonHint('2026-04-12')).toBe('spring');
		expect(promptSeasonHint('2026-07-04')).toBe('summer');
		expect(promptSeasonHint('2026-10-15')).toBe('autumn');
		expect(promptSeasonHint('bad')).toBe('everyday');
	});
});

describe('parseAiStarter and aiStarterToStrokes', () => {
	it('validates all primitives, clamps coordinates, skips junk, and converts to fitted strokes', () => {
		const sketch = parseAiStarter({
			shapes: [
				{ kind: 'line', points: pts(-50, 10, 1200, 800) },
				{ kind: 'curve', points: pts(80, 520, 340, 460, 660, 500, 920, 470) },
				{ kind: 'poly', points: pts(100, 100, 200, 100, 150, 200) },
				{ kind: 'rect', x: 100, y: 200, w: 300, h: 160, r: 20 },
				{ kind: 'rect', x: 500, y: 300, w: 120, h: 90 },
				{ kind: 'circle', cx: 300, cy: 200, r: 60 },
				{ kind: 'oval', cx: 600, cy: 200, rx: 80, ry: 40 },
				{ kind: 'arc', cx: 500, cy: 500, rx: 140, ry: 90, startDeg: 180, endDeg: 360 },
				{ kind: 'stamp', name: 'tree', x: 80, y: 340, w: 160, h: 200 },
				{ kind: 'stamp', name: 'nope', x: 10, y: 10, w: 100, h: 100 },
				{ kind: 'circle', cx: 10, cy: 10, r: 2 },
				{ kind: 'arc', cx: 500, cy: 500, rx: 50, ry: 50, startDeg: 10, endDeg: 12 },
				{ kind: 'poly', points: pts(10, 10, 20, 20) },
				{ kind: 'unknown' },
				null
			]
		}) as AiStarterSketch;
		expect(sketch.shapes).toHaveLength(9);
		expect(sketch.shapes[0]).toEqual({ kind: 'line', points: pts(20, 20, 980, 680) });
		expect(parseAiStarter(null)).toBeNull();
		expect(parseAiStarter({ shapes: [] })).toBeNull();
		expect(parseAiStarter({ shapes: [{ kind: 'circle', cx: 500, cy: 350, r: 50 }] })).toBeNull();
		expect(parseAiStarter({ shapes: [{ kind: 'oval', cx: 5, cy: 5, rx: 50, ry: 50 }] })).toBeNull();

		const canvas = { w: 1600, h: 900 };
		const fit = pageFit(canvas);
		const strokes = aiStarterToStrokes(sketch, canvas);
		expect(strokes.length).toBeGreaterThanOrEqual(9);
		for (const s of strokes) {
			expect(s).toMatchObject({ tool: 'pen', color: 'draw-black' });
			expect(s.points.length).toBeGreaterThan(1);
			for (const p of s.points) {
				expect(p.w).toBe(FIXED_WIDTH);
				expect(p.x).toBeGreaterThanOrEqual(fit.ox - 1);
				expect(p.x).toBeLessThanOrEqual(fit.ox + PAGE_SIZE.w * fit.s + 1);
			}
		}
	});
});
