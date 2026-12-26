<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import { errorMessage, safeFetch } from '#lib/domain/api-error.js';
	import {
		formatBatteryLabel,
		printerBadgeLabel,
		type StickerDarkness,
		type StickerStatusPayload
	} from '#lib/domain/stickers.js';

	const VOLUMES = [0, 30, 50, 70, 100];
	const DARKNESS: readonly { id: StickerDarkness; label: string }[] = [
		{ id: 'light', label: 'Light' },
		{ id: 'normal', label: 'Normal' },
		{ id: 'dark', label: 'Dark' }
	];
	const TIMEZONES = [
		'America/New_York',
		'America/Chicago',
		'America/Denver',
		'America/Los_Angeles',
		'UTC'
	];

	let status = $state<StickerStatusPayload | null>(null);
	let saving = $state(false);
	let savedMsg = $state('');
	let error = $state('');

	async function refresh() {
		const res = await safeFetch('/api/stickers');
		if (res.ok) status = (await res.json()) as StickerStatusPayload;
	}

	onMount(refresh);

	async function save(patch: Record<string, unknown>) {
		saving = true;
		savedMsg = '';
		error = '';
		const res = await safeFetch('/api/stickers/settings', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(patch)
		});
		saving = false;
		if (!res.ok) {
			error = await errorMessage(res);
			return;
		}
		const body = (await res.json()) as { pushed_live?: boolean };
		savedMsg = body.pushed_live
			? 'Saved and pushed to the printer.'
			: 'Saved (applies next time the printer connects).';
		await refresh();
	}
</script>

<svelte:head><title>Sticker Printer · Settings · Home Hub</title></svelte:head>

<section
	class="mx-auto flex w-full max-w-4xl flex-col gap-6 p-8 max-sm:p-3 short:gap-4 short:p-3"
	data-testid="sticker-settings"
>
	<div class="flex flex-wrap items-center justify-between gap-4">
		<h1 class="text-headline font-extrabold">Sticker Printer</h1>
		<a
			href={resolve('/(app)/stickers')}
			class="press inline-flex min-h-tap items-center rounded-control border-2 border-control-line bg-control px-6 text-body font-extrabold text-ink shadow-raised"
		>
			Open Sticker Maker
		</a>
	</div>

	{#if !status}
		<p class="text-body text-ink-muted">Checking sticker printer...</p>
	{:else if !status.configured}
		<Card class="flex flex-col gap-4">
			<h2 class="text-lead font-bold">Not set up</h2>
			<p class="text-body text-ink-muted">
				Set <code class="break-all">HUB_STICKER_PRINTER_URL</code> (for example,
				<code class="break-all">http://mac-studio.local:8765</code>) and optional
				<code class="break-all">HUB_STICKER_PRINTER_TOKEN</code> in the hub
				<code>.env</code>, then restart the hub.
			</p>
		</Card>
	{:else}
		<Card class="flex flex-col gap-3">
			<h2 class="text-lead font-bold">Device Status</h2>
			<p class="text-body font-extrabold" data-testid="sticker-device-badge">
				{printerBadgeLabel(status)}
			</p>
			{#if status.printer.online}
				<p class="text-body text-ink-muted">
					SN {status.printer.device_sn ?? '—'} · FW {status.printer.firmware_version ?? '—'} · Battery
					{formatBatteryLabel(status.printer.battery_percent) || '—'}
				</p>
			{/if}
		</Card>

		{#if status.settings}
			{@const s = status.settings}
			<Card class="flex flex-col gap-6">
				<div class="flex flex-col gap-3">
					<h2 class="text-lead font-bold">Clock Time Zone</h2>
					<div class="flex flex-wrap gap-3">
						{#each TIMEZONES as tz (tz)}
							<Button
								variant={s.timezone === tz ? 'primary' : 'secondary'}
								disabled={saving}
								onclick={() => save({ timezone: tz })}
							>
								{tz.replace('America/', '').replace('_', ' ')}
							</Button>
						{/each}
					</div>
				</div>

				<div class="flex flex-col gap-3">
					<h2 class="text-lead font-bold">Print Darkness</h2>
					<div class="flex flex-wrap gap-3">
						{#each DARKNESS as d (d.id)}
							<Button
								variant={s.darkness === d.id ? 'primary' : 'secondary'}
								disabled={saving}
								onclick={() => save({ darkness: d.id })}
							>
								{d.label}
							</Button>
						{/each}
					</div>
				</div>

				<div class="flex flex-col gap-3">
					<h2 class="text-lead font-bold">Speaker Volume</h2>
					<div class="flex flex-wrap gap-3">
						{#each VOLUMES as v (v)}
							<Button
								variant={s.volume === v ? 'primary' : 'secondary'}
								disabled={saving}
								onclick={() => save({ volume: v })}
							>
								{v === 0 ? 'Mute' : `${v}%`}
							</Button>
						{/each}
					</div>
				</div>

				{#if status.styles.length > 0}
					<div class="flex flex-col gap-3">
						<h2 class="text-lead font-bold">Default Voice Button Style</h2>
						<div class="flex flex-wrap gap-3">
							{#each status.styles as style (style.id)}
								<Button
									variant={s.default_style === style.id ? 'primary' : 'secondary'}
									disabled={saving}
									onclick={() => save({ default_style: style.id })}
								>
									{style.name}
								</Button>
							{/each}
						</div>
					</div>
				{/if}

				{#if status.models.length > 0}
					<div class="flex flex-col gap-3">
						<h2 class="text-lead font-bold">Local AI Model</h2>
						<div class="flex flex-wrap gap-3">
							{#each status.models as m (m.id)}
								<Button
									variant={s.model === m.id ? 'primary' : 'secondary'}
									disabled={saving}
									onclick={() => save({ model: m.id })}
								>
									{m.name}
								</Button>
							{/each}
						</div>
					</div>
				{/if}

				{#if savedMsg}
					<p class="text-body font-bold text-success" role="status">{savedMsg}</p>
				{/if}
				{#if error}
					<p class="text-body font-bold text-danger" role="alert">{error}</p>
				{/if}
			</Card>
		{/if}
	{/if}
</section>
