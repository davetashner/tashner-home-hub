/**
 * Pure 60 FPS avian flight kinematics for the Winter snowy owl.
 * No DOM or framework imports: computes continuous body bob/pitch, eye blinks,
 * and 32-slice travelling-wave wing meshes for smooth flap-and-soar flight.
 */

export const OWL_WIDTH = 560;
export const OWL_HEIGHT = 440;
export const OWL_BODY_W = 224;
export const OWL_BODY_H = 139;
export const OWL_BODY_CX = 286;
export const OWL_BODY_CY = 224;

/** Full flap-then-soar cadence in seconds (4 smooth beats, then a serene soaring glide). */
export const OWL_CYCLE_SEC = 6.2;
export const OWL_BEAT_SEC = 1.02;
export const OWL_GLIDE_START_SEC = 4.08;
/** Still-frame timestamp (used under reduced motion or paused layer): graceful outstretched glide. */
export const OWL_STILL_TIME_SEC = 4.9;

export const OWL_WING_SLICES = 32;

export type WingSide = 'near' | 'far';

export interface WingSlice {
	/** Normalized position along the wing span [0 = shoulder, 1 = primary tip]. */
	u0: number;
	u1: number;
	/** World-space canvas start point of this strip's leading spine. */
	x0: number;
	y0: number;
	/** World-space canvas end point of this strip's leading spine. */
	x1: number;
	y1: number;
	/** Strip length in canvas px along the curved wing spine. */
	len: number;
	/** Tangent angle (radians) along the wing spine in the wing's canonical +X frame. */
	angle: number;
	/** Foreshortened vertical chord height factor [0.46..1.0] for 3D wing roll. */
	chordScale: number;
	/** Smooth blend [0 = luminous ventral underside, 1 = speckled dorsal topside]. */
	topMix: number;
	/** Subtle depth shading [0.88..1.0] for far-wing / downstroke dimensionality. */
	shade: number;
}

export interface OwlPose {
	/** Vertical aerodynamic lift offset (px, negative = up). */
	bodyY: number;
	/** Body pitch angle in radians. */
	bodyTilt: number;
	/** Active flapping strength [0 = soaring glide, 1 = full power stroke]. */
	flapWeight: number;
	/** Eyelid closure [0 = open, 1 = closed]. */
	blink: number;
	farWing: WingSlice[];
	nearWing: WingSlice[];
}

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
	return t * t * (3 - 2 * t);
}

/**
 * Smoothly blends between active flapping (0..OWL_GLIDE_START_SEC) and a calm soaring glide
 * (OWL_GLIDE_START_SEC..OWL_CYCLE_SEC) so the owl flies like a real snowy owl.
 */
export function flapWeightAt(timeSec: number): number {
	const cyc = ((timeSec % OWL_CYCLE_SEC) + OWL_CYCLE_SEC) % OWL_CYCLE_SEC;
	const rampIn = smoothstep(0, 0.38, cyc);
	const rampOut = 1 - smoothstep(OWL_GLIDE_START_SEC - 0.45, OWL_GLIDE_START_SEC + 0.15, cyc);
	return rampIn * rampOut;
}

/** Asymmetric avian stroke in [-1, 1]: +1 is peak upstroke, -1 is deep power downstroke. */
export function avianStroke(phase: number): number {
	return clamp((Math.sin(phase) + 0.16 * Math.sin(2 * phase - 0.55)) / 1.12, -1, 1);
}

/** Derivative proxy of the wing stroke: positive = lifting up, negative = driving down. */
function strokeVelocity(phase: number): number {
	return clamp((Math.cos(phase) + 0.32 * Math.cos(2 * phase - 0.55)) / 1.25, -1, 1);
}

/** Occasional soft blink (~150ms every 5.7s). */
export function blinkAt(timeSec: number): number {
	const period = 5.7;
	const dur = 0.15;
	const local = ((timeSec % period) + period) % period;
	if (local > dur) return 0;
	return Math.sin((local / dur) * Math.PI);
}

/**
 * Computes a continuous travelling-wave 3D-foreshortened wing mesh for either side.
 * The shoulder leads and outer primaries lag gently behind, creating liquid S-curve wingbeats
 * with seamless dorsal/ventral feather turnover.
 */
