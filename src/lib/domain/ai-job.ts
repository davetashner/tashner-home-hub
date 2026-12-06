/** What a screen may know about an AI job (hub-rv0.7.3). Safe to import on the client. */

export const AI_JOB_FINAL = ['succeeded', 'failed', 'cancelled', 'expired'] as const;

export interface AiJobView {
	id: string;
	feature: string;
	status: 'queued' | 'running' | (typeof AI_JOB_FINAL)[number];
	/** 0-1 when the model reports it, otherwise null. */
	progress: number | null;
	assetIds: string[];
	errorCode: string | null;
}

/** True once a job will not change again on its own. */
export const isFinal = (status: AiJobView['status']): boolean =>
	(AI_JOB_FINAL as readonly string[]).includes(status);

export const OUTCOME_TEXT: Record<AiJobView['status'], string> = {
	queued: 'Waiting',
	running: 'Working',
	succeeded: 'Done',
	failed: 'Failed',
	cancelled: 'Cancelled',
	expired: 'Gave up waiting'
};

const ERROR_TEXT: Record<string, string> = {
	unavailable: 'The Studio was not answering',
	timeout: 'The Studio took too long',
	refused: 'The Studio turned the request down',
	http: 'The Studio had a problem',
	malformed: 'The answer did not make sense',
	interrupted: 'The hub restarted three times while it ran',
	'no-handler': 'This helper is no longer on the hub',
	handler: 'The hub had a problem with the answer',
	expired: 'Nobody was waiting any more'
};

/** Plain words for an error code; unknown codes are shown as they are. */
export const errorText = (code: string | null): string =>
	code === null ? '' : (ERROR_TEXT[code] ?? code);

/** "0.6 s", "42 s", "12 min". Null (never ran) is an empty string. */
export function durationText(ms: number | null): string {
	if (ms === null || ms < 0) return '';
	if (ms < 10_000) return `${(ms / 1000).toFixed(1)} s`;
	if (ms < 120_000) return `${Math.round(ms / 1000)} s`;
	return `${Math.round(ms / 60_000)} min`;
}

/** "Writing" for a known helper id, else the id with dashes as spaces. */
export function featureLabel(id: string, labels: Record<string, string>): string {
	return labels[id] ?? id.replace(/-/g, ' ');
}
