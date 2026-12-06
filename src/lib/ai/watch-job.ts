/**
 * `watchJob(id)`: a store that follows one AI job (hub-rv0.7.3). It loads the job, follows the
 * `ai` SSE topic, and loads it again whenever the stream (re)opens, so a reload or a dropped
 * connection never leaves a screen stuck on "Working on it...". It stops once the job is final.
 */
import { readable, type Readable } from 'svelte/store';
import { isFinal, type AiJobView } from '#lib/domain/ai-job.js';
import { createLiveChannel, type SourceLike } from '#lib/domain/live-events.js';

export interface WatchJobDeps {
	fetch?: (url: string) => Promise<Response>;
	createSource?: (url: string) => SourceLike;
}

export type WatchedJob = AiJobView | { id: string; status: 'missing' } | null;

/** Merges an SSE frame into what we know. Frames carry only status, progress and asset ids. */
export function applyFrame(
	current: AiJobView | null,
	data: Record<string, string>
): AiJobView | null {
	if (!current || data.id !== current.id || !data.status) return current;
	const progress =
		data.progress === '' || data.progress === undefined ? null : Number(data.progress);
	return {
		...current,
		status: data.status as AiJobView['status'],
		progress: Number.isFinite(progress) ? progress : null,
		assetIds: data.assetIds ? data.assetIds.split(',') : []
	};
}

export function watchJob(id: string, deps: WatchJobDeps = {}): Readable<WatchedJob> {
	const doFetch = deps.fetch ?? ((url: string) => fetch(url));
	const createSource = deps.createSource ?? ((url: string) => new EventSource(url));
	return readable<WatchedJob>(null, (set) => {
		let current: AiJobView | null = null;
		let stopped = false;
		const channel = createLiveChannel({
			url: '/api/events',
			topics: ['ai'],
			create: createSource,
			onEvent: (_topic, data) => update(applyFrame(current, data)),
			onOpen: () => void load()
		});
		function update(next: AiJobView | null) {
			if (stopped || !next) return;
			current = next;
			set(next);
			if (isFinal(next.status)) finish();
		}
		function finish() {
			stopped = true;
			channel.stop();
		}
		async function load() {
			try {
				const res = await doFetch(`/api/ai/jobs/${encodeURIComponent(id)}`);
				if (res.status === 404) {
					if (!stopped) set({ id, status: 'missing' });
					finish();
					return;
				}
				if (res.ok) update((await res.json()) as AiJobView);
			} catch {
				// Offline: the channel reconnects and loads again.
			}
		}
		void load();
		channel.start();
		return finish;
	});
}
