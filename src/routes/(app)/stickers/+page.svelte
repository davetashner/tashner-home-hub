<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import { errorMessage, safeFetch } from '#lib/domain/api-error.js';
	import {
		QUICK_IDEAS,
		printerBadgeLabel,
		type StickerCharacter,
		type StickerItem,
		type StickerStatusPayload
	} from '#lib/domain/stickers.js';
	import { printDrawingAsSticker } from '#lib/domain/drawing-sticker.js';

	interface HubDrawingOption {
		key: string;
		src: string;
		authorName: string;
		kind: 'Board' | 'Saved';
	}

	const POLL_MS = 8_000;

	let status = $state<StickerStatusPayload | null>(null);
	let stickers = $state<StickerItem[]>([]);
	let characters = $state<StickerCharacter[]>([]);
	let prompt = $state('');
	let selectedStyle = $state('coloring');
	let thermalView = $state(true);
	let busy = $state(false);
	let printingId = $state<string | null>(null);
	let recording = $state(false);
	let transcribing = $state(false);
	let activeSticker = $state<StickerItem | null>(null);
	let notice = $state('');
	let error = $state('');
	let pickingDrawing = $state(false);
	let hubDrawings = $state<HubDrawingOption[] | null>(null);
	let addingCharacter = $state(false);
	let charName = $state('');
	let charDescription = $state('');
	let charRemoveBg = $state(true);
	let charPreviewUrl = $state('');
	let charSaving = $state(false);
	let charCacheBust = $state(0);
	let recorder: MediaRecorder | null = null;
	let audioChunks: Blob[] = [];

	const badge = $derived(status ? printerBadgeLabel(status) : 'Checking...');
	const printerReady = $derived(
		status?.configured === true && status.reachable && status.printer.online
	);
	const styles = $derived(status?.styles ?? []);
	const imgKind = $derived(thermalView ? 'thermal.png' : 'image.png');

	async function refresh() {
		const res = await safeFetch('/api/stickers');
		if (!res.ok) return;
		const data = (await res.json().catch(() => null)) as
			(StickerStatusPayload & { stickers?: StickerItem[]; characters?: StickerCharacter[] }) | null;
		if (!data) return;
		status = data;
		stickers = Array.isArray(data.stickers) ? data.stickers : [];
		characters = Array.isArray(data.characters) ? data.characters : [];
		if (data.settings?.default_style && !styles.some((s) => s.id === selectedStyle)) {
			selectedStyle = data.settings.default_style;
		}
	}

	onMount(() => {
		void refresh();
		const timer = setInterval(() => {
			if (document.visibilityState === 'visible') void refresh();
		}, POLL_MS);
		return () => {
			clearInterval(timer);
			if (recorder && recorder.state !== 'inactive') recorder.stop();
		};
	});

	async function makeSticker(autoPrint: boolean, overridePrompt?: string) {
		const text = (overridePrompt ?? prompt).trim();
		if (!text || busy) return;
		busy = true;
		error = '';
		notice = autoPrint ? `Drawing "${text}"...` : `Creating preview for "${text}"...`;
		const res = await safeFetch('/api/stickers/generate', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ prompt: text, style: selectedStyle, print: autoPrint })
		});
		busy = false;
		if (!res.ok) {
			notice = '';
			error = await errorMessage(res);
			return;
		}
		const body = (await res.json()) as {
			sticker?: StickerItem;
			print?: { ok?: boolean; mode?: string } | null;
		};
		if (body.sticker) {
			stickers = [body.sticker, ...stickers.filter((s) => s.id !== body.sticker!.id)];
			activeSticker = body.sticker;
			prompt = '';
			notice = body.print?.ok
				? body.print.mode === 'queued'
					? `Queued "${body.sticker.prompt}"! Tap the AI button on the printer to print.`
					: `Sent "${body.sticker.prompt}" to the sticker printer!`
				: `Ready! Tap Print to print "${body.sticker.prompt}".`;
		}
		void refresh();
	}

	async function printOne(item: StickerItem) {
		if (printingId) return;
		printingId = item.id;
		error = '';
		notice = `Printing "${item.prompt}"...`;
		const res = await safeFetch(`/api/stickers/${encodeURIComponent(item.id)}/print`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: '{}'
		});
		printingId = null;
		if (!res.ok) {
			notice = '';
			error = await errorMessage(res);
			return;
		}
		const body = (await res.json().catch(() => ({}))) as { mode?: string };
		notice =
			body.mode === 'queued'
				? `Queued "${item.prompt}"! Tap the AI button on the printer to print.`
				: `Printed "${item.prompt}"!`;
		void refresh();
	}

	async function removeOne(item: StickerItem) {
		error = '';
		const res = await safeFetch(`/api/stickers/${encodeURIComponent(item.id)}`, {
			method: 'DELETE'
		});
		if (!res.ok) {
			error = await errorMessage(res);
			return;
		}
		stickers = stickers.filter((s) => s.id !== item.id);
		if (activeSticker?.id === item.id) activeSticker = null;
	}

	async function toggleVoice() {
		error = '';
		if (recording && recorder) {
			recorder.stop();
			return;
		}
		if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
			error = 'Microphone is not available on this screen.';
			return;
		}
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			audioChunks = [];
			recorder = new MediaRecorder(stream);
			recorder.ondataavailable = (ev) => {
				if (ev.data.size > 0) audioChunks.push(ev.data);
			};
			recorder.onstop = async () => {
				recording = false;
				stream.getTracks().forEach((t) => t.stop());
				const blob = new Blob(audioChunks, { type: recorder?.mimeType || 'audio/webm' });
				if (blob.size === 0) return;
				transcribing = true;
				notice = 'Listening to what you said...';
				const res = await safeFetch('/api/stickers/transcribe', {
					method: 'POST',
					headers: { 'content-type': blob.type || 'audio/webm' },
					body: blob
				});
				transcribing = false;
				if (!res.ok) {
					notice = '';
					error = await errorMessage(res);
					return;
				}
				const data = (await res.json()) as { text?: string };
				if (data.text?.trim()) {
					prompt = data.text.trim();
					notice = `Heard: "${prompt}"`;
				} else {
					notice = 'Did not catch words — try again!';
				}
			};
			recording = true;
			notice = 'Listening... tap Stop when done!';
			recorder.start();
		} catch {
			recording = false;
			error = 'Could not access microphone.';
		}
	}

	async function onFilePick(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || busy) return;
		busy = true;
		error = '';
		notice = 'Turning picture into a sticker...';
		const dataUrl = await new Promise<string>((resolveUrl, rejectUrl) => {
			const reader = new FileReader();
			reader.onload = () => resolveUrl(String(reader.result ?? ''));
			reader.onerror = () => rejectUrl(new Error('read failed'));
			reader.readAsDataURL(file);
		}).catch(() => '');
		if (!dataUrl) {
			busy = false;
			error = 'Could not read that picture.';
			return;
		}
		const res = await safeFetch('/api/stickers/upload', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				image_base64: dataUrl,
				caption: file.name.replace(/\.[^.]+$/, '') || 'Photo Sticker',
				dither: 'atkinson',
				source: 'photo',
				print: false
			})
		});
		busy = false;
		if (!res.ok) {
			notice = '';
			error = await errorMessage(res);
			return;
		}
		const body = (await res.json()) as { sticker?: StickerItem };
		if (body.sticker) {
			stickers = [body.sticker, ...stickers];
			activeSticker = body.sticker;
			notice = 'Sticker ready! Tap Print to print it.';
		}
	}

	async function toggleDrawingPicker() {
		pickingDrawing = !pickingDrawing;
		if (!pickingDrawing) return;
		hubDrawings = null;
		const [notesRes, savedRes] = await Promise.all([
			safeFetch('/api/notes'),
			safeFetch('/api/drawings')
		]);
		const items: HubDrawingOption[] = [];
		if (notesRes.ok) {
			const notes = (await notesRes.json().catch(() => [])) as Array<{
				id: string;
				authorName: string;
				imageUrl: string | null;
			}>;
			for (const n of notes) {
				if (n.imageUrl) {
					items.push({
						key: `note-${n.id}`,
						src: n.imageUrl,
						authorName: n.authorName,
						kind: 'Board'
					});
				}
			}
		}
		if (savedRes.ok) {
			const savedList = (await savedRes.json().catch(() => [])) as Array<{
				id: string;
				memberName: string;
				thumb: string;
			}>;
			for (const s of savedList) {
				if (s.thumb) {
					items.push({
						key: `saved-${s.id}`,
						src: s.thumb,
						authorName: s.memberName,
						kind: 'Saved'
					});
				}
			}
		}
		hubDrawings = items;
	}

	async function pickHubDrawing(item: HubDrawingOption, autoPrint: boolean) {
		if (busy) return;
		busy = true;
		error = '';
		notice = autoPrint
			? `Printing ${item.authorName}'s drawing...`
			: `Turning ${item.authorName}'s drawing into a sticker...`;
		const res = await printDrawingAsSticker(item.src, {
			authorName: item.authorName,
			print: autoPrint
		});
		busy = false;
		if (!res.ok) {
			notice = '';
			error = res.message;
			return;
		}
		if (res.sticker) {
			stickers = [res.sticker, ...stickers.filter((s) => s.id !== res.sticker!.id)];
			activeSticker = res.sticker;
		}
		pickingDrawing = false;
		notice = res.message;
		void refresh();
	}

	function insertCharacterName(name: string) {
		const trimmed = prompt.trim();
		prompt = trimmed ? `${trimmed} ${name} ` : `${name} `;
	}

	async function fileToResizedDataUrl(file: File, maxDim = 1200): Promise<string> {
		const rawUrl = await new Promise<string>((resolveUrl, rejectUrl) => {
			const reader = new FileReader();
			reader.onload = () => resolveUrl(String(reader.result ?? ''));
			reader.onerror = () => rejectUrl(new Error('read failed'));
			reader.readAsDataURL(file);
		});
		if (typeof document === 'undefined') return rawUrl;
		return new Promise<string>((resolveOut) => {
			const img = new Image();
			img.onload = () => {
				const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
				const w = Math.max(1, Math.round(img.width * scale));
				const h = Math.max(1, Math.round(img.height * scale));
				const canvas = document.createElement('canvas');
				canvas.width = w;
				canvas.height = h;
				const ctx = canvas.getContext('2d');
				if (!ctx) {
					resolveOut(rawUrl);
					return;
				}
				ctx.drawImage(img, 0, 0, w, h);
				resolveOut(canvas.toDataURL('image/jpeg', 0.9));
			};
			img.onerror = () => resolveOut(rawUrl);
			img.src = rawUrl;
		});
	}

	async function onCharacterPhotoPick(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		error = '';
		try {
			charPreviewUrl = await fileToResizedDataUrl(file, 1200);
			if (!charName.trim()) {
				const guess = file.name
					.replace(/\.[^.]+$/, '')
					.replace(/[_-]+/g, ' ')
					.trim();
				if (guess && !/^(img|dsc|pxl|image|photo)\s*\d*/i.test(guess)) {
					charName = guess.slice(0, 48);
				}
			}
		} catch {
			error = 'Could not read that photo.';
		}
	}

	async function saveCharacter() {
		const cleanName = charName.trim();
		if (!cleanName || !charPreviewUrl || charSaving) return;
		charSaving = true;
		error = '';
		notice = `Saving character "${cleanName}"...`;
		const res = await safeFetch('/api/stickers/characters', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				name: cleanName,
				description: charDescription.trim(),
				image_base64: charPreviewUrl,
				remove_background: charRemoveBg
			})
		});
		charSaving = false;
		if (!res.ok) {
			notice = '';
			error = await errorMessage(res);
			return;
		}
		const body = (await res.json().catch(() => ({}))) as {
			character?: StickerCharacter;
			masked?: boolean;
		};
		if (body.character) {
			characters = [...characters.filter((c) => c.id !== body.character!.id), body.character];
			charCacheBust = Date.now();
		}
		charName = '';
		charDescription = '';
		charPreviewUrl = '';
		addingCharacter = false;
		notice = `Saved character "${cleanName}"! Say or type "${cleanName}" in any sticker idea.`;
		void refresh();
	}

	async function removeCharacter(ch: StickerCharacter) {
		error = '';
		const res = await safeFetch(`/api/stickers/characters/${encodeURIComponent(ch.id)}`, {
			method: 'DELETE'
		});
		if (!res.ok) {
			error = await errorMessage(res);
			return;
		}
		characters = characters.filter((c) => c.id !== ch.id);
		notice = `Removed character "${ch.name}".`;
	}