export function computeWingSlices(
	timeSec: number,
	side: WingSide,
	bodyX: number,
	bodyY: number,
	bodyTilt: number,
	flapWeight: number,
	slices = OWL_WING_SLICES
): WingSlice[] {
	const isNear = side === 'near';
	const dir = isNear ? -1 : 1;
	const span = isNear ? 236 : 206;
	const localSx = isNear ? -28 : 18;
	const localSy = isNear ? -20 : -24;
	const cosT = Math.cos(bodyTilt);
	const sinT = Math.sin(bodyTilt);

	// Anchor shoulder in world canvas coordinates, rotating smoothly with the body pitch.
	let x = bodyX + localSx * cosT - localSy * sinT;
	let y = bodyY + localSx * sinT + localSy * cosT;

	const basePhase = (timeSec / OWL_BEAT_SEC) * TAU + (isNear ? 0 : 0.1);
	const wingRollStroke = avianStroke(basePhase - 0.35);
	const result: WingSlice[] = [];

	for (let i = 0; i < slices; i++) {
		const u0 = i / slices;
		const u1 = (i + 1) / slices;
		const u = (u0 + u1) * 0.5;
		const outer = smoothstep(0.28, 1.0, u);
		const rootLock = smoothstep(0, 0.16, u);

		// Travelling-wave phase delay from shoulder (u=0) to primary wingtips (u=1).
		const phase = basePhase - u * 0.82;
		const stroke = avianStroke(phase);
		const vel = strokeVelocity(phase);

		// During soaring glide, hold a graceful dihedral with a living breeze ripple at the tips.
		const glideElev = (isNear ? 0.24 : 0.34) + 0.055 * outer * Math.sin(timeSec * 2.1 - u * 1.4);

		// Aero-elastic primary feather flex: gentle whip on upstroke and power camber on downstroke.
		const aeroFlex = (-0.15 * Math.max(0, vel) + 0.12 * Math.max(0, -vel)) * outer * flapWeight;
		const flapElev = (isNear ? stroke * 0.92 - 0.06 : stroke * 0.86 + 0.14) * rootLock + aeroFlex;
		const elev = flapElev * flapWeight + glideElev * (1 - flapWeight) + bodyTilt * dir * 0.35;

		// Natural wrist tuck on upstroke reduces span slightly as the wing recovers upward.
		const wristTuck = 1 - 0.1 * Math.max(0, vel) * flapWeight * outer;
		const segSpan = (span / slices) * wristTuck;

		// 3D perspective foreshortening along X as the wing swings high or deep.
		const perspX = 0.8 + 0.2 * Math.abs(Math.cos(elev));
		const dx = dir * segSpan * Math.cos(elev) * perspX;
		const dy = -segSpan * Math.sin(elev);

		const x1 = x + dx;
		const y1 = y + dy;
		const len = Math.hypot(dx, dy);

		// Angle in the wing's canonical (+X from shoulder to tip) coordinate frame.
		const angle = isNear ? Math.atan2(dy, -dx) : Math.atan2(dy, dx);

		// 3D wing roll: unified dorsal/ventral turnover as the wing passes edge-on,
		// preventing any hard seam between speckled topside and luminous underside feathers.
		const blendStroke = wingRollStroke * 0.72 + stroke * 0.28;
		const rawSurface = isNear
			? blendStroke * flapWeight * 1.35 + (1 - flapWeight) * 0.75 + 0.12
			: blendStroke * flapWeight * 0.95 + (1 - flapWeight) * 0.78 + 0.38;
		const surface = clamp(rawSurface, -1, 1);
		const topMix = smoothstep(-0.32, 0.32, -surface);
		const chordScale =
			(isNear ? 0.46 : 0.5) + (isNear ? 0.54 : 0.5) * Math.pow(Math.abs(surface), 0.72);
		const shade = isNear ? 1 - 0.05 * topMix : 0.92;

		result.push({ u0, u1, x0: x, y0: y, x1, y1, len, angle, chordScale, topMix, shade });
		x = x1;
		y = y1;
	}

	return result;
}

/** Computes the complete 60 FPS owl rig pose for any continuous timestamp (in seconds). */
export function computeOwlPose(timeSec: number, slices = OWL_WING_SLICES): OwlPose {
	const flapWeight = flapWeightAt(timeSec);
	const phase = (timeSec / OWL_BEAT_SEC) * TAU;

	// Body lifts smoothly during the power downstroke and glides gently on the soar phase.
	const glideFloat = Math.sin(timeSec * 1.35) * 4.5;
	const beatLift = -13.5 * Math.cos(phase - 0.45);
	const bodyY = beatLift * flapWeight + glideFloat * (1 - flapWeight);

	const glideTilt = Math.cos(timeSec * 1.35) * 0.018;
	const beatTilt = 0.055 * Math.sin(phase - 0.35);
	const bodyTilt = beatTilt * flapWeight + glideTilt * (1 - flapWeight);

	const bx = OWL_BODY_CX;
	const by = OWL_BODY_CY + bodyY;

	return {
		bodyY,
		bodyTilt,
		flapWeight,
		blink: blinkAt(timeSec),
		farWing: computeWingSlices(timeSec, 'far', bx, by, bodyTilt, flapWeight, slices),
		nearWing: computeWingSlices(timeSec, 'near', bx, by, bodyTilt, flapWeight, slices)
	};
}
