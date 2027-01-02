/**
 * Paint-bucket fill (hub-cn7.6): a scanline flood fill over an ImageData-like RGBA buffer.
 * Pure and fast on a 4K canvas: one byte per pixel marks walls, and whole row runs are found with
 * native typed-array searches, not pixel by pixel. The result is a compact list of row runs
 * that the sheet replays with `fillRect`, so a fill is a vector-ish item that undo and redraw
 * can treat like any stroke.
 */

import type { PatternId } from './drawing-pattern.js';

/** Default per-channel difference still counted as "the same color" (soaks up anti-aliased edges). */
export const FILL_TOLERANCE = 48;

/**
 * Openings the bucket bridges (hub-h3q), as a radius in CSS px: a hand-drawn circle with a gap up
 * to about twice this wide, or a crayon line with holes, still fills only its inside.
 */
export const FILL_GAP_CSS = 8;

/** A fill on the board. Coordinates are device pixels of a canvas `w` by `h`. */
export interface FillItem {
	fill: true;
	color: string;
	x: number;
	y: number;
	w: number;
	h: number;
	tolerance: number;
	/** Gap radius in device px the fill bridged (0 or absent: a plain flood). */
	gap?: number;
	/** Pattern painted in `color` through the runs (hub-t27j.2); absent: a solid fill. */
	pattern?: PatternId;
	/** Second color of a vertical gradient from `color` (hub-t27j.3); absent: no gradient. */
	grad?: string;
	/** Flat triples [y, x0, x1] (inclusive) of the filled runs. */
	spans: Uint32Array;
}
export const isFill = (item: object): item is FillItem => 'fill' in item;

/**
 * The runs of pixels connected (4-way) to (x, y) whose color is within `tolerance` of the seed's,
 * per channel including alpha. Does not modify the buffer. Empty when the seed is out of bounds.
 */
export function floodFill(
	data: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number,
	x: number,
	y: number,
	tolerance = FILL_TOLERANCE
): Uint32Array {
	x = Math.floor(x);
	y = Math.floor(y);
	if (x < 0 || y < 0 || x >= width || y >= height) return new Uint32Array(0);
	const seed = y * width + x;
	const walls = wallMask(data, width * height, seed, tolerance);
	return Uint32Array.from(floodRuns(walls, width, height, seed));
}

/** 1 where the pixel is not within `tolerance` of the seed's color (per channel, alpha included). */
function wallMask(
	data: Uint8ClampedArray | Uint8Array,
	n: number,
	s: number,
	tolerance: number
): Uint8Array {
	const r = data[s * 4],
		g = data[s * 4 + 1],
		b = data[s * 4 + 2],
		a = data[s * 4 + 3];
	const out = new Uint8Array(n);
	for (let p = 0, i = 0; p < n; p++, i += 4)
		out[p] = Number(
			Math.max(
				Math.abs(data[i] - r),
				Math.abs(data[i + 1] - g),
				Math.abs(data[i + 2] - b),
				Math.abs(data[i + 3] - a)
			) > tolerance
		);
	return out;
}

/**
 * 1 where a wall lies within `r` steps (4-way, a diamond) of the pixel: the walls, thickened. A
 * two-pass city-block distance transform, capped at r + 1. The diamond is exactly what
 * `growWithin` grows back, so the fill meets the real line again on diagonals too.
 */
function thickenWalls(walls: Uint8Array, w: number, h: number, r: number): Uint8Array {
	const cap = r + 1;
	const d = new Uint16Array(w * h).fill(cap);
	for (let y = 0, p = 0; y < h; y++) {
		// On the first (and below, the last) row the pixel stands in for its missing neighbor.
		const up = y > 0 ? w : 0;
		let v = cap;
		for (let x = 0; x < w; x++, p++) {
			v = (1 - walls[p]) * Math.min(cap, d[p - up] + 1, v + 1);
			d[p] = v;
		}
	}
	const out = new Uint8Array(w * h);
	for (let y = h - 1, p = w * h - 1; y >= 0; y--) {
		const down = y < h - 1 ? w : 0;
		let v = cap;
		for (let x = w - 1; x >= 0; x--, p--) {
			v = Math.min(d[p], d[p + down] + 1, v + 1);
			d[p] = v;
			out[p] = Number(v <= r);
		}
	}
	return out;
}

/**
 * Row runs, as flat [y, x0, x1] triples, of the pixels 4-way connected to `seed` where `walls` is
 * 0. Marks every pixel it fills as a wall, so no pixel is filled twice.
 */
