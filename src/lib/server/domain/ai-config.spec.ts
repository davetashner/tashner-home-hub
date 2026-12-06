import { describe, expect, it } from 'vitest';
import {
	applyAiSettingsPatch,
	CHECK_HEALTHY_MS,
	CHECK_MAX_MS,
	DEFAULT_AI_SETTINGS,
	extractJson,
	isFeatureOn,
	isIpLiteral,
	isLocalHostname,
	isPrivateAddress,
	nextCheckDelay,
	parseAiConfig,
	parseAiSettings
} from './ai-config.js';

const text = {
	HUB_AI_TEXT_URL: 'http://studio.local:8080/v1/',
	HUB_AI_TEXT_KEY: ' sk-test ',
	HUB_AI_TEXT_MODEL: 'test-model'
};

describe('parseAiConfig', () => {
	it('is off with no problems when nothing is set', () => {
		expect(parseAiConfig({})).toEqual({ mode: 'off', text: null, fake: 'ok', problems: [] });
	});

	it('turns on with a text endpoint, trimming values and the trailing slash', () => {
		expect(parseAiConfig(text)).toEqual({
			mode: 'on',
			text: {
				url: 'http://studio.local:8080/v1',
				key: 'sk-test',
				model: 'test-model',
				visionModel: null
			},
			fake: 'ok',
			problems: []
		});
	});

	it('reads the vision model and an empty key', () => {
		const c = parseAiConfig({ ...text, HUB_AI_TEXT_KEY: '', HUB_AI_VISION_MODEL: 'vis' });
		expect(c.text).toMatchObject({ key: '', visionModel: 'vis' });
	});

	it('HUB_AI=off wins over a configured endpoint', () => {
		expect(parseAiConfig({ ...text, HUB_AI: 'OFF' }).mode).toBe('off');
	});

	it('HUB_AI=fake uses the fake provider with a chosen behaviour', () => {
		expect(parseAiConfig({ HUB_AI: 'fake', HUB_AI_FAKE: 'slow' })).toMatchObject({
			mode: 'fake',
			fake: 'slow'
		});
		expect(parseAiConfig({ HUB_AI: 'fake', HUB_AI_FAKE: 'weird' }).fake).toBe('ok');
	});

	it('reports a bad URL, a non-http scheme and a missing model', () => {
		expect(parseAiConfig({ ...text, HUB_AI_TEXT_URL: 'not a url' })).toMatchObject({
			mode: 'off',
			problems: ['HUB_AI_TEXT_URL is not a valid address.']
		});
		expect(parseAiConfig({ ...text, HUB_AI_TEXT_URL: 'ftp://x.local/v1' }).problems[0]).toMatch(
			/http/
		);
		expect(parseAiConfig({ ...text, HUB_AI_TEXT_MODEL: ' ' }).problems[0]).toMatch(/MODEL/);
	});
});

describe('addresses inside the house', () => {
	it.each([
		'127.0.0.1',
		'10.1.2.3',
		'172.16.0.1',
		'172.31.255.255',
		'192.168.0.60',
		'169.254.1.1',
		'::1',
		'[::1]',
		'fd12:3456::1',
		'fc00::1',
		'fe80::1',
		'::ffff:192.168.1.5'
	])('%s is private', (ip) => expect(isPrivateAddress(ip)).toBe(true));

	it.each([
		'8.8.8.8',
		'172.32.0.1',
		'172.15.0.1',
		'192.169.0.1',
		'2001:4860::8888',
		'::ffff:8.8.8.8',
		'example.com',
		'300.1.1.1'
	])('%s is not private', (ip) => expect(isPrivateAddress(ip)).toBe(false));

	it('tells IP literals from names', () => {
		expect(isIpLiteral('192.168.0.1')).toBe(true);
		expect(isIpLiteral('[fd00::1]')).toBe(true);
		expect(isIpLiteral('studio.local')).toBe(false);
	});

	it('knows home-network-only names', () => {
		expect(isLocalHostname('localhost')).toBe(true);
		expect(isLocalHostname('Studio.LOCAL.')).toBe(true);
		expect(isLocalHostname('studio.home.arpa')).toBe(true);
		expect(isLocalHostname('studio.example.com')).toBe(false);
	});
});

describe('nextCheckDelay', () => {
	it('checks every minute while healthy and backs off to five minutes while down', () => {
		expect(nextCheckDelay(0)).toBe(CHECK_HEALTHY_MS);
		expect(nextCheckDelay(1)).toBe(60_000);
		expect(nextCheckDelay(2)).toBe(120_000);
		expect(nextCheckDelay(3)).toBe(240_000);
		expect(nextCheckDelay(4)).toBe(CHECK_MAX_MS);
		expect(nextCheckDelay(40)).toBe(CHECK_MAX_MS);
	});
});

describe('AI settings', () => {
	it('defaults to off and tolerates junk', () => {
		expect(parseAiSettings(null)).toEqual(DEFAULT_AI_SETTINGS);
		expect(parseAiSettings({ enabled: 'yes', features: [1] })).toEqual(DEFAULT_AI_SETTINGS);
		expect(parseAiSettings({ enabled: true, features: { 'quick-add': true } })).toEqual({
			enabled: true,
			features: { 'quick-add': true }
		});
		expect(parseAiSettings({ enabled: true, features: { 'Bad Id': true } }).features).toEqual({});
	});

	it('applies a patch, keeping other feature switches', () => {
		const current = { enabled: false, features: { a: true } };
		expect(applyAiSettingsPatch(current, { enabled: true })).toEqual({
			enabled: true,
			features: { a: true }
		});
		expect(applyAiSettingsPatch(current, { features: { b: true } })).toEqual({
			enabled: false,
			features: { a: true, b: true }
		});
	});

	it('rejects malformed or empty patches', () => {
		const current = DEFAULT_AI_SETTINGS;
		expect(applyAiSettingsPatch(current, null)).toBeNull();
		expect(applyAiSettingsPatch(current, [])).toBeNull();
		expect(applyAiSettingsPatch(current, {})).toBeNull();
		expect(applyAiSettingsPatch(current, { enabled: 1 })).toBeNull();
		expect(applyAiSettingsPatch(current, { features: { x: 'on' } })).toBeNull();
		expect(applyAiSettingsPatch(current, { features: null })).toBeNull();
	});

	it('a feature needs both switches', () => {
		expect(isFeatureOn({ enabled: true, features: { a: true } }, 'a')).toBe(true);
		expect(isFeatureOn({ enabled: false, features: { a: true } }, 'a')).toBe(false);
		expect(isFeatureOn({ enabled: true, features: {} }, 'a')).toBe(false);
	});
});

describe('extractJson', () => {
	it('reads plain, fenced and wrapped JSON', () => {
		expect(extractJson('{"ok":true}')).toEqual({ ok: true });
		expect(extractJson('```json\n{"ok":true}\n```')).toEqual({ ok: true });
		expect(extractJson('Sure! Here it is: [1,2] Hope that helps.')).toEqual([1, 2]);
	});

	it('returns undefined when there is no JSON', () => {
		expect(extractJson('no json here')).toBeUndefined();
		expect(extractJson('{broken')).toBeUndefined();
	});
});