</script>

<svelte:head><title>Stickers · Home Hub</title></svelte:head>

<section
	class="mx-auto flex w-full max-w-7xl flex-col gap-6 p-8 max-sm:p-3 short:gap-4 short:p-3"
	data-testid="stickers-page"
>
	<div class="flex flex-wrap items-center justify-between gap-4">
		<div class="flex flex-wrap items-center gap-4">
			<h1 class="text-headline leading-none font-extrabold">Stickers</h1>
			<span
				data-testid="sticker-status-pill"
				class="inline-flex min-h-tap items-center rounded-card px-5 text-body font-extrabold {printerReady
					? 'bg-success-soft text-success'
					: 'bg-surface-sunken text-ink-muted'}"
			>
				{badge}
			</span>
		</div>
		<div class="flex flex-wrap items-center gap-3">
			<Button
				variant="secondary"
				onclick={() => (thermalView = !thermalView)}
				data-testid="sticker-view-toggle"
			>
				{thermalView ? 'Thermal View' : 'Smooth View'}
			</Button>
			{#if page.data.adult === true}
				<a
					href={resolve('/(app)/settings/stickers')}
					class="press inline-flex min-h-tap items-center rounded-control border-2 border-control-line bg-control px-6 text-body font-extrabold text-ink shadow-raised"
				>
					Printer Settings
				</a>
			{/if}
		</div>
	</div>

	{#if status && !status.configured}
		<Card class="flex flex-col gap-4" data-testid="stickers-not-configured">
			<p class="text-lead font-extrabold">Sticker printer is not connected yet</p>
			<p class="text-body text-ink-muted">
				Set <code>HUB_STICKER_PRINTER_URL</code> in the hub environment to point to your local sticker
				server, then restart the hub.
			</p>
		</Card>
	{:else}
		<Card class="flex flex-col gap-6" data-testid="sticker-creator">
			<div class="flex flex-wrap items-stretch gap-3">
				<input
					type="text"
					bind:value={prompt}
					placeholder="What sticker should we make? (e.g. unicorn on a skateboard)"
					aria-label="Sticker idea"
					data-testid="sticker-prompt"
					disabled={busy}
					onkeydown={(e) => {
						if (e.key === 'Enter') void makeSticker(printerReady);
					}}
					class="min-h-tap-kid min-w-0 flex-1 rounded-card border-2 border-control-line bg-surface px-6 text-lead font-bold text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
				/>
				<Button
					variant={recording ? 'danger' : 'secondary'}
					size="kid"
					onclick={toggleVoice}
					disabled={busy || transcribing}
					data-testid="sticker-voice"
				>
					{recording ? 'Stop' : transcribing ? 'Listening...' : '🎤 Talk'}
				</Button>
			</div>

			{#if styles.length > 0}
				<div class="flex flex-wrap gap-3" role="group" aria-label="Sticker style">
					{#each styles as style (style.id)}
						<button
							type="button"
							onclick={() => (selectedStyle = style.id)}
							aria-pressed={selectedStyle === style.id}
							class="press min-h-tap rounded-control border-2 px-5 text-body font-extrabold transition-transform duration-75 active:scale-95 {selectedStyle ===
							style.id
								? 'border-accent bg-accent-soft text-ink'
								: 'border-control-line bg-control text-ink'}"
						>
							{style.name}
						</button>
					{/each}
				</div>
			{/if}

			<div class="flex flex-wrap gap-4">
				<Button
					size="kid"
					onclick={() => makeSticker(true)}
					disabled={busy || !prompt.trim()}
					data-testid="sticker-make-print"
				>
					{busy ? 'Drawing...' : printerReady ? 'Make & Print!' : 'Make Sticker!'}
				</Button>
				{#if printerReady}
					<Button
						variant="secondary"
						size="kid"
						onclick={() => makeSticker(false)}
						disabled={busy || !prompt.trim()}
						data-testid="sticker-make-preview"
					>
						Preview First
					</Button>
				{/if}
				<Button
					variant={pickingDrawing ? 'primary' : 'secondary'}
					size="kid"
					disabled={busy}
					onclick={() => void toggleDrawingPicker()}
					data-testid="sticker-from-drawing"
				>
					🎨 From Drawing
				</Button>
				<label
					class="press inline-flex min-h-tap-kid cursor-pointer items-center justify-center gap-3 rounded-card border-2 border-control-line bg-control px-8 text-title font-extrabold text-ink shadow-raised"
				>
					<span>📷 Photo</span>
					<input type="file" accept="image/*" class="sr-only" onchange={onFilePick} />
				</label>
			</div>

			{#if pickingDrawing}
				<div
					class="flex flex-col gap-3 rounded-card border-2 border-line bg-surface-sunken p-4"
					data-testid="sticker-drawing-picker"
				>
					<div class="flex items-center justify-between gap-3">
						<p class="text-body font-extrabold text-ink">Pick a drawing to turn into a sticker</p>
						<Button variant="ghost" onclick={() => (pickingDrawing = false)}>Close</Button>
					</div>
					{#if hubDrawings === null}
						<p class="text-body text-ink-muted">Loading drawings...</p>
					{:else if hubDrawings.length === 0}
						<p class="text-body text-ink-muted" data-testid="sticker-drawing-empty">
							No drawings on the hub yet. Draw something on the Home board first!
						</p>
					{:else}
						<ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
							{#each hubDrawings as item (item.key)}
								<li class="flex flex-col gap-2 rounded-control border-2 border-line bg-surface p-2">
									<img
										src={item.src}
										alt="Drawing by {item.authorName}"
										class="aspect-video w-full rounded-chip bg-draw-paper object-contain"
									/>
									<div class="flex items-center justify-between gap-2 px-1">
										<span class="truncate text-caption font-extrabold text-ink">
											{item.authorName}
										</span>
										<span class="text-caption text-ink-muted">{item.kind}</span>
									</div>
									<div class="flex gap-2">
										<Button
											class="flex-1"
											disabled={busy}
											onclick={() => void pickHubDrawing(item, printerReady)}
											data-testid="sticker-pick-drawing"
										>
											{printerReady ? 'Print' : 'Use'}
										</Button>
										{#if printerReady}
											<Button
												variant="secondary"
												disabled={busy}
												onclick={() => void pickHubDrawing(item, false)}
												data-testid="sticker-preview-drawing"
											>
												Preview
											</Button>
										{/if}
									</div>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/if}

			<div class="flex flex-col gap-3" data-testid="sticker-characters-section">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="text-body font-extrabold text-ink-muted">
						Characters ({characters.length}) — tap one to add to your idea!
					</p>
					<Button
						variant={addingCharacter ? 'primary' : 'secondary'}
						onclick={() => (addingCharacter = !addingCharacter)}
						data-testid="sticker-add-character-toggle"
					>
						{addingCharacter ? 'Close' : '+ Add Character'}
					</Button>
				</div>

				{#if addingCharacter}
					<div
						class="flex flex-col gap-4 rounded-card border-2 border-line bg-surface-sunken p-4"
						data-testid="sticker-add-character-form"
					>
						<p class="text-body font-extrabold text-ink">
							Teach the printer a new character from a photo
						</p>
						<div class="flex flex-wrap items-start gap-4">
							<label
								class="press flex size-28 shrink-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-card border-2 border-dashed border-control-line bg-draw-paper text-center text-caption font-extrabold text-ink-muted"
								data-testid="sticker-character-photo-label"
							>
								{#if charPreviewUrl}
									<img
										src={charPreviewUrl}
										alt="Character preview"
										class="size-full object-contain"
									/>
								{:else}
									<span>📷</span>
									<span>Pick Photo</span>
								{/if}
								<input
									type="file"
									accept="image/*"
									class="sr-only"
									onchange={onCharacterPhotoPick}
									data-testid="sticker-character-photo-input"
								/>
							</label>
							<div class="flex min-w-0 flex-1 flex-col gap-3">
								<input
									type="text"
									bind:value={charName}
									maxlength={48}
									placeholder="Character name (e.g. Sparky)"
									aria-label="Character name"
									disabled={charSaving}
									data-testid="sticker-character-name"
									class="min-h-tap w-full rounded-control border-2 border-control-line bg-surface px-4 text-body font-bold text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
								/>
								<input
									type="text"
									bind:value={charDescription}
									maxlength={240}
									placeholder="Short description, optional (e.g. green clay snowman with orange fingers)"
									aria-label="Character description"
									disabled={charSaving}
									data-testid="sticker-character-description"
									class="min-h-tap w-full rounded-control border-2 border-control-line bg-surface px-4 text-body font-bold text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
								/>
								<label class="inline-flex items-center gap-2 text-body font-bold text-ink">
									<input
										type="checkbox"
										bind:checked={charRemoveBg}
										disabled={charSaving}
										class="size-5 accent-accent"
									/>
									<span>Remove photo background automatically</span>
								</label>
								<div class="flex flex-wrap gap-3">
									<Button
										onclick={saveCharacter}
										disabled={charSaving || !charName.trim() || !charPreviewUrl}
										data-testid="sticker-character-save"
									>
										{charSaving ? 'Saving...' : 'Save Character'}
									</Button>
									<Button
										variant="secondary"
										disabled={charSaving}
										onclick={() => {
											addingCharacter = false;
											charName = '';
											charDescription = '';
											charPreviewUrl = '';
										}}
									>
										Cancel
									</Button>
								</div>
							</div>
						</div>
					</div>
				{/if}

				{#if characters.length > 0}
					<ul class="flex flex-wrap gap-3" data-testid="sticker-character-list">
						{#each characters as ch (ch.id)}
							<li
								class="flex items-center gap-2 rounded-control border-2 border-control-line bg-control p-1.5 pr-3 shadow-raised"
							>
								<button
									type="button"
									onclick={() => insertCharacterName(ch.name)}
									class="press flex items-center gap-2 text-left"
								>
									<img
										src={`/api/stickers/characters/${encodeURIComponent(ch.id)}/image.png${charCacheBust ? `?t=${charCacheBust}` : ''}`}
										alt={ch.name}
										loading="lazy"
										class="size-10 rounded-control border border-line bg-draw-paper object-contain"
									/>
									<span class="text-body font-extrabold text-ink">{ch.name}</span>
								</button>
								{#if page.data.adult === true}
									<button
										type="button"
										aria-label={`Remove ${ch.name}`}
										onclick={() => void removeCharacter(ch)}
										class="ml-1 inline-flex size-7 items-center justify-center rounded-control text-caption font-extrabold text-ink-muted hover:bg-surface-sunken hover:text-danger"
									>
										×
									</button>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			<div class="flex flex-col gap-3">
				<p class="text-body font-extrabold text-ink-muted">Quick ideas — tap one!</p>
				<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
					{#each QUICK_IDEAS as idea (idea.label)}
						<button
							type="button"
							disabled={busy}
							onclick={() => void makeSticker(false, idea.prompt)}
							class="press flex min-h-tap items-center justify-center gap-2 rounded-control border-2 border-control-line bg-control px-4 text-body font-extrabold text-ink shadow-raised transition-transform duration-75 active:scale-95"
						>
							<span aria-hidden="true">{idea.emoji}</span>
							<span>{idea.label}</span>
						</button>
					{/each}
				</div>
			</div>

			{#if notice}
				<p class="text-lead font-bold text-ink" role="status">{notice}</p>
			{/if}
			{#if error}
				<p class="text-lead font-bold text-danger" role="alert">{error}</p>
			{/if}
		</Card>

		{#if activeSticker}
			<Card class="flex flex-wrap items-center gap-6" data-testid="sticker-preview-card">
				<img
					src={`/api/stickers/${encodeURIComponent(activeSticker.id)}/${imgKind}`}
					alt={activeSticker.prompt}
					class="size-48 rounded-card border-2 border-line bg-draw-paper object-contain"
				/>
				<div class="flex min-w-0 flex-1 flex-col gap-4">
					<p class="text-title font-extrabold text-ink">{activeSticker.prompt}</p>
					<div class="flex flex-wrap gap-4">
						<Button
							size="kid"
							onclick={() => activeSticker && void printOne(activeSticker)}
							disabled={!printerReady || printingId !== null}
							data-testid="sticker-print-active"
						>
							{printingId === activeSticker.id ? 'Printing...' : '🖨️ Print Sticker!'}
						</Button>
						{#if page.data.adult === true}
							<Button
								variant="danger"
								onclick={() => activeSticker && void removeOne(activeSticker)}
							>
								Delete
							</Button>
						{/if}
					</div>
				</div>
			</Card>
		{/if}

		<div class="flex flex-col gap-4">
			<h2 class="text-title font-extrabold">Sticker Book ({stickers.length})</h2>
			{#if stickers.length === 0}
				<p class="text-body text-ink-muted">
					No stickers yet! Speak into the printer or type an idea above to make your first one.
				</p>
			{:else}
				<ul class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" data-testid="sticker-grid">
					{#each stickers as item (item.id)}
						<li>
							<button
								type="button"
								onclick={() => (activeSticker = item)}
								class="press flex w-full flex-col overflow-hidden rounded-card border-2 bg-surface-raised text-left shadow-raised transition-transform duration-75 active:scale-95 {activeSticker?.id ===
								item.id
									? 'border-accent'
									: 'border-line'}"
							>
								<span class="block aspect-square w-full bg-draw-paper p-2">
									<img
										src={`/api/stickers/${encodeURIComponent(item.id)}/${imgKind}`}
										alt={item.prompt}
										loading="lazy"
										class="size-full object-contain"
									/>
								</span>
								<span class="truncate p-3 text-body font-extrabold text-ink">{item.prompt}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</section>
