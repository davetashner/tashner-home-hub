<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import LineStylePicker from './LineStylePicker.svelte';
	import {
		SHAPE_KINDS,
		SHAPE_LABELS,
		STAMP_KINDS,
		shapeParts,
		type PathCmd,
		type ShapeKind,
		type ShapePart
	} from '#lib/domain/drawing.js';
	import { EXTRA_DEFAULT_ASPECT } from '#lib/domain/drawing-shapes-extra.js';
	import type { LineStyle } from '#lib/domain/drawing-dash.js';
	import { toolBtn as btn } from './tool-btn.js';

	interface Props {
		filled: boolean;
		lineStyle: LineStyle;
		shapeKind: ShapeKind | null;
		onfill: (filled: boolean) => void;
		onlinestyle: (v: LineStyle) => void;
		/** Pick a shape; null goes back to the pen. */
		onpick: (k: ShapeKind | null) => void;
	}
	let { filled, lineStyle, shapeKind, onfill, onlinestyle, onpick }: Props = $props();

	const SHORT_LABEL: Partial<Record<ShapeKind, string>> = {
		rounded: 'Round box',
		moon: 'Moon',
		bolt: 'Bolt',
		doublearrow: '2-way',
		bubble: 'Bubble'
	};

	const GROUPS: { label: string; kinds: readonly ShapeKind[] }[] = [
		{ label: 'Shapes', kinds: SHAPE_KINDS },
		{ label: 'Stamps', kinds: STAMP_KINDS }
	];

	function cmdsToPath(cmds: PathCmd[]): string {
		return cmds
			.map((c) =>
				c[0] === 'E'
					? `M${c[1] - c[3]} ${c[2]}a${c[3]} ${c[4]} 0 1 0 ${2 * c[3]} 0a${c[3]} ${c[4]} 0 1 0 ${-2 * c[3]} 0`
					: c.join(' ')
			)
			.join(' ');
	}

	/** Part-aware preview respecting default aspect ratios (so Oval looks like an oval and eyes stay filled). */
	function previewParts(kind: ShapeKind): { d: string; kind: ShapePart['kind'] }[] {
		const aspect = EXTRA_DEFAULT_ASPECT[kind] ?? 1;
		const bw = 32;
		const bh = bw * aspect;
		const x0 = 6;
		const y0 = 6 + (bw - bh) / 2;
		return shapeParts({ shape: kind, x0, y0, x1: x0 + bw, y1: y0 + bh }).map((p) => ({
			d: cmdsToPath(p.cmds),
			kind: p.kind
		}));
	}
</script>

<p class="w-full text-body font-extrabold">Shapes and stamps</p>
<div class="flex flex-wrap gap-3" role="group" aria-label="Fill">
	{#each [false, true] as f (f)}
		<button
			type="button"
			class="{btn} {filled === f ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
			aria-pressed={filled === f}
			data-testid="draw-fill"
			data-filled={f}
			onclick={() => onfill(f)}>{f ? 'Filled' : 'Outline'}</button
		>
	{/each}
</div>
<LineStylePicker value={lineStyle} onpick={onlinestyle} />
<div class="flex w-full flex-col gap-3" data-testid="draw-shapes">
	{#each GROUPS as group (group.label)}
		<p class="text-caption font-extrabold text-ink-muted">{group.label}</p>
		<div class="grid grid-cols-3 gap-2" role="group" aria-label={group.label}>
			{#each group.kinds as k (k)}
				<button
					type="button"
					class="flex min-h-tap-kid min-w-tap-kid flex-col items-center justify-center gap-1 rounded-control border-2 px-1 py-1 text-caption font-extrabold transition-transform duration-75 active:scale-95 {shapeKind ===
					k
						? 'border-accent bg-accent-soft'
						: 'border-line bg-surface'}"
					aria-label={SHAPE_LABELS[k]}
					aria-pressed={shapeKind === k}
					data-testid="draw-shape"
					data-shape={k}
					onclick={() => onpick(k)}
				>
					<svg viewBox="0 0 44 44" class="size-11" aria-hidden="true">
						{#each previewParts(k) as part, pi (pi)}
							<path
								d={part.d}
								fill={part.kind === 'solid' || (part.kind === 'body' && filled)
									? 'currentColor'
									: 'none'}
								stroke={part.kind === 'solid' ? 'none' : 'currentColor'}
								stroke-width="2.8"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						{/each}
					</svg>
					<span class="max-w-full truncate leading-tight">{SHORT_LABEL[k] ?? SHAPE_LABELS[k]}</span>
				</button>
			{/each}
		</div>
	{/each}
</div>
<Button variant="ghost" onclick={() => onpick(null)} data-testid="draw-shape-off"
	>Back to pen</Button
>
