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
