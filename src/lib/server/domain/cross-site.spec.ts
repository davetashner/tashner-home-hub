import { describe, expect, it } from 'vitest';
import {
	SECURITY_HEADERS,
	isCrossSiteMutation,
	originHost,
	type RequestShape
} from './cross-site.js';

const base: RequestShape = {
	method: 'POST',
	pathname: '/api/lists',
	origin: 'https://hub.example.com',
	host: 'hub.example.com',
	secFetchSite: 'same-origin'
};
const req = (over: Partial<RequestShape>): RequestShape => ({ ...base, ...over });

describe('originHost', () => {
	it('returns host and port, lower-cased', () => {
		expect(originHost('http://Hub.Example.com:3000')).toBe('hub.example.com:3000');
		expect(originHost('https://192.168.0.4')).toBe('192.168.0.4');
	});

	it('returns null for the opaque origin and junk', () => {
		expect(originHost('null')).toBeNull();
		expect(originHost('not a url')).toBeNull();
		expect(originHost('file:///etc/passwd')).toBeNull();
	});
});

describe('isCrossSiteMutation', () => {
	it('allows a same-origin mutation, ignoring scheme and case', () => {
		expect(isCrossSiteMutation(base)).toBe(false);
		expect(isCrossSiteMutation(req({ origin: 'http://HUB.example.com' }))).toBe(false);
		expect(isCrossSiteMutation(req({ host: 'HUB.EXAMPLE.COM', secFetchSite: null }))).toBe(false);
	});

	it('allows clients that send no Origin (Siri, Home Assistant, curl)', () => {
		expect(isCrossSiteMutation(req({ origin: null, secFetchSite: null }))).toBe(false);
		expect(isCrossSiteMutation(req({ origin: null, secFetchSite: 'none' }))).toBe(false);
	});

	it('refuses a mutation from another site', () => {
		expect(isCrossSiteMutation(req({ origin: 'https://evil.example', secFetchSite: null }))).toBe(
			true
		);
		expect(isCrossSiteMutation(req({ origin: 'http://hub.example.com:8080' }))).toBe(true);
	});

	it('refuses when the browser itself says cross-site, even without Origin', () => {
		expect(isCrossSiteMutation(req({ origin: null, secFetchSite: 'cross-site' }))).toBe(true);
	});

	it('refuses an opaque or unparseable Origin, or a missing Host', () => {
		expect(isCrossSiteMutation(req({ origin: 'null' }))).toBe(true);
		expect(isCrossSiteMutation(req({ origin: '::::' }))).toBe(true);
		expect(isCrossSiteMutation(req({ host: null }))).toBe(true);
	});

	it.each(['PUT', 'PATCH', 'DELETE', 'delete'])('covers %s', (method) => {
		expect(isCrossSiteMutation(req({ method, origin: 'https://evil.example' }))).toBe(true);
	});

	it.each(['GET', 'HEAD', 'OPTIONS'])('ignores safe method %s', (method) => {
		expect(isCrossSiteMutation(req({ method, origin: 'https://evil.example' }))).toBe(false);
	});

	it('only guards /api', () => {
		expect(
			isCrossSiteMutation(req({ pathname: '/settings', origin: 'https://evil.example' }))
		).toBe(false);
		expect(isCrossSiteMutation(req({ pathname: '/apiary', origin: 'https://evil.example' }))).toBe(
			false
		);
		expect(isCrossSiteMutation(req({ pathname: '/api', origin: 'https://evil.example' }))).toBe(
			true
		);
	});
});

describe('SECURITY_HEADERS', () => {
	it('forbids framing and sniffing', () => {
		expect(SECURITY_HEADERS['X-Frame-Options']).toBe('DENY');
		expect(SECURITY_HEADERS['Content-Security-Policy']).toContain("frame-ancestors 'none'");
		expect(SECURITY_HEADERS['X-Content-Type-Options']).toBe('nosniff');
	});
});
