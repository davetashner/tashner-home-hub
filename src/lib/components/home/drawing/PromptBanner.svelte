<script lang="ts">
	// Today's drawing prompt (hub-cn7.27): a card at the top of the tool panel, beside the board (never over it) with Shuffle and Hide.
	// Start it (hub-585) shows when the prompt has a built-in sketch or Mac Studio AI is available.
	let {
		prompt,
		ai = false,
		starting = false,
		shuffling = false,
		onstart = null,
		onshuffle,
		ondismiss
	}: {
		prompt: string;
		ai?: boolean;
		starting?: boolean;
		shuffling?: boolean;
		onstart?: (() => void) | null;
		onshuffle: () => void;
		ondismiss: () => void;
	} = $props();

	const chip =
		'flex min-h-tap-kid min-w-tap-kid flex-1 items-center justify-center rounded-control border-2 border-control-line bg-control px-2 text-caption font-extrabold text-ink transition-transform duration-75 active:scale-95 disabled:opacity-60';
</script>

<div
	class="flex w-full shrink-0 flex-col gap-2 rounded-card border-2 px-3 py-2.5 shadow-raised {ai
		? 'border-accent bg-accent-soft'
		: 'border-line bg-surface-raised'}"
	data-testid="draw-prompt-banner"
	data-ai={ai ? 'true' : 'false'}
>
	<div class="flex min-w-0 flex-col gap-0.5">
		{#if ai}
			<span
				class="inline-flex w-fit items-center gap-1 rounded-chip bg-surface px-2 py-0.5 text-caption font-extrabold text-accent"
				data-testid="draw-prompt-ai-badge">✨ Fresh AI idea</span
			>
		{/if}
		<p class="text-caption leading-snug font-extrabold" data-testid="draw-prompt">
			{prompt}
		</p>
	</div>
	<div class="flex flex-wrap gap-2">
		{#if onstart}
			<button
				type="button"
				class="flex min-h-tap-kid min-w-tap-kid flex-1 items-center justify-center rounded-control border-2 border-accent bg-accent px-2 text-caption font-extrabold text-on-accent transition-transform duration-75 active:scale-95 disabled:opacity-60"
				disabled={starting || shuffling}
				onclick={onstart}
				data-testid="draw-prompt-start"
			>
				{starting ? 'Sketching…' : 'Start it'}
			</button>
		{/if}
		<button
			type="button"
			class={chip}
			disabled={shuffling || starting}
			onclick={onshuffle}
			data-testid="draw-prompt-shuffle"
		>
			{shuffling ? 'Thinking…' : 'Shuffle'}
		</button>
		<button
			type="button"
			class={chip}
			onclick={ondismiss}
			aria-label="Hide today's prompt"
			data-testid="draw-prompt-hide"
		>
			Hide
		</button>
	</div>
</div>
