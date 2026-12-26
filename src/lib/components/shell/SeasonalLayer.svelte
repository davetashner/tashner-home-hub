<script lang="ts">
	import { navClearance, snowsOn, spriteStyle, spritesFor } from '#lib/domain/season-sprites.js';
	import type { SeasonState } from '#lib/domain/season.js';
	import SnowyOwl from './SnowyOwl.svelte';

	/** Holiday sprites over the wave (hub-6pv.6.2): transform/opacity only, still when the wave is held. */
	let {
		season,
		still,
		noGpu = false
	}: { season: SeasonState; still: boolean; noGpu?: boolean } = $props();

	// Images exist only while a season with sprites is showing: nothing loads on a plain day.
	const sprites = $derived(spritesFor(season));
	const snow = $derived(snowsOn(season));

	// Keep clear of the nav when it's a bar across the screen (hub-6pv.6.8): the phone's tab bar
	// is taller than any fixed guess, and in landscape it moves to the top.
	let clear = $state({ top: 0, bottom: 0 });
	$effect(() => {
		if (sprites.length === 0) return;
		const nav = document.querySelector('nav[aria-label="Main"]');
		const measure = () =>
			(clear = navClearance(nav?.getBoundingClientRect() ?? null, window.innerHeight));
		measure();
		const resized = new ResizeObserver(measure);
		if (nav) resized.observe(nav);
		// Hiding the bars for full-screen photos and calendar toggles `inert` on the nav.
		const toggled = new MutationObserver(measure);
		if (nav) toggled.observe(nav, { attributes: true, attributeFilter: ['inert', 'class'] });
		window.addEventListener('resize', measure);
		return () => {
			resized.disconnect();
			toggled.disconnect();
			window.removeEventListener('resize', measure);
		};
	});
</script>

