<script lang="ts">
	import {
		fieldKind,
		finishedNumber,
		LAYERS,
		previewText,
		typeKey,
		wantsCapital,
		type FieldKind,
		type Layer,
		type WallKey
	} from '#lib/domain/wall-keyboard.js';

	/**
	 * The wall has no OS keyboard, so tapping any text field brings this one up from the bottom
	 * edge. It types into the tapped field itself (value + an `input` event), so every form works
	 * unchanged. Focus never leaves the field: tapping anywhere else, or Done, puts it away.
	 */
	type Field = HTMLInputElement | HTMLTextAreaElement;

	let field = $state<Field | null>(null);
	let kind = $state<FieldKind>('sentence');
	let layer = $state<Layer>('letters');
	let shift = $state(false);
	/** What has been typed. A number input drops a half-typed "1.", so this is kept here too. */
	let typed = $state('');
	let label = $state('');
	let panel = $state<HTMLElement>();

	function asField(node: EventTarget | null): { el: Field; kind: FieldKind } | null {
		if (!(node instanceof HTMLInputElement) && !(node instanceof HTMLTextAreaElement)) return null;
		const found = fieldKind({
			tag: node.tagName,
			type: node.type,
			readOnly: node.readOnly,
			disabled: node.disabled,
			inputMode: node.inputMode,
			autocapitalize: node.getAttribute('autocapitalize') ?? undefined
		});
		return found ? { el: node, kind: found } : null;
	}

	/** Number and email inputs have no caret to read: they type at the end. */
	const caret = (el: Field) => {
		try {
			return {
				start: el.selectionStart ?? el.value.length,
				end: el.selectionEnd ?? el.value.length
			};
		} catch {
			return { start: el.value.length, end: el.value.length };
		}
	};

	function open(next: { el: Field; kind: FieldKind }) {
		if (field === next.el) return;
		field = next.el;
		kind = next.kind;
		typed = next.el.value;
		layer = 'letters';
		shift = wantsCapital(typed.slice(0, caret(next.el).start), kind);
		label = (
			next.el.labels?.[0]?.textContent ||
			next.el.getAttribute('aria-label') ||
			next.el.placeholder ||
			''
		).trim();
		// Once the keyboard has a height, bring the field out from behind it where the page can scroll.
		requestAnimationFrame(() => {
			if (field !== next.el || !panel) return;
			if (next.el.getBoundingClientRect().bottom > panel.getBoundingClientRect().top)
				next.el.scrollIntoView({ block: 'center' });
		});
	}

	const close = () => (field = null);

	function done() {
		const el = field;
		close();
		el?.blur();
	}

	function tap(key: WallKey) {
		const el = field;
		if (!el) return;
		if (document.activeElement !== el) el.focus();
		const numberInput = el.type === 'number';
		const at = numberInput ? { start: typed.length, end: typed.length } : caret(el);
		const next = typeKey({ value: numberInput ? typed : el.value, ...at }, key, {
			kind,
			max: el.maxLength >= 0 ? el.maxLength : null
		});
		typed = next.value;
		const value = numberInput ? finishedNumber(typed) : typed;
		if (el.value !== value) {
			el.value = value;
			el.dispatchEvent(
				new InputEvent('input', {
					bubbles: true,
					inputType: key.type === 'char' ? 'insertText' : 'deleteContentBackward',
					data: key.type === 'char' ? key.char : null
				})
			);
		}
		try {
			el.setSelectionRange(next.start, next.end);
		} catch {
			// Number and email inputs have no selection to set.
		}
		shift = wantsCapital(typed.slice(0, next.start), kind);
	}

	const char = (c: string) => tap({ type: 'char', char: shift ? c.toUpperCase() : c });

	// A field can vanish while it has focus (its sheet closes) without ever firing focusout.
	$effect(() => {
		const el = field;
		if (!el) return;
		const gone = new MutationObserver(() => {
			if (!el.isConnected) close();
		});
		gone.observe(document.body, { childList: true, subtree: true });
		return () => gone.disconnect();
	});

	/** A press on the keyboard must not move focus: that is what lets its keys type into the field. */
	const hold = (e: Event) => {
		if (e.target instanceof Node && panel?.contains(e.target)) e.preventDefault();
	};

	const plain = 'border-control-line bg-control text-ink active:bg-accent-soft';
	const key =
		'min-h-tap min-w-0 flex-1 touch-manipulation rounded-control border-2 text-body select-none';
