/**
 * Pure schema, validation, and geometry conversion for AI-assisted drawing prompts and starter
 * sketches. Coordinates live in 1000 x 700 page space and convert to ordinary black pen strokes.
 */
import { ALL_SHAPES, FIXED_WIDTH, shapeParts, type ShapeKind, type Stroke } from './drawing.js';
import { PAGE_SIZE, pageFit } from './drawing-pages.js';
import { flattenPath } from './drawing-starters.js';

export type AiPt = [number, number];
export type AiStarterPrimitive =
	| { kind: 'line' | 'curve' | 'poly'; points: AiPt[] }
	| { kind: 'rect'; x: number; y: number; w: number; h: number; r?: number }
	| { kind: 'circle'; cx: number; cy: number; r: number }
	| { kind: 'oval'; cx: number; cy: number; rx: number; ry: number }
	| {
			kind: 'arc';
			cx: number;
			cy: number;
			rx: number;
			ry: number;
			startDeg: number;
			endDeg: number;
	  }
	| { kind: 'stamp'; name: ShapeKind; x: number; y: number; w: number; h: number };

export interface AiStarterSketch {
	shapes: AiStarterPrimitive[];
}

const PAD = 20;
const MAX_X = PAGE_SIZE.w - PAD;
const MAX_Y = PAGE_SIZE.h - PAD;
const VALID_STAMPS = new Set<string>(ALL_SHAPES);

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const nums = (...vs: unknown[]): number[] | null => {
	const out = vs.map(num);
	return out.every((n) => n !== null) ? (out as number[]) : null;
};
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const clampX = (x: number) => clamp(x, PAD, MAX_X);
const clampY = (y: number) => clamp(y, PAD, MAX_Y);

function parsePoints(raw: unknown, min: number): AiPt[] | null {
	if (!Array.isArray(raw) || raw.length < min) return null;
	const out: AiPt[] = [];
	for (const item of raw.slice(0, 24)) {
		const xy = Array.isArray(item) ? nums(item[0], item[1]) : null;
		if (!xy) return null;
		out.push([clampX(xy[0]), clampY(xy[1])]);
	}
	return out.length >= min ? out : null;
}

function parsePrimitive(raw: unknown): AiStarterPrimitive | null {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const o = raw as Record<string, unknown>;
	if (o.kind === 'line' || o.kind === 'curve' || o.kind === 'poly') {
		const points = parsePoints(o.points, o.kind === 'poly' ? 3 : 2);
		return points ? { kind: o.kind, points } : null;
	}
	if (o.kind === 'rect') {
		const v = nums(o.x, o.y, o.w, o.h);
		if (!v || v[2] < 8 || v[3] < 8) return null;
		const [x, y] = [clampX(v[0]), clampY(v[1])];
		const [w, h] = [clamp(v[2], 8, MAX_X - x), clamp(v[3], 8, MAX_Y - y)];
		const rRaw = num(o.r);
		const r = rRaw !== null && rRaw > 0 ? Math.min(rRaw, w / 2, h / 2) : undefined;
		return r ? { kind: 'rect', x, y, w, h, r } : { kind: 'rect', x, y, w, h };
	}
	if (o.kind === 'circle') {
		const v = nums(o.cx, o.cy, o.r);
		if (!v || v[2] < 5) return null;
		const [cx, cy] = [clampX(v[0]), clampY(v[1])];
		const maxR = Math.min(cx - PAD, MAX_X - cx, cy - PAD, MAX_Y - cy);
		return maxR >= 5 ? { kind: 'circle', cx, cy, r: Math.min(v[2], maxR) } : null;
	}
	if (o.kind === 'oval') {
		const v = nums(o.cx, o.cy, o.rx, o.ry);
		if (!v || v[2] < 5 || v[3] < 5) return null;
		const [cx, cy] = [clampX(v[0]), clampY(v[1])];
		const [maxRx, maxRy] = [Math.min(cx - PAD, MAX_X - cx), Math.min(cy - PAD, MAX_Y - cy)];
		return maxRx >= 5 && maxRy >= 5
			? { kind: 'oval', cx, cy, rx: Math.min(v[2], maxRx), ry: Math.min(v[3], maxRy) }
			: null;
	}
	if (o.kind === 'arc') {
		const v = nums(o.cx, o.cy, o.rx, o.ry, o.startDeg, o.endDeg);
		if (!v || v[2] < 6 || v[3] < 6 || Math.abs(v[5] - v[4]) < 10) return null;
		return {
			kind: 'arc',
			cx: clampX(v[0]),
			cy: clampY(v[1]),
			rx: clamp(v[2], 6, PAGE_SIZE.w / 2),
			ry: clamp(v[3], 6, PAGE_SIZE.h / 2),
			startDeg: v[4],
			endDeg: v[5]
		};
	}
	if (o.kind === 'stamp') {
		const v = nums(o.x, o.y, o.w, o.h);
		if (typeof o.name !== 'string' || !VALID_STAMPS.has(o.name) || !v || v[2] < 20 || v[3] < 20)
			return null;
		const [x, y] = [clampX(v[0]), clampY(v[1])];
		return {
			kind: 'stamp',
			name: o.name as ShapeKind,
			x,
			y,
			w: clamp(v[2], 20, MAX_X - x),
			h: clamp(v[3], 20, MAX_Y - y)
		};
	}
	return null;
}

