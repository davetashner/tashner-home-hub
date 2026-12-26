import { describe, expect, it } from 'vitest';
import {
	coverUvTransform,
	sunbeamFactorFromWeather,
	windFactorFromWeather
} from './spring-meadow.js';

describe('spring-meadow domain helpers', () => {
	it('maps local weather wind speed (mph and km/h) into a smooth breeze scale', () => {
		expect(windFactorFromWeather(null)).toBe(1.0);
		expect(windFactorFromWeather({ enabled: false })).toBe(1.0);
		expect(windFactorFromWeather({ enabled: true, snapshot: { current: { wind: 0 } } })).toBe(0.72);
		expect(
			windFactorFromWeather({
				enabled: true,
				location: { unit: 'F' },
				snapshot: { unit: 'F', current: { wind: 12 } }
			})
		).toBeCloseTo(1.3, 4);
		// 20 km/h (~12.4 mph) converts cleanly from metric
		const metric = windFactorFromWeather({
			enabled: true,
			location: { unit: 'C' },
			snapshot: { unit: 'C', current: { wind: 20 } }
		});
		expect(metric).toBeGreaterThan(1.3);
		expect(metric).toBeLessThan(1.4);
		// Strong gusts cap safely so stems never distort
		expect(
			windFactorFromWeather({
				enabled: true,
				snapshot: { unit: 'F', current: { wind: 60 } }
			})
		).toBe(2.15);
	});

	it('modulates sunbeam intensity gently from WMO weather codes', () => {
		expect(sunbeamFactorFromWeather(null)).toBe(0.95);
		expect(sunbeamFactorFromWeather({ enabled: true, snapshot: { current: { code: 0 } } })).toBe(
			1.08
		);
		expect(sunbeamFactorFromWeather({ enabled: true, snapshot: { current: { code: 2 } } })).toBe(
			0.78
		);
		expect(sunbeamFactorFromWeather({ enabled: true, snapshot: { current: { code: 3 } } })).toBe(
			0.5
		);
		expect(sunbeamFactorFromWeather({ enabled: true, snapshot: { current: { code: 63 } } })).toBe(
			0.42
		);
	});

	it('computes centered cover UV transforms with overscan for landscape and portrait', () => {
		const land = coverUvTransform(2560, 1440, 1600, 900, 1.04);
		expect(land.scaleX).toBeCloseTo(1 / 1.04, 3);
		expect(land.scaleY).toBeCloseTo(1 / 1.04, 3);
		expect(land.offsetX).toBeGreaterThan(0);

		const port = coverUvTransform(1440, 2560, 1600, 900, 1.04);
		expect(port.scaleX).toBeLessThan(port.scaleY);
		expect(port.offsetX + port.scaleX * 0.5).toBeCloseTo(0.5, 5);
		expect(port.offsetY + port.scaleY * 0.5).toBeCloseTo(0.5, 5);

		const ultraWide = coverUvTransform(3440, 1080, 1600, 900, 1.04);
		expect(ultraWide.scaleY).toBeLessThan(ultraWide.scaleX);
	});
});