{#if sprites.length > 0}
	<div
		class="layer"
		class:still
		style:top="{clear.top}px"
		style:bottom="{clear.bottom}px"
		data-testid="seasonal-layer"
		data-season={season.season}
	>
		{#if snow}
			<!-- Three sheets of softly drifting flakes at different depths; each slides down an exact tile multiple. -->
			<div class="snow near" data-testid="snow"></div>
			<div class="snow mid"></div>
			<div class="snow far"></div>
		{/if}
		{#each sprites as s (s.id)}
			<div class="sprite {s.motion}" class:flip={s.flip} style={spriteStyle(s)} data-sprite={s.id}>
				<div class="frames" class:flicker={s.flicker}>
					{#if s.canvas === 'owl'}
						<SnowyOwl {still} {noGpu} />
					{:else}
						<img src={s.src} alt="" decoding="async" draggable="false" />
						{#if s.flap}
							<img class="flap" src={s.flap} alt="" decoding="async" draggable="false" />
						{/if}
					{/if}
				</div>
			</div>
		{/each}
	</div>
{/if}

<style>
	.layer {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.sprite {
		position: absolute;
		animation-duration: var(--period);
		animation-delay: var(--delay);
		animation-iteration-count: infinite;
		animation-timing-function: ease-in-out;
	}
	.frames {
		position: relative;
		height: 100%;
	}
	.frames img {
		display: block;
		height: 100%;
		width: auto;
	}
	.flip .frames {
		transform: scaleX(-1);
	}
	.flap {
		position: absolute;
		inset: 0;
		opacity: 0;
		animation: flap 0.9s steps(1, end) infinite;
	}
	.frames img:first-child {
		animation: flap-base 0.9s steps(1, end) infinite;
	}
	.frames img:only-child {
		animation: none;
	}

	/* Pumpkins: a tiny sway, so nothing sits in one exact spot for hours (burn-in). */
	.rest {
		animation-name: rest;
		transform-origin: 50% 100%;
	}
	.float {
		animation-name: float;
	}
	/* Bats cross the top in the first part of the cycle, then wait off screen. */
	.fly {
		animation-name: fly;
		animation-timing-function: linear;
		transform: translateX(-30vw);
	}
	.fly.flip {
		animation-direction: reverse;
	}
	/* Santa's team crosses in the first third of its cycle, then waits off screen. */
	.team {
		animation-name: team;
		animation-timing-function: linear;
		opacity: 0;
	}
	.glow {
		animation-name: glow;
	}
	/* The football flies in the first 40% of its cycle, then waits off screen. */
	.throw {
		animation-name: throw;
		animation-timing-function: linear;
		opacity: 0;
	}
	/* Balloons climb out of the bottom in the first 60% of the cycle, then wait below the screen. */
	.rise {
		animation-name: rise;
		animation-timing-function: linear;
		opacity: 0;
	}
	.flicker {
		animation: flicker 2.6s ease-in-out infinite;
	}
	.layer[data-season='christmasday'] .rest .frames,
	.layer[data-season='winter'] .rest .frames {
		filter: drop-shadow(0 0.6vmin 1.4vmin var(--color-season-glow-cool));
	}
	.layer[data-season='christmasday'] .rest .frames.flicker,
	.layer[data-season='winter'] .rest .frames.flicker {
		filter: drop-shadow(0 0 1.8vmin var(--color-season-glow-warm));
	}
	.snow {
		position: absolute;
		inset: -100vmin -4vmin 0;
		/* Three softly feathered flakes per tile at scattered spots and sizes, so it never reads as a grid. */
		background-image:
			radial-gradient(
				circle,
				var(--color-snow) 0 calc(var(--flake) * 0.65),
				transparent calc(var(--flake) * 1.9)
			),
			radial-gradient(
				circle,
				var(--color-snow) 0 calc(var(--flake) * 0.45),
				transparent calc(var(--flake) * 1.4)
			),
			radial-gradient(
				circle,
				var(--color-snow) 0 calc(var(--flake) * 0.35),
				transparent calc(var(--flake) * 1.1)
			);
		animation: snow linear infinite;
	}
	/* Each sheet falls a whole number of tiles per loop and returns to X=0, so it loops seamlessly. */
	.snow.near {
		--flake: 0.28vmin;
		--fall: 95vmin;
		--sway: 1.6vmin;
		background-size:
			31vmin 19vmin,
			23vmin 19vmin,
			17vmin 19vmin;
		background-position:
			3vmin 2vmin,
			14vmin 11vmin,
			8vmin 15vmin;
		opacity: 0.78;
		animation-duration: 18s;
	}
	.snow.mid {
		--flake: 0.2vmin;
		--fall: 91vmin;
		--sway: -1.2vmin;
		background-size:
			29vmin 13vmin,
			19vmin 13vmin,
			23vmin 13vmin;
		background-position:
			11vmin 4vmin,
			4vmin 9vmin,
			21vmin 2vmin;
		opacity: 0.56;
		animation-duration: 25s;
		animation-delay: -9s;
	}
	.snow.far {
		--flake: 0.14vmin;
		--fall: 99vmin;
		--sway: 0.8vmin;
		background-size:
			19vmin 11vmin,
			13vmin 11vmin,
			29vmin 11vmin;
		background-position:
			1vmin 1vmin,
			9vmin 6vmin,
			20vmin 9vmin;
		opacity: 0.38;
		animation-duration: 34s;
		animation-delay: -17s;
	}
	.still .sprite,
	.still .frames,
	.still .frames img,
	.still .snow {
		animation-play-state: paused;
	}

	@keyframes rest {
		0%,
		100% {
			transform: translateX(0) rotate(0deg);
		}
		50% {
			transform: translateX(0.6vmin) rotate(1.5deg);
		}
	}
	@keyframes float {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(-3vmin);
		}
	}
	@keyframes fly {
		0% {
			transform: translate(-30vw, 0);
			opacity: 1;
		}
		20% {
			transform: translate(45vw, 3vh);
		}
		40% {
			transform: translate(130vw, -2vh);
			opacity: 1;
		}
		40.01%,
		100% {
			transform: translate(130vw, -2vh);
			opacity: 0;
		}
	}
	@keyframes team {
		0% {
			transform: translate(-6vmin, 2vh);
			opacity: 1;
		}
		15% {
			transform: translate(calc(50vw + 55vmin), -1vh);
		}
		30% {
			transform: translate(calc(100vw + 115vmin), 1vh);
			opacity: 1;
		}
		30.01%,
		100% {
			transform: translate(calc(100vw + 115vmin), 1vh);
			opacity: 0;
		}
	}
	@keyframes throw {
		0% {
			transform: translate(-15vw, 0vh) rotate(0deg);
			opacity: 1;
		}
		5% {
			transform: translate(1.25vw, -13.125vh) rotate(45deg);
			opacity: 1;
		}
		10% {
			transform: translate(17.5vw, -22.5vh) rotate(90deg);
			opacity: 1;
		}
		15% {
			transform: translate(33.75vw, -28.125vh) rotate(135deg);
			opacity: 1;
		}
		20% {
			transform: translate(50vw, -30vh) rotate(180deg);
			opacity: 1;
		}
		25% {
			transform: translate(66.25vw, -28.125vh) rotate(225deg);
			opacity: 1;
		}
		30% {
			transform: translate(82.5vw, -22.5vh) rotate(270deg);
			opacity: 1;
		}
		35% {
			transform: translate(98.75vw, -13.125vh) rotate(315deg);
			opacity: 1;
		}
		40% {
			transform: translate(115vw, 0vh) rotate(360deg);
			opacity: 1;
		}
		40.01%,
		100% {
			transform: translate(115vw, 0) rotate(360deg);
			opacity: 0;
		}
	}
	@keyframes rise {
		0% {
			transform: translate(0, 0);
			opacity: 0;
		}
		5% {
			opacity: 1;
		}
		15% {
			transform: translate(-3vmin, -20vh);
		}
		30% {
			transform: translate(3vmin, -45vh);
		}
		45% {
			transform: translate(-3vmin, -70vh);
		}
		55% {
			transform: translate(3vmin, -92vh);
			opacity: 1;
		}
		60%,
		100% {
			transform: translate(0, -125vh);
			opacity: 0;
		}
	}
	@keyframes glow {
		0%,
		100% {
			opacity: 0.8;
			transform: translateX(0);
		}
		50% {
			opacity: 1;
			transform: translateX(0.5vmin);
		}
	}
	@keyframes flicker {
		0%,
		100% {
			filter: drop-shadow(0 0 1.6vmin var(--color-season-glow-warm)) brightness(1);
		}
		30% {
			filter: drop-shadow(0 0 2.4vmin var(--color-season-glow-warm)) brightness(1.09);
		}
		55% {
			filter: drop-shadow(0 0 1.2vmin var(--color-season-glow-warm)) brightness(0.96);
		}
		80% {
			filter: drop-shadow(0 0 2.1vmin var(--color-season-glow-warm)) brightness(1.06);
		}
	}
	@keyframes snow {
		0% {
			transform: translate3d(0, 0, 0);
		}
		25% {
			transform: translate3d(var(--sway), calc(var(--fall) * 0.25), 0);
		}
		50% {
			transform: translate3d(0, calc(var(--fall) * 0.5), 0);
		}
		75% {
			transform: translate3d(calc(var(--sway) * -1), calc(var(--fall) * 0.75), 0);
		}
		100% {
			transform: translate3d(0, var(--fall), 0);
		}
	}
	@keyframes flap {
		0%,
		49.99% {
			opacity: 0;
		}
		50%,
		100% {
			opacity: 1;
		}
	}
	@keyframes flap-base {
		0%,
		49.99% {
			opacity: 1;
		}
		50%,
		100% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sprite,
		.frames,
		.frames img,
		.snow {
			animation-play-state: paused;
		}
	}
</style>