/** Validates an LLM starter sketch response; returns null if too sparse or malformed. */
export function parseAiStarter(raw: unknown): AiStarterSketch | null {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const list = (raw as { shapes?: unknown }).shapes;
	if (!Array.isArray(list)) return null;
	const shapes = list
		.map(parsePrimitive)
		.filter((p): p is AiStarterPrimitive => p !== null)
		.slice(0, 28);
	return shapes.length >= 2 ? { shapes } : null;
}

/** Validates an LLM shuffle response ({ prompts: [...] }), filtering duplicates and bad strings. */
export function parseAiPrompts(raw: unknown, avoid: readonly string[] = []): string[] | null {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const list = (raw as { prompts?: unknown }).prompts;
	if (!Array.isArray(list)) return null;
	const seen = new Set(avoid.map((s) => s.trim().toLowerCase()));
	const out: string[] = [];
	for (const item of list) {
		if (typeof item !== 'string') continue;
		const clean = item
			.replace(/\s+/g, ' ')
			.trim()
			.replace(/[.!?]+$/, '');
		if (clean.length < 10 || clean.length > 110 || seen.has(clean.toLowerCase())) continue;
		seen.add(clean.toLowerCase());
		out.push(clean);
		if (out.length >= 6) break;
	}
	return out.length > 0 ? out : null;
}

/** Gentle seasonal cue from a YYYY-MM-DD household date so shuffled prompts feel timely. */
export function promptSeasonHint(date: string): string {
	const m = Number(date.slice(5, 7));
	if (m === 12 || m === 1 || m === 2) return 'winter';
	if (m >= 3 && m <= 5) return 'spring';
	if (m >= 6 && m <= 8) return 'summer';
	if (m >= 9 && m <= 11) return 'autumn';
	return 'everyday';
}

function catmullRom(pts: AiPt[], steps = 8): AiPt[] {
	if (pts.length <= 2) return pts;
	const out: AiPt[] = [pts[0]];
	for (let i = 0; i < pts.length - 1; i++) {
		const [p0, p1, p2, p3] = [
			pts[Math.max(0, i - 1)],
			pts[i],
			pts[i + 1],
			pts[Math.min(pts.length - 1, i + 2)]
		];
		for (let s = 1; s <= steps; s++) {
			const t = s / steps;
			const [t2, t3] = [t * t, t * t * t];
			const interp = (a: number, b: number, c: number, d: number) =>
				0.5 *
				(2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
			out.push([
				clampX(interp(p0[0], p1[0], p2[0], p3[0])),
				clampY(interp(p0[1], p1[1], p2[1], p3[1]))
			]);
		}
	}
	return out;
}

function primitiveRuns(p: AiStarterPrimitive): AiPt[][] {
	switch (p.kind) {
		case 'line':
			return [p.points];
		case 'curve':
			return [catmullRom(p.points)];
		case 'poly':
			return [[...p.points, p.points[0]]];
		case 'rect':
			return shapeParts({
				shape: p.r ? 'rounded' : 'square',
				x0: p.x,
				y0: p.y,
				x1: p.x + p.w,
				y1: p.y + p.h
			}).flatMap((part) => flattenPath(part.cmds));
		case 'circle':
			return flattenPath([['E', p.cx, p.cy, p.r, p.r]]);
		case 'oval':
			return flattenPath([['E', p.cx, p.cy, p.rx, p.ry]]);
		case 'arc': {
			const steps = Math.max(10, Math.round(Math.abs(p.endDeg - p.startDeg) / 8));
			return [
				Array.from({ length: steps + 1 }, (_, i): AiPt => {
					const a = ((p.startDeg + ((p.endDeg - p.startDeg) * i) / steps) * Math.PI) / 180;
					return [clampX(p.cx + Math.cos(a) * p.rx), clampY(p.cy + Math.sin(a) * p.ry)];
				})
			];
		}
		case 'stamp':
			return shapeParts({ shape: p.name, x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h }).flatMap(
				(part) => flattenPath(part.cmds)
			);
	}
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Converts a validated AI starter sketch into black pen strokes fitted to the canvas. */
export function aiStarterToStrokes(
	sketch: AiStarterSketch,
	canvas: { w: number; h: number }
): Stroke[] {
	const fit = pageFit(canvas);
	return sketch.shapes.flatMap(primitiveRuns).map((run) => ({
		tool: 'pen',
		color: 'draw-black',
		points: run.map(([x, y]) => ({
			x: r1(fit.ox + x * fit.s),
			y: r1(fit.oy + y * fit.s),
			w: FIXED_WIDTH
		}))
	}));
}
