<script lang="ts">
	import { onMount } from 'svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import {
		OUTCOME_TEXT,
		durationText,
		errorText,
		featureLabel,
		type AiJobView
	} from '#lib/domain/ai-job.js';
	import { createLiveChannel } from '#lib/domain/live-events.js';

	interface QueueJob extends AiJobView {
		modality: string;
		priority: 'interactive' | 'routine' | 'nightly';
		queuedAt: number;
		durationMs: number | null;
	}
	interface Summary {
		running: QueueJob[];
		waiting: QueueJob[];
		queued: Record<QueueJob['priority'], number>;
		recent: QueueJob[];
	}

	let {
		labels = {},
		studioDown = false
	}: { labels?: Record<string, string>; studioDown?: boolean } = $props();

	let summary = $state<Summary | null>(null);
	let message = $state('');

	const PRIORITY_TEXT: Record<QueueJob['priority'], string> = {
		interactive: 'Someone waiting',
		routine: 'Scheduled',
		nightly: 'Overnight'
	};

	async function load() {
		const res = await fetch('/api/ai/queue').catch(() => null);
		if (res?.ok) summary = (await res.json()) as Summary;
	}

	onMount(() => {
		void load();
		let pending: ReturnType<typeof setTimeout> | undefined;
		const channel = createLiveChannel({
			url: '/api/events',
			topics: ['ai'],
			create: (url) => new EventSource(url),
			// Several frames arrive per job; one reload covers a burst.
			onEvent: () => {
				clearTimeout(pending);
				pending = setTimeout(() => void load(), 300);
			},
			onOpen: () => void load()
		});
		channel.start();
		return () => {
			clearTimeout(pending);
			channel.stop();
		};
	});

	function act(url: string, init: RequestInit, change: () => void, undo: () => void) {
		message = '';
		// Optimistic: the row changes at once and goes back only if the server says no.
		change();
		const fail = () => {
			undo();
			message = 'Could not do that. Try again.';
		};
		void fetch(url, init)
			.then((res) => (res.ok ? void load() : fail()))
			.catch(fail);
	}

	function cancel(job: QueueJob) {
		if (!summary) return;
		const s = summary;
		const before = { running: s.running, waiting: s.waiting, queued: { ...s.queued } };
		act(
			`/api/ai/jobs/${job.id}`,
			{ method: 'DELETE' },
			() => {
				s.running = s.running.filter((j) => j.id !== job.id);
				if (s.waiting.some((j) => j.id === job.id)) s.queued[job.priority]--;
				s.waiting = s.waiting.filter((j) => j.id !== job.id);
			},
			() => Object.assign(s, before)
		);
	}

	function retry(job: QueueJob) {
		const previous = job.status;
		act(
			`/api/ai/jobs/${job.id}/retry`,
			{ method: 'POST' },
			() => (job.status = 'queued'),
			() => (job.status = previous)
		);
	}

	const waitingTotal = $derived(
		summary ? summary.queued.interactive + summary.queued.routine + summary.queued.nightly : 0
	);
</script>

<h2 class="text-title font-bold">Work queue</h2>
{#if studioDown && waitingTotal > 0}
	<p class="text-body text-ink-muted" data-testid="ai-queue-offline">
		The Studio is not answering. Waiting jobs start when it is back.
	</p>
{/if}
<Card>
	<div class="flex flex-col gap-4" data-testid="ai-queue">
		{#if !summary}
			<p class="text-body text-ink-muted">Loading…</p>
		{:else}
			<p class="text-body" data-testid="ai-queue-counts">
				{summary.running.length} running · {waitingTotal} waiting{#if waitingTotal > 0}
					({PRIORITY_TEXT.interactive}: {summary.queued.interactive}, {PRIORITY_TEXT.routine}: {summary
						.queued.routine}, {PRIORITY_TEXT.nightly}: {summary.queued.nightly}){/if}
			</p>
			{#each [...summary.running, ...summary.waiting] as job (job.id)}
				<div
					class="flex flex-wrap items-center justify-between gap-4"
					data-testid="ai-queue-active"
				>
					<div class="flex min-w-0 flex-col gap-1">
						<span class="text-body font-bold">{featureLabel(job.feature, labels)}</span>
						<span class="text-caption text-ink-muted"
							>{OUTCOME_TEXT[job.status]} · {PRIORITY_TEXT[job.priority]}{job.progress !== null
								? ` · ${Math.round(job.progress * 100)}%`
								: ''}</span
						>
					</div>
					<Button
						variant="secondary"
						aria-label="Cancel {featureLabel(job.feature, labels)}"
						onclick={() => cancel(job)}>Cancel</Button
					>
				</div>
			{/each}
		{/if}
	</div>
</Card>

{#if summary && summary.recent.length > 0}
	<h3 class="text-body font-bold">Recent</h3>
	<Card>
		<ul class="flex flex-col gap-4">
			{#each summary.recent as job (job.id)}
				<li class="flex flex-wrap items-center justify-between gap-4" data-testid="ai-queue-recent">
					<div class="flex min-w-0 flex-col gap-1">
						<span class="text-body font-bold">{featureLabel(job.feature, labels)}</span>
						<span class="text-caption text-ink-muted" data-testid="ai-queue-outcome"
							>{OUTCOME_TEXT[job.status]}{durationText(job.durationMs)
								? ` · ${durationText(job.durationMs)}`
								: ''}{job.errorCode && job.status !== 'queued'
								? ` · ${errorText(job.errorCode)}`
								: ''}</span
						>
					</div>
					{#if job.status === 'failed' || job.status === 'expired'}
						<Button
							variant="secondary"
							aria-label="Retry {featureLabel(job.feature, labels)}"
							onclick={() => retry(job)}>Retry</Button
						>
					{/if}
				</li>
			{/each}
		</ul>
	</Card>
{/if}
{#if message}<p role="alert" class="text-body text-danger">{message}</p>{/if}