function floodRuns(walls: Uint8Array, w: number, h: number, seed: number): number[] {
	const out: number[] = [];
	const stack: number[] = [seed];
	while (stack.length) {
		const p = stack.pop() as number;
		if (walls[p]) continue;
		const x = p % w;
		const y = (p - x) / w;
		const row = walls.subarray(p - x, p - x + w);
		const x0 = row.lastIndexOf(1, x) + 1;
		const wall = row.indexOf(1, x);
		const end = wall < 0 ? w : wall;
		row.fill(1, x0, end);
		out.push(y, x0, end - 1);
		// Seed one point per contiguous open stretch on the rows above and below.
		for (const ny of [y - 1, y + 1]) {
			if (ny < 0 || ny >= h) continue;
			const from = ny * w + x0;
			const near = walls.subarray(from, ny * w + end);
			let i = near.indexOf(0);
			while (i >= 0) {
				stack.push(from + i);
				const stop = near.indexOf(1, i);
				i = stop < 0 ? -1 : near.indexOf(0, stop);
			}
		}
	}
	return out;
}

/**
 * Grows `region` up to `steps` pixels (4-way) through open pixels only, so the color reaches the
 * real line again but never crosses it.
 */
function growWithin(region: Uint8Array, walls: Uint8Array, w: number, h: number, steps: number) {
	const n = w * h;
	let frontier: number[] = [];
	// First step: the open pixels that touch the region. Most pixels are in it or are walls.
	for (let p = 0; p < n; p++) {
		if (region[p] | walls[p]) continue;
		const x = p % w;
		if (
			(x > 0 && region[p - 1]) ||
			(x < w - 1 && region[p + 1]) ||
			(p >= w && region[p - w]) ||
			(p < n - w && region[p + w])
		)
			frontier.push(p);
	}
	for (const p of frontier) region[p] = 1;
	for (let step = 1; step < steps && frontier.length; step++) {
		const next: number[] = [];
		const add = (q: number) => {
			if (region[q] | walls[q]) return;
			region[q] = 1;
			next.push(q);
		};
		for (const p of frontier) {
			const x = p % w;
			if (x > 0) add(p - 1);
			if (x < w - 1) add(p + 1);
			if (p >= w) add(p - w);
			if (p < n - w) add(p + w);
		}
		frontier = next;
	}
}

/** Row runs [y, x0, x1] of a 0/1 mask. */
function maskSpans(mask: Uint8Array, w: number, h: number): Uint32Array {
	const out: number[] = [];
	for (let y = 0; y < h; y++) {
		const row = mask.subarray(y * w, (y + 1) * w);
		let x = row.indexOf(1);
		while (x >= 0) {
			const stop = row.indexOf(0, x);
			out.push(y, x, (stop < 0 ? w : stop) - 1);
			x = stop < 0 ? -1 : row.indexOf(1, stop);
		}
	}
	return Uint32Array.from(out);
}

/**
 * Like `floodFill`, but bridges openings in the walls up to about `2 * gap` px wide (hub-h3q): the
 * region is found with every wall thickened by `gap`, then grown back by `gap` through matching
 * pixels to meet the real line. Never paints more than `floodFill` would. Falls back to the plain
 * flood when the tap is in a passage narrower than the gap.
 */
export function gapFill(
	data: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number,
	x: number,
	y: number,
	tolerance = FILL_TOLERANCE,
	gap = 0
): Uint32Array {
	x = Math.floor(x);
	y = Math.floor(y);
	gap = Math.floor(gap);
	if (gap < 1 || x < 0 || y < 0 || x >= width || y >= height)
		return floodFill(data, width, height, x, y, tolerance);
	const seed = y * width + x;
	const walls = wallMask(data, width * height, seed, tolerance);
	const blocked = thickenWalls(walls, width, height, gap);
	if (blocked[seed]) return Uint32Array.from(floodRuns(walls, width, height, seed));
	const runs = floodRuns(blocked, width, height, seed);
	const region = new Uint8Array(width * height);
	for (let i = 0; i < runs.length; i += 3)
		region.fill(1, runs[i] * width + runs[i + 1], runs[i] * width + runs[i + 2] + 1);
	growWithin(region, walls, width, height, gap);
	return maskSpans(region, width, height);
}

/** Number of pixels a span list covers. */
export function spanArea(spans: Uint32Array): number {
	let n = 0;
	for (let i = 0; i < spans.length; i += 3) n += spans[i + 2] - spans[i + 1] + 1;
	return n;
}

/** A fill item for a tap at (x, y), bridging gaps up to `gap` px; null when the tap is off the canvas. */
export function makeFill(
	data: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number,
	x: number,
	y: number,
	color: string,
	tolerance = FILL_TOLERANCE,
	gap = 0,
	pattern?: PatternId,
	grad?: string
): FillItem | null {
	const spans = gapFill(data, width, height, x, y, tolerance, gap);
	if (!spans.length) return null;
	return {
		fill: true,
		color,
		x: Math.floor(x),
		y: Math.floor(y),
		w: width,
		h: height,
		tolerance,
		...(gap >= 1 ? { gap: Math.floor(gap) } : {}),
		...(pattern ? { pattern } : {}),
		...(grad ? { grad } : {}),
		spans
	};
}
