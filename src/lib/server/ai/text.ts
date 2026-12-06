import { CHECK_TIMEOUT_MS, extractJson, type TextEndpoint } from '#lib/server/domain/ai-config.js';

export type AiErrorCode = 'unavailable' | 'timeout' | 'refused' | 'http' | 'malformed';

/** A typed failure: features show their non-AI fallback instead of an error. */
export class AiError extends Error {
	constructor(
		readonly code: AiErrorCode,
		message: string
	) {
		super(message);
		this.name = 'AiError';
	}
}

export interface ChatRequest<T> {
	system?: string;
	user: string;
	/** A picture to read. Uses the vision model. */
	image?: { mime: string; base64: string };
	/** Checks the model's JSON. Returns null when it is not what was asked for. */
	parse: (raw: unknown) => T | null;
	/** What the fake provider answers (tests and dev). */
	fake: unknown;
	maxTokens?: number;
	timeoutMs?: number;
}

export interface TextProvider {
	chat<T>(req: ChatRequest<T>): Promise<T>;
	/** Resolves when the model behind this modality answers; throws an AiError otherwise. */
	check(modality: 'text' | 'vision'): Promise<void>;
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_TOKENS = 1000;

function toAiError(err: unknown): AiError {
	if (err instanceof AiError) return err;
	const name = (err as { name?: string } | null)?.name;
	if (name === 'TimeoutError' || name === 'AbortError') {
		return new AiError('timeout', 'The Studio took too long to answer.');
	}
	return new AiError('unavailable', 'The Studio is not answering.');
}

function httpError(status: number): AiError {
	if (status === 401 || status === 403) {
		return new AiError('refused', 'The Studio refused the key (check HUB_AI_TEXT_KEY).');
	}
	return new AiError('http', `The Studio answered HTTP ${status}.`);
}

/** The OpenAI-compatible text endpoint (llama-swap on the Studio). */
export function openAiTextProvider(ep: TextEndpoint, doFetch: Fetch = fetch): TextProvider {
	const headers = (json: boolean): Record<string, string> => ({
		...(ep.key ? { authorization: `Bearer ${ep.key}` } : {}),
		...(json ? { 'content-type': 'application/json' } : {})
	});

	async function modelIds(): Promise<string[]> {
		let res: Response;
		try {
			res = await doFetch(`${ep.url}/models`, {
				headers: headers(false),
				signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
			});
		} catch (err) {
			throw toAiError(err);
		}
		if (!res.ok) throw httpError(res.status);
		const body = (await res.json().catch(() => null)) as { data?: { id?: unknown }[] } | null;
		return (body?.data ?? []).map((m) => String(m.id));
	}

	return {
		async check(modality) {
			const model = modality === 'vision' ? ep.visionModel : ep.model;
			if (!model) throw new AiError('unavailable', 'No picture-reading model is set up yet.');
			const ids = await modelIds();
			if (!ids.includes(model)) {
				throw new AiError('unavailable', `The Studio does not offer the model "${model}".`);
			}
		},

		async chat<T>(req: ChatRequest<T>): Promise<T> {
			const model = req.image ? ep.visionModel : ep.model;
			if (!model) throw new AiError('unavailable', 'No picture-reading model is set up yet.');
			const userContent = req.image
				? [
						{ type: 'text', text: req.user },
						{
							type: 'image_url',
							image_url: { url: `data:${req.image.mime};base64,${req.image.base64}` }
						}
					]
				: req.user;
			const body = {
				model,
				max_tokens: req.maxTokens ?? DEFAULT_MAX_TOKENS,
				// GLM defaults to long reasoning; low keeps family requests quick (studio-endpoints.md).
				chat_template_kwargs: { reasoning_effort: 'low' },
				messages: [
					...(req.system ? [{ role: 'system', content: req.system }] : []),
					{ role: 'user', content: userContent }
				]
			};
			let res: Response;
			try {
				res = await doFetch(`${ep.url}/chat/completions`, {
					method: 'POST',
					headers: headers(true),
					body: JSON.stringify(body),
					signal: AbortSignal.timeout(req.timeoutMs ?? DEFAULT_TIMEOUT_MS)
				});
			} catch (err) {
				throw toAiError(err);
			}
			if (!res.ok) throw httpError(res.status);
			const reply = (await res.json().catch(() => null)) as {
				choices?: { message?: { content?: unknown } }[];
			} | null;
			const content = reply?.choices?.[0]?.message?.content;
			const parsed = typeof content === 'string' ? req.parse(extractJson(content)) : null;
			if (parsed === null) throw new AiError('malformed', 'The answer was not in the right shape.');
			return parsed;
		}
	};
}
