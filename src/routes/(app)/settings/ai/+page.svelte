<script lang="ts">
	import { onMount } from 'svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import AiQueuePanel from '#lib/components/ai/AiQueuePanel.svelte';

	type State = 'off' | 'checking' | 'available' | 'unavailable' | 'error';
	interface ModalityView {
		modality: string;
		label: string;
		state: State;
		checkedAt: number | null;
		error: string | null;
	}
	interface FeatureView {
		id: string;
		label: string;
		line: string;
		on: boolean;
	}
	interface StatusView {
		mode: 'off' | 'on' | 'fake';
		problems: string[];
		enabled: boolean;
		features: FeatureView[];
		modalities: ModalityView[];
	}

	let view = $state<StatusView | null>(null);
	let message = $state('');
	let testing = $state<Record<string, boolean>>({});
	let results = $state<Record<string, string>>({});

	const STATE_TEXT: Record<State, string> = {
		off: 'Off',
		checking: 'Checking…',
		available: 'Working',
		unavailable: 'Not available',
		error: 'Problem'
	};
	const STATE_DOT: Record<State, string> = {
		off: 'bg-line',
		checking: 'bg-line',
		available: 'bg-success',
		unavailable: 'bg-line',
		error: 'bg-danger'
	};

	onMount(async () => {
		const res = await fetch('/api/ai/status').catch(() => null);
		if (res?.ok) view = (await res.json()) as StatusView;
		else message = 'Could not load the AI settings.';
	});

	function save(
		change: { enabled?: boolean; features?: Record<string, boolean> },
		undo: () => void
	) {
		message = '';
		const fail = () => {
			undo();
			message = 'Could not save that. Try again.';
		};
		void fetch('/api/ai/settings', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(change)
		})
			.then((res) => (res.ok ? undefined : fail()))
			.catch(fail);
	}

	function setEnabled(on: boolean) {
		if (!view || view.enabled === on) return;
		// Optimistic: the switch flips at once and goes back only if the save fails.
		view.enabled = on;
		save({ enabled: on }, () => view && (view.enabled = !on));
	}

	function setFeature(f: FeatureView, on: boolean) {
		if (f.on === on) return;
		f.on = on;
		save({ features: { [f.id]: on } }, () => (f.on = !on));
	}

	async function test(m: ModalityView) {
		testing[m.modality] = true;
		results[m.modality] = '';
		const res = await fetch('/api/ai/test', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ modality: m.modality })
		}).catch(() => null);
		testing[m.modality] = false;
		if (!res?.ok) {
			results[m.modality] = 'Could not run the test.';
			return;
		}
		const body = (await res.json()) as {
			result: { ok: boolean; ms: number; error?: string };
			status?: ModalityView;
		};
		if (body.status && view) {
			const i = view.modalities.findIndex((x) => x.modality === m.modality);
			if (i >= 0) view.modalities[i] = body.status;
		}
		results[m.modality] = body.result.ok
			? `Answered in ${(body.result.ms / 1000).toFixed(1)} s.`
			: (body.result.error ?? 'It did not answer.');
	}

	function checkedLine(m: ModalityView): string {
		if (!m.checkedAt) return '';
		const t = new Date(m.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
		return `Checked ${t}`;
	}
</script>

<svelte:head>
	<title>AI helpers · Settings · Home Hub</title>
</svelte:head>

<section class="mx-auto flex w-full max-w-4xl flex-col gap-8 p-8 max-sm:p-3 short:gap-4 short:p-3">
	<h1 class="text-headline font-extrabold">AI helpers</h1>
	<p class="text-body text-ink-muted">
		Helpers run on the Mac Studio at home. Nothing is sent outside the house, and the hub works the
		same when the Studio is off.
	</p>

	{#if view && view.mode === 'off'}
		<Card>
			<p class="text-body" data-testid="ai-not-set-up">
				AI is not set up on this hub. Add the HUB_AI_* settings to the server's .env file (see
				docs/ai/studio-endpoints.md), then restart it.
			</p>
		</Card>
	{/if}
	{#each view?.problems ?? [] as problem (problem)}
		<p role="alert" class="text-body text-danger">{problem}</p>
	{/each}

	{#if view && view.mode !== 'off'}
		<Card>
			<div class="flex flex-wrap items-center justify-between gap-4">
				<div class="flex min-w-0 flex-col gap-1">
					<span class="text-title font-bold">Use AI helpers</span>
					<span class="text-body text-ink-muted">Off until a grown-up turns it on.</span>
				</div>
				<div class="flex gap-4" role="group" aria-label="Use AI helpers">
					{#each [true, false] as on (on)}
						<Button
							variant={view.enabled === on ? 'primary' : 'secondary'}
							aria-pressed={view.enabled === on}
							onclick={() => setEnabled(on)}>{on ? 'On' : 'Off'}</Button
						>
					{/each}
				</div>
			</div>
		</Card>

		<h2 class="text-title font-bold">Helpers</h2>
		{#if view.features.length === 0}
			<p class="text-body text-ink-muted" data-testid="ai-no-features">
				No helpers yet. Each one appears here with its own switch as it is added.
			</p>
		{/if}
		{#each view.features as f (f.id)}
			<Card>
				<div class="flex flex-wrap items-center justify-between gap-4" data-testid="ai-feature">
					<div class="flex min-w-0 flex-col gap-1">
						<span class="text-title font-bold">{f.label}</span>
						<span class="text-body text-ink-muted">{f.line}</span>
					</div>
					<div class="flex gap-4" role="group" aria-label={f.label}>
						{#each [true, false] as on (on)}
							<Button
								variant={f.on === on ? 'primary' : 'secondary'}
								aria-pressed={f.on === on}
								disabled={!view.enabled}
								onclick={() => setFeature(f, on)}>{on ? 'On' : 'Off'}</Button
							>
						{/each}
					</div>
				</div>
			</Card>
		{/each}

		<h2 class="text-title font-bold">On the Studio</h2>
		{#each view.modalities as m (m.modality)}
			<Card>
				<div class="flex flex-wrap items-center justify-between gap-4" data-testid="ai-modality">
					<div class="flex min-w-0 flex-col gap-1">
						<span class="flex items-center gap-3 text-title font-bold">
							<span class="size-4 rounded-full {STATE_DOT[m.state]}" aria-hidden="true"></span>
							{m.label}
						</span>
						<span class="text-body text-ink-muted" data-testid="ai-modality-state"
							>{STATE_TEXT[m.state]}{m.error ? ` · ${m.error}` : ''}</span
						>
						{#if checkedLine(m)}<span class="text-caption text-ink-muted">{checkedLine(m)}</span
							>{/if}
						{#if results[m.modality]}
							<span class="text-body" role="status" data-testid="ai-test-result"
								>{results[m.modality]}</span
							>
						{/if}
					</div>
					<Button
						variant="secondary"
						disabled={testing[m.modality]}
						aria-label="Test {m.label}"
						onclick={() => test(m)}>{testing[m.modality] ? 'Testing…' : 'Test'}</Button
					>
				</div>
			</Card>
		{/each}

		<AiQueuePanel
			labels={Object.fromEntries(view.features.map((f) => [f.id, f.label]))}
			studioDown={view.modalities.find((m) => m.modality === 'text')?.state !== 'available'}
		/>
	{/if}
	{#if message}<p role="alert" class="text-body text-danger">{message}</p>{/if}
</section>
