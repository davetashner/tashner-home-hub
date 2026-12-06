import type { FakeBehaviour } from '#lib/server/domain/ai-config.js';
import { AiError, type ChatRequest, type TextProvider } from './text.js';

/** How long the 'slow' fake takes, so tests can see a pending state. */
export const FAKE_SLOW_MS = 2_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Deterministic stand-in for the Studio (HUB_AI=fake): answers each request with its `fake`
 * value, or behaves as offline, slow or broken so fallbacks can be tested.
 */
export function fakeTextProvider(behaviour: FakeBehaviour, slowMs = FAKE_SLOW_MS): TextProvider {
	async function gate(): Promise<void> {
		if (behaviour === 'offline') throw new AiError('unavailable', 'The Studio is not answering.');
		if (behaviour === 'slow') await wait(slowMs);
	}
	return {
		async check() {
			await gate();
		},
		async chat<T>(req: ChatRequest<T>): Promise<T> {
			await gate();
			const parsed = behaviour === 'malformed' ? null : req.parse(req.fake);
			if (parsed === null) throw new AiError('malformed', 'The answer was not in the right shape.');
			return parsed;
		}
	};
}
