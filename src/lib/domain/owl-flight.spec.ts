import { describe, expect, it } from 'vitest';
import {
	OWL_BEAT_SEC,
	OWL_CYCLE_SEC,
	OWL_GLIDE_START_SEC,
	OWL_STILL_TIME_SEC,
	OWL_WING_SLICES,
	avianStroke,
	blinkAt,
	computeOwlPose,
	flapWeightAt,
	smoothstep
} from './owl-flight.js';

describe('owl-flight 60 FPS kinematics', () => {
	it('smoothly transitions between active flapping and soaring glide', () => {
		expect(smoothstep(0, 1, -1)).toBe(0);
		expect(smoothstep(0, 1, 2)).toBe(1);
		expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 5);

		// Mid-flapping phase is at full strength; mid-glide phase rests at zero.
		expect(flapWeightAt(1.5)).toBe(1);
		expect(flapWeightAt(OWL_GLIDE_START_SEC + 0.8)).toBe(0);
		// Periodic wrap matches cleanly.
		expect(flapWeightAt(1.5 + OWL_CYCLE_SEC)).toBeCloseTo(flapWeightAt(1.5), 5);
		expect(flapWeightAt(-0.5)).toBeGreaterThanOrEqual(0);
	});

	it('produces a bounded, asymmetric wingbeat stroke and blinks briefly', () => {
		let min = Infinity;
		let max = -Infinity;
		for (let i = 0; i < 60; i++) {
			const v = avianStroke((i / 60) * Math.PI * 2);
			min = Math.min(min, v);
			max = Math.max(max, v);
		}
		expect(min).toBeLessThan(-0.7);
		expect(max).toBeGreaterThan(0.7);
		expect(min).toBeGreaterThanOrEqual(-1);
		expect(max).toBeLessThanOrEqual(1);

		expect(blinkAt(0.075)).toBeGreaterThan(0.9);
		expect(blinkAt(2.0)).toBe(0);
	});

	it('builds continuous connected wing slices with smooth dorsal/ventral roll on the near wing', () => {
		let minTopMix = Infinity;
		let maxTopMix = -Infinity;
		let minTipY = Infinity;
		let maxTipY = -Infinity;

		for (let f = 0; f < 60; f++) {
			const t = 1.0 + (f / 60) * OWL_BEAT_SEC;
			const pose = computeOwlPose(t);
			expect(pose.nearWing).toHaveLength(OWL_WING_SLICES);
			expect(pose.farWing).toHaveLength(OWL_WING_SLICES);

			// Consecutive slices connect end-to-end without gaps.
			for (let i = 1; i < pose.nearWing.length; i++) {
				expect(pose.nearWing[i]!.x0).toBeCloseTo(pose.nearWing[i - 1]!.x1, 4);
				expect(pose.nearWing[i]!.y0).toBeCloseTo(pose.nearWing[i - 1]!.y1, 4);
			}
			const tip = pose.nearWing[pose.nearWing.length - 1]!;
			minTipY = Math.min(minTipY, tip.y1);
			maxTipY = Math.max(maxTipY, tip.y1);
			for (const s of pose.nearWing) {
				minTopMix = Math.min(minTopMix, s.topMix);
				maxTopMix = Math.max(maxTopMix, s.topMix);
			}
		}

		// Substantial vertical wingbeat amplitude (> 180px total tip travel) and full dorsal/ventral turnover.
		expect(maxTipY - minTipY).toBeGreaterThan(180);
		expect(minTopMix).toBeLessThan(0.05);
		expect(maxTopMix).toBeGreaterThan(0.95);
	});

	it('renders a calm outstretched glide pose at the still-frame timestamp', () => {
		const still = computeOwlPose(OWL_STILL_TIME_SEC);
		expect(still.flapWeight).toBe(0);
		expect(still.nearWing.every((s) => s.topMix === 0)).toBe(true);
	});
});
