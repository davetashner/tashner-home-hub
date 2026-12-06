import { describe, expect, it } from 'vitest';
import { fakeTextProvider } from './fake.js';
import { AiError, openAiTextProvider, type Fetch } from './text.js';

const ep = {
	url: 'http://studio.local:8080/v1',
	key: 'sk-test',
	model: 'text-model',
	visionModel: 'vision-model'
};

/** A fake Studio: records requests and answers with `reply`. */
function studio(reply: (url: string, body: unknown) => Response | Promise<Response>) {
	const calls: { url: string; auth: string | null; body: Record<string, unknown> }[] = [];
	const doFetch: Fetch = async (url, init) => {
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		calls.push({ url, auth: new Headers(init?.headers).get('authorization'), body });
		return reply(url, body);
	};
	return { calls, doFetch };
}
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const answer = (content: string) => ok({ choices: [{ message: { content } }] });
const isOk = (raw: unknown) => ((raw as { ok?: unknown })?.ok === true ? true : null);

async function code(p: Promise<unknown>): Promise<string> {
	try {
		await p;
		return 'resolved';
	} catch (err) {
		return err instanceof AiError ? err.code : 'other';
	}
}

describe('openAiTextProvider.chat', () => {
	it('posts a chat with the key, low reasoning and the parsed answer', async () => {
		const { calls, doFetch } = studio(() => answer('```json\n{"ok":true}\n```'));
		const p = openAiTextProvider(ep, doFetch);
		await expect(p.chat({ system: 'sys', user: 'hi', parse: isOk, fake: null })).resolves.toBe(
			true
		);
		expect(calls[0].url).toBe('http://studio.local:8080/v1/chat/completions');
		expect(calls[0].auth).toBe('Bearer sk-test');
		expect(calls[0].body).toMatchObject({
			model: 'text-model',
			max_tokens: 1000,
			chat_template_kwargs: { reasoning_effort: 'low' },
			messages: [
				{ role: 'system', content: 'sys' },
				{ role: 'user', content: 'hi' }
			]
		});
	});

	it('sends a picture to the vision model', async () => {
		const { calls, doFetch } = studio(() => answer('{"ok":true}'));
		await openAiTextProvider(ep, doFetch).chat({
			user: 'what is this',
			image: { mime: 'image/png', base64: 'AAAA' },
			parse: isOk,
			fake: null
		});
		expect(calls[0].body.model).toBe('vision-model');
		expect(JSON.stringify(calls[0].body.messages)).toContain('data:image/png;base64,AAAA');
	});

	it('sends no auth header without a key', async () => {
		const { calls, doFetch } = studio(() => answer('{"ok":true}'));
		await openAiTextProvider({ ...ep, key: '' }, doFetch).chat({
			user: 'x',
			parse: isOk,
			fake: null
		});
		expect(calls[0].auth).toBeNull();
	});

	it('maps failures to typed errors', async () => {
		const run = (reply: () => Response | Promise<Response>) =>
			code(
				openAiTextProvider(ep, studio(reply).doFetch).chat({ user: 'x', parse: isOk, fake: null })
			);
		expect(await run(() => answer('{"ok":false}'))).toBe('malformed');
		expect(await run(() => answer('no json'))).toBe('malformed');
		expect(await run(() => ok({ choices: [] }))).toBe('malformed');
		expect(await run(() => new Response('nope', { status: 200 }))).toBe('malformed');
		expect(await run(() => ok({}, 401))).toBe('refused');
		expect(await run(() => ok({}, 500))).toBe('http');
		expect(
			await run(() => {
				throw new TypeError('fetch failed');
			})
		).toBe('unavailable');
		expect(
			await run(() => {
				throw new DOMException('timed out', 'TimeoutError');
			})
		).toBe('timeout');
	});

	it('refuses a picture when no vision model is set up', async () => {
		const p = openAiTextProvider({ ...ep, visionModel: null }, studio(() => answer('{}')).doFetch);
		expect(
			await code(
				p.chat({ user: 'x', image: { mime: 'image/png', base64: 'A' }, parse: isOk, fake: null })
			)
		).toBe('unavailable');
	});
});

describe('openAiTextProvider.check', () => {
	const models = (ids: string[]) => () => ok({ data: ids.map((id) => ({ id })) });

	it('passes when the model is offered', async () => {
		const { calls, doFetch } = studio(models(['text-model', 'vision-model']));
		const p = openAiTextProvider(ep, doFetch);
		await expect(p.check('text')).resolves.toBeUndefined();
		await expect(p.check('vision')).resolves.toBeUndefined();
		expect(calls[0].url).toBe('http://studio.local:8080/v1/models');
		expect(calls[0].auth).toBe('Bearer sk-test');
	});

	it('fails when the model is missing, unset, refused or unreachable', async () => {
		expect(
			await code(openAiTextProvider(ep, studio(models(['other'])).doFetch).check('text'))
		).toBe('unavailable');
		expect(
			await code(
				openAiTextProvider({ ...ep, visionModel: null }, studio(models([])).doFetch).check('vision')
			)
		).toBe('unavailable');
		expect(
			await code(openAiTextProvider(ep, studio(() => ok({}, 403)).doFetch).check('text'))
		).toBe('refused');
		expect(
			await code(
				openAiTextProvider(
					ep,
					studio(() => {
						throw new TypeError('down');
					}).doFetch
				).check('text')
			)
		).toBe('unavailable');
		expect(
			await code(openAiTextProvider(ep, studio(() => new Response('junk')).doFetch).check('text'))
		).toBe('unavailable');
	});
});

describe('fakeTextProvider', () => {
	it('answers with the fake value', async () => {
		const p = fakeTextProvider('ok');
		await expect(p.chat({ user: 'x', parse: isOk, fake: { ok: true } })).resolves.toBe(true);
		await expect(p.check('text')).resolves.toBeUndefined();
	});

	it('can be offline, broken or slow', async () => {
		expect(await code(fakeTextProvider('offline').check('text'))).toBe('unavailable');
		expect(
			await code(fakeTextProvider('malformed').chat({ user: 'x', parse: isOk, fake: { ok: true } }))
		).toBe('malformed');
		const started = Date.now();
		await fakeTextProvider('slow', 30).chat({ user: 'x', parse: isOk, fake: { ok: true } });
		expect(Date.now() - started).toBeGreaterThanOrEqual(25);
	});
});