</script>

<svelte:document
	onpointerdown={hold}
	onmousedown={hold}
	onclickcapture={(e) => {
		const tapped = asField(e.target);
		if (tapped) open(tapped);
	}}
	onfocusin={(e) => {
		// Already typing: follow focus to the next field. A field focused by code alone stays quiet.
		const next = field && asField(e.target);
		if (next) open(next);
	}}
	onfocusout={(e) => {
		if (e.target === field && !asField(e.relatedTarget)) close();
	}}
	onkeydowncapture={(e) => {
		// Someone plugged in a real keyboard: get out of its way.
		if (field && e.isTrusted && e.key.length === 1) close();
	}}
/>

{#if field}
	<div
		bind:this={panel}
		role="group"
		aria-label="On-screen keyboard"
		data-testid="wall-keyboard"
		class="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-5xl flex-col gap-2 rounded-t-sheet border-2 border-line bg-surface-raised p-4 pb-safe-4 shadow-float"
	>
		<div class="flex items-center gap-2">
			<div
				class="flex min-h-tap min-w-0 flex-1 items-center gap-3 rounded-control border-2 border-line bg-surface-sunken px-4 text-body text-ink"
			>
				{#if label}<span class="shrink-0 text-caption text-ink-muted">{label}</span>{/if}
				<!-- Right-aligned so the end of a long entry, where typing happens, stays in view. -->
				<span
					class="min-w-0 flex-1 overflow-hidden text-right whitespace-pre"
					data-testid="wall-keyboard-text"
					aria-live="polite">{previewText(typed, field.type)}</span
				>
			</div>
			<button
				type="button"
				tabindex="-1"
				class="{key} max-w-40 border-accent bg-accent text-on-accent active:bg-accent-press"
				data-testid="wall-key-done"
				onclick={done}>Done</button
			>
		</div>
		{#each LAYERS[layer] as row (row[0])}
			<div class="flex gap-2">
				{#each row as c (c)}
					<button
						type="button"
						tabindex="-1"
						class="{key} {plain}"
						data-testid="wall-key-{c}"
						onclick={() => char(c)}
					>
						{shift ? c.toUpperCase() : c}
					</button>
				{/each}
			</div>
		{/each}
		<div class="grid grid-cols-10 gap-2">
			<button
				type="button"
				tabindex="-1"
				class="{key} col-span-2 {shift ? 'border-accent bg-accent-soft text-ink' : plain}"
				aria-pressed={shift}
				data-testid="wall-key-shift"
				onclick={() => (shift = !shift)}>Shift</button
			>
			<button
				type="button"
				tabindex="-1"
				class="{key} {plain} col-span-2"
				aria-label={layer === 'letters' ? 'Symbols' : 'Letters'}
				data-testid="wall-key-layer"
				onclick={() => (layer = layer === 'letters' ? 'symbols' : 'letters')}
				>{layer === 'letters' ? '#+=' : 'abc'}</button
			>
			<button
				type="button"
				tabindex="-1"
				class="{key} {plain} {field instanceof HTMLTextAreaElement ? 'col-span-2' : 'col-span-4'}"
				data-testid="wall-key-space"
				onclick={() => tap({ type: 'char', char: ' ' })}>Space</button
			>
			{#if field instanceof HTMLTextAreaElement}
				<button
					type="button"
					tabindex="-1"
					class="{key} {plain} col-span-2"
					aria-label="New line"
					data-testid="wall-key-newline"
					onclick={() => tap({ type: 'char', char: '\n' })}>↵</button
				>
			{/if}
			<button
				type="button"
				tabindex="-1"
				class="{key} {plain} col-span-2"
				aria-label="Backspace"
				data-testid="wall-key-backspace"
				onclick={() => tap({ type: 'backspace' })}>⌫</button
			>
		</div>
	</div>
{/if}
