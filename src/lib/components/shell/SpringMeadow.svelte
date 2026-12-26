<script lang="ts">
	import { onMount } from 'svelte';
	import { canvasSize, isStarved } from '#lib/domain/wave-background.js';
	import {
		MEADOW_IMG_HEIGHT,
		MEADOW_IMG_SRC,
		MEADOW_IMG_WIDTH,
		MEADOW_STILL_TIME,
		MEADOW_WEATHER_POLL_MS,
		coverUvTransform,
		sunbeamFactorFromWeather,
		windFactorFromWeather,
		type WeatherWindInput
	} from '#lib/domain/spring-meadow.js';
	import { createSpringMeadowRenderer, type SpringMeadowRenderer } from './spring-meadow-gl.js';

	/**
	 * Live 60 FPS WebGL Spring Meadow background (March 21 – May 31):
	 * animates the sunlit foliage with weather-coupled wind sway, foreground leaf flutter,
	 * breathing top-left sunbeams, dewdrop glints, and sunlit pollen motes (or glowing fireflies
	 * at night). Falls back cleanly to a static mist-veiled image when WebGL is unavailable.
	 */
	let { night, still, wall }: { night: boolean; still: boolean; wall: boolean } = $props();

	let canvas = $state<HTMLCanvasElement>();
	let failed = $state(false);
	let drawn = $state(false);
	let ready = $state(false);
	let imgEl: HTMLImageElement | null = null;
	let renderer = $state.raw<SpringMeadowRenderer | null>(null);

	let targetWind = 1.0;
	let targetSunbeam = 0.95;
	let currentWind = 1.0;
	let currentSunbeam = 0.95;
	let currentNight = 0;

	async function pollWeather() {
		try {
			const res = await fetch('/api/weather');
			if (!res.ok) return;
			const data = (await res.json()) as WeatherWindInput;
			targetWind = windFactorFromWeather(data);
			targetSunbeam = sunbeamFactorFromWeather(data);
		} catch {
			// Offline or weather disabled: keep calm default spring breeze.
		}
	}

	onMount(() => {
		currentNight = night ? 1 : 0;
		let cancelled = false;
		const img = new Image();
		img.decoding = 'async';
		img.onload = () => {
			if (cancelled) return;
			imgEl = img;
			renderer?.setImage(img);
			ready = true;
		};
		img.src = MEADOW_IMG_SRC;

		void pollWeather();
		const timer = setInterval(() => {
			if (document.visibilityState === 'visible') void pollWeather();
		}, MEADOW_WEATHER_POLL_MS);

		return () => {
			cancelled = true;
			clearInterval(timer);
		};
	});

	$effect(() => {
		const el = canvas;
		if (!el) return;
		const r = createSpringMeadowRenderer(el);
		if (!r) {
			failed = true;
			return;
		}
		if (imgEl) r.setImage(imgEl);
		renderer = r;
		return () => {
			renderer = null;
			r.destroy();
		};
	});

	let t = MEADOW_STILL_TIME;

	$effect(() => {
		const r = renderer;
		if (!r || !ready) return;

		const scale = wall ? 0.72 : 0.68;
		const dprCap = wall ? 2 : 1.5;
		const resize = () => {
			const s = canvasSize(innerWidth, innerHeight, devicePixelRatio, scale, dprCap);
			r.resize(s.width, s.height);
		};
		const drawNow = () => {
			const cover = coverUvTransform(
				innerWidth,
				innerHeight,
				imgEl?.naturalWidth || MEADOW_IMG_WIDTH,
				imgEl?.naturalHeight || MEADOW_IMG_HEIGHT
			);
			r.draw({
				time: t,
				cover,
				wind: currentWind,
				sunbeam: currentSunbeam,
				night: currentNight
			});
			drawn = true;
		};

		resize();
		const onResize = () => {
			resize();
			if (still) drawNow();
		};
		addEventListener('resize', onResize);

		if (still) {
			currentWind = targetWind;
			currentSunbeam = targetSunbeam;
			currentNight = night ? 1 : 0;
			drawNow();
			return () => removeEventListener('resize', onResize);
		}

		let raf = 0;
		let last = performance.now();
		const began = last;
		let draws = 0;
		const frame = (at: number) => {
			raf = requestAnimationFrame(frame);
			const dt = Math.min((at - last) / 1000, 0.08);
			last = at;
			t += dt;
			// Ease weather & day/night transitions smoothly so gusts never jump.
			const ease = Math.min(1, dt * 1.8);
			currentWind += (targetWind - currentWind) * ease;
			currentSunbeam += (targetSunbeam - currentSunbeam) * ease;
			currentNight += ((night ? 1 : 0) - currentNight) * Math.min(1, dt * 2.5);
			drawNow();
			if (isStarved(at - began, ++draws)) failed = true;
		};
		raf = requestAnimationFrame(frame);
		return () => {
			cancelAnimationFrame(raf);
			removeEventListener('resize', onResize);
		};
	});
</script>

<div
	class="meadow"
	class:night
	data-testid="spring-meadow"
	data-mode={failed ? 'fallback' : 'webgl'}
>
	{#if !failed}
		<canvas bind:this={canvas} class="meadow-canvas" data-drawn={drawn}></canvas>
	{:else}
		<img
			src={MEADOW_IMG_SRC}
			alt=""
			class="meadow-img"
			decoding="async"
			draggable="false"
			data-testid="spring-meadow-fallback"
		/>
		<div class="meadow-veil"></div>
	{/if}
</div>

<style>
	.meadow {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.meadow-canvas,
	.meadow-img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.meadow-img {
		transform: scale(1.03);
	}
	.meadow-veil {
		position: absolute;
		inset: 0;
		background: linear-gradient(
			180deg,
			color-mix(in oklch, var(--color-wave-spring-bg-0) 74%, transparent) 0%,
			color-mix(in oklch, var(--color-wave-spring-bg-1) 60%, transparent) 55%,
			color-mix(in oklch, var(--color-wave-spring-bg-2) 50%, transparent) 100%
		);
	}
	.night .meadow-img {
		filter: brightness(0.32) saturate(0.85) hue-rotate(12deg);
	}
	.night .meadow-veil {
		background: radial-gradient(
			ellipse 70% 60% at 15% 15%,
			color-mix(in oklch, var(--color-wave-spring-night-bloom) 26%, transparent),
			color-mix(in oklch, var(--color-wave-spring-night-bg-0) 58%, transparent) 80%
		);
	}
</style>
