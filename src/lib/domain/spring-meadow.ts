/**
 * Pure domain helpers for the animated Spring Meadow background (March 21 – May 31).
 * Maps live local weather (wind speed & sky condition) to shader parameters and computes
 * aspect-preserving cover UV transforms with wind-sway overscan. No DOM or framework imports.
 */
import type { WeatherUnit } from './weather.js';

export const MEADOW_IMG_SRC = '/seasons/spring/meadow.webp';
export const MEADOW_IMG_WIDTH = 1600;
export const MEADOW_IMG_HEIGHT = 900;
export const MEADOW_FPS = 60;
export const MEADOW_STILL_TIME = 14.0;
export const MEADOW_WEATHER_POLL_MS = 10 * 60 * 1000;

export interface WeatherWindInput {
	enabled?: boolean;
	location?: { unit?: WeatherUnit } | null;
	snapshot?: {
		unit?: WeatherUnit;
		current?: { wind?: number; code?: number; isDay?: boolean } | null;
	} | null;
}

export interface CoverUv {
	scaleX: number;
	scaleY: number;
	offsetX: number;
	offsetY: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Converts reported wind speed (mph or km/h) into mph for uniform breeze scaling. */
function windMph(payload: WeatherWindInput | null | undefined): number | null {
	if (!payload || payload.enabled === false) return null;
	const raw = payload.snapshot?.current?.wind;
	if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return null;
	const unit = payload.snapshot?.unit ?? payload.location?.unit ?? 'F';
	return unit === 'C' ? raw * 0.621371 : raw;
}

/**
 * Maps live wind speed to a smooth shader breeze multiplier in [0.72, 2.15].
 * Defaults to 1.0 (calm, gentle spring breeze) when weather is disabled or unavailable.
 */
export function windFactorFromWeather(payload: WeatherWindInput | null | undefined): number {
	const mph = windMph(payload);
	if (mph === null) return 1.0;
	if (mph <= 2) return 0.72;
	if (mph <= 12) return 0.72 + ((mph - 2) / 10) * 0.58; // 0.72 -> 1.30
	return clamp(1.3 + ((mph - 12) / 18) * 0.85, 1.3, 2.15);
}

/**
 * Maps WMO sky code to a soft sunbeam intensity multiplier in [0.42, 1.08].
 * Sunny skies glow warmly; overcast/rainy days diffuse the rays gently.
 */
export function sunbeamFactorFromWeather(payload: WeatherWindInput | null | undefined): number {
	if (!payload || payload.enabled === false) return 0.95;
	const code = payload.snapshot?.current?.code;
	if (typeof code !== 'number' || !Number.isFinite(code)) return 0.95;
	if (code <= 1) return 1.08;
	if (code === 2) return 0.78;
	if (code === 3 || code === 45 || code === 48) return 0.5;
	return 0.42;
}

/**
 * Computes aspect-preserving `object-fit: cover` UV scale & offset from screen [0..1] to image [0..1],
 * zoomed slightly by `overscan` so wind-displaced edge stems never clamp or streak.
 */
export function coverUvTransform(
	viewW: number,
	viewH: number,
	imgW = MEADOW_IMG_WIDTH,
	imgH = MEADOW_IMG_HEIGHT,
	overscan = 1.04
): CoverUv {
	const vw = Math.max(1, viewW);
	const vh = Math.max(1, viewH);
	const viewAspect = vw / vh;
	const imgAspect = imgW / imgH;

	let scaleX = 1;
	let scaleY = 1;
	if (viewAspect > imgAspect) {
		scaleY = imgAspect / viewAspect;
	} else {
		scaleX = viewAspect / imgAspect;
	}

	const zoom = Math.max(1, overscan);
	scaleX /= zoom;
	scaleY /= zoom;

	return {
		scaleX,
		scaleY,
		offsetX: (1 - scaleX) * 0.5,
		offsetY: (1 - scaleY) * 0.5
	};
}
