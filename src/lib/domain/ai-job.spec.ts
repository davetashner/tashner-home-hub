import { describe, expect, it } from 'vitest';
import { OUTCOME_TEXT, durationText, errorText, featureLabel, isFinal } from './ai-job.js';

describe('ai-job wording', () => {
	it('knows which statuses are final', () => {
		expect(
			['queued', 'running', 'succeeded', 'failed', 'cancelled', 'expired'].map((s) =>
				isFinal(s as never)
			)
		).toEqual([false, false, true, true, true, true]);
		expect(OUTCOME_TEXT.expired).toBe('Gave up waiting');
	});

	it('explains error codes in plain words', () => {
		expect(errorText(null)).toBe('');
		expect(errorText('timeout')).toBe('The Studio took too long');
		expect(errorText('mystery')).toBe('mystery');
	});

	it('formats durations', () => {
		expect([null, -1, 600, 9_949, 42_400, 119_000, 720_000].map(durationText)).toEqual([
			'',
			'',
			'0.6 s',
			'9.9 s',
			'42 s',
			'119 s',
			'12 min'
		]);
	});

	it('labels features', () => {
		expect(featureLabel('quick-add', { 'quick-add': 'Quick add' })).toBe('Quick add');
		expect(featureLabel('morning-briefing', {})).toBe('morning briefing');
	});
});
