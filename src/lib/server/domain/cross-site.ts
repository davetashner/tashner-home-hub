/**
 * Cross-site request rules for the API.
 *
 * SvelteKit's `csrf.checkOrigin` only guards form content types. A malicious page open in a LAN
 * browser can still send `fetch(hub, { method: 'POST', mode: 'no-cors', body: blob })`: a Blob with
 * no type sends no Content-Type, so there is no preflight and SvelteKit lets it through. The
 * anonymous (kid-level) endpoints would then run it.
 *
 * Browsers always attach `Origin` to cross-origin POST/PUT/PATCH/DELETE, so a mutation whose Origin
 * names another host is refused. Clients that are not browsers (Siri Shortcuts, Home Assistant, the
 * Pi display agent, curl) send no Origin and are unaffected; the LAN gate still applies to them.
 */

export type RequestShape = {
	method: string;
	pathname: string;
	/** The `Origin` request header, or null when absent. */
	origin: string | null;
	/** The `Host` request header (host[:port]), or null when absent. */
	host: string | null;
	/** The `Sec-Fetch-Site` request header, or null when absent (older browsers, non-browsers). */
	secFetchSite: string | null;
};

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** host[:port] of an Origin header, lower-cased; null for `null` or anything unparseable. */
export function originHost(origin: string): string | null {
	if (origin === 'null') return null;
	try {
		const url = new URL(origin);
		return url.host.toLowerCase() || null;
	} catch {
		return null;
	}
}

/**
 * Whether a request is a state-changing API call sent from another site. The scheme is ignored on
 * purpose: on the plain-http LAN the server cannot tell http from https (see `overHttps`).
 */
export function isCrossSiteMutation(req: RequestShape): boolean {
	if (SAFE_METHODS.has(req.method.toUpperCase())) return false;
	if (req.pathname !== '/api' && !req.pathname.startsWith('/api/')) return false;
	if (req.secFetchSite === 'cross-site') return true;
	if (req.origin === null) return false;
	const from = originHost(req.origin);
	if (!from || !req.host) return true;
	return from !== req.host.toLowerCase();
}

/** Baseline response headers for every page and API response. */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
	// Nothing frames the hub: stops clickjacking a kid's or adult's tap.
	'X-Frame-Options': 'DENY',
	'Content-Security-Policy': "frame-ancestors 'none'",
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'same-origin'
};
