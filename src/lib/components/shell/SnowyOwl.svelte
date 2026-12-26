<script lang="ts">
	import { onMount } from 'svelte';
	import {
		OWL_BODY_CX,
		OWL_BODY_CY,
		OWL_BODY_H,
		OWL_BODY_W,
		OWL_HEIGHT,
		OWL_STILL_TIME_SEC,
		OWL_WIDTH,
		computeOwlPose,
		type WingSlice
	} from '#lib/domain/owl-flight.js';

	/**
	 * 60 FPS painted snowy owl canvas (hub-6pv.6.11):
	 * renders a 32-slice travelling-wave wing rig using the watercolor body + dorsal/ventral wing
	 * textures, alternating smooth wingbeats with serene soaring glides. Pauses on `still` or
	 * `prefers-reduced-motion: reduce`.
	 */
	let { still, noGpu = false }: { still: boolean; noGpu?: boolean } = $props();

	const BODY_SRC = '/seasons/winter/owl-body.webp';
	const WING_TOP_SRC = '/seasons/winter/owl-wing-top.webp';
	const WING_UNDER_SRC = '/seasons/winter/owl-wing-under.webp';

	let canvas: HTMLCanvasElement;
	let loaded = $state(false);
	let onScreen = $state(true);
	let bodyImg: HTMLImageElement | null = null;
	let topImg: HTMLImageElement | null = null;
	let underImg: HTMLImageElement | null = null;
	let lidColor = '';

	function loadImage(src: string): Promise<HTMLImageElement> {
		return new Promise((resolve, reject) => {
			const img = new Image();
			img.decoding = 'async';
			img.onload = () => resolve(img);
			img.onerror = reject;
			img.src = src;
		});
	}

	function drawWing(
		ctx: CanvasRenderingContext2D,
		slices: readonly WingSlice[],
		mirror: boolean,
		wingTop: HTMLImageElement,
		wingUnder: HTMLImageElement,
		chordPx: number
	) {
		const w = wingUnder.naturalWidth;
		const h = wingUnder.naturalHeight;
		if (!w || !h) return;

		for (let i = 0; i < slices.length; i++) {
			const s = slices[i]!;
			const sx = s.u0 * w;
			const sw = Math.max(1, (s.u1 - s.u0) * w);
			const drawH = chordPx * s.chordScale;
			// Slight horizontal overlap prevents sub-pixel hairline seams between curved strips.
			const overlap = 1.25;

			ctx.save();
			ctx.translate(s.x0, s.y0);
			if (mirror) ctx.scale(-1, 1);
			ctx.rotate(s.angle);
			// Leading edge of the wing aligns near y = -0.18 * drawH so the wing pivots around its bone.
			if (s.topMix <= 0.02) {
				ctx.globalAlpha = s.shade;
				ctx.drawImage(wingUnder, sx, 0, sw, h, -0.4, -drawH * 0.18, s.len + overlap, drawH);
			} else if (s.topMix >= 0.98) {
				ctx.globalAlpha = s.shade;
				ctx.drawImage(wingTop, sx, 0, sw, h, -0.4, -drawH * 0.18, s.len + overlap, drawH);
			} else {
				ctx.globalAlpha = s.shade * (1 - s.topMix);
				ctx.drawImage(wingUnder, sx, 0, sw, h, -0.4, -drawH * 0.18, s.len + overlap, drawH);
				ctx.globalAlpha = s.shade * s.topMix;
				ctx.drawImage(wingTop, sx, 0, sw, h, -0.4, -drawH * 0.18, s.len + overlap, drawH);
			}
			ctx.restore();
		}
	}

	function drawOwl(timeSec: number) {
		if (!canvas || !bodyImg || !topImg || !underImg) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const rect = canvas.getBoundingClientRect();
		const scale =
			rect.width > 0 ? Math.min(dpr, Math.max(0.5, (rect.width * dpr) / OWL_WIDTH)) : dpr;
		const targetW = Math.max(1, Math.round(OWL_WIDTH * scale));
		const targetH = Math.max(1, Math.round(OWL_HEIGHT * scale));
		if (canvas.width !== targetW || canvas.height !== targetH) {
			canvas.width = targetW;
			canvas.height = targetH;
		}

		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		ctx.clearRect(0, 0, OWL_WIDTH, OWL_HEIGHT);

		const pose = computeOwlPose(timeSec);

		// 1. Far wing (sweeps right/forward behind the body).
		drawWing(ctx, pose.farWing, false, topImg, underImg, 96);

		// 2. Watercolor owl torso, head, tucked talons, and tail.
		ctx.save();
		ctx.translate(OWL_BODY_CX, OWL_BODY_CY + pose.bodyY);
		ctx.rotate(pose.bodyTilt);
		ctx.drawImage(bodyImg, -OWL_BODY_W / 2, -OWL_BODY_H / 2, OWL_BODY_W, OWL_BODY_H);

		// Subtle soft feathered eyelid blink over the golden eyes.
		if (pose.blink > 0.04 && lidColor) {
			ctx.fillStyle = lidColor;
			ctx.globalAlpha = 0.94;
			const h = 11 * pose.blink;
			ctx.beginPath();
			ctx.ellipse(OWL_BODY_W * 0.285, -OWL_BODY_H * 0.235, 9, h, -0.08, 0, Math.PI * 2);
			ctx.ellipse(OWL_BODY_W * 0.41, -OWL_BODY_H * 0.25, 6.5, h * 0.9, 0.05, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();

		// 3. Near wing (sweeps left/back in front of the shoulder with 3D dorsal/ventral roll).
		drawWing(ctx, pose.nearWing, true, topImg, underImg, 108);
	}

	onMount(() => {
		let cancelled = false;
		lidColor = getComputedStyle(document.documentElement)
			.getPropertyValue('--color-draw-paper')
			.trim();
		void Promise.all([loadImage(BODY_SRC), loadImage(WING_TOP_SRC), loadImage(WING_UNDER_SRC)])
			.then(([b, t, u]) => {
				if (cancelled) return;
				bodyImg = b;
				topImg = t;
				underImg = u;
				loaded = true;
			})
			.catch(() => {});
		let observer: IntersectionObserver | null = null;
		if (typeof IntersectionObserver !== 'undefined' && canvas) {
			observer = new IntersectionObserver(
				(entries) => {
					onScreen = entries.some((e) => e.isIntersecting);
				},
				{ rootMargin: '120px' }
			);
			observer.observe(canvas);
		}
		return () => {
			cancelled = true;
			observer?.disconnect();
		};
	});

	$effect(() => {
		if (!loaded) return;
		const reduced =
			typeof window !== 'undefined' &&
			window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (still || reduced || noGpu) {
			drawOwl(OWL_STILL_TIME_SEC);
			return;
		}
		if (!onScreen) return;

		let raf = 0;
		let start = 0;
		const tick = (now: number) => {
			if (document.visibilityState === 'visible') {
				if (!start) start = now;
				drawOwl((now - start) / 1000);
			}
			raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	});
</script>

<canvas
	bind:this={canvas}
	width={OWL_WIDTH}
	height={OWL_HEIGHT}
	class="owl-canvas"
	data-testid="winter-owl-canvas"
	data-loaded={loaded}
></canvas>

<style>
	.owl-canvas {
		display: block;
		height: 100%;
		width: auto;
	}
</style>
