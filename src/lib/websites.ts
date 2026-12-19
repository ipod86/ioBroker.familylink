/**
 * Website patterns for the Chrome site lists of Family Link, ported from HAFamilyLink websites.py (MIT,
 * https://github.com/noiwid/HAFamilyLink). Google stores patterns verbatim and does not validate them, so they
 * are checked here. Accepted: a host (www.example.com), a domain wildcard (*.example.com, *.example.*) and a web
 * address (https://example.org/path, kept as given).
 */

const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const HOST = new RegExp(`^(?=.{1,253}$)${LABEL}(?:\\.${LABEL})+$`);
const WILDCARD = new RegExp(`^\\*\\.(?:${LABEL}\\.)*${LABEL}(?:\\.\\*|\\.[a-z]{2,63})$`);
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const SUFFIX = /^(?:ac|co|com|edu|gov|net|or|org)\.[a-z]{2}$/;

/**
 * The pattern to send for a site; throws when it is not valid.
 *
 * @param value - what the user wrote
 */
export function normalizeSite(value: string): string {
	let text = String(value ?? '').trim();
	if (!text || /\s/.test(text)) {
		throw new Error(`Not a website: "${value}"`);
	}
	if (text.includes('://')) {
		let url: URL;
		try {
			url = new URL(text);
		} catch {
			throw new Error(`Not a valid web address: "${value}"`);
		}
		const host = url.hostname.toLowerCase();
		if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !HOST.test(host)) {
			throw new Error(`Not a valid web address: "${value}"`);
		}
		if (!url.pathname.replace(/\//g, '') && !url.search) {
			// a bare https://example.com means the site
			return host;
		}
		return text;
	}
	text = text.toLowerCase().replace(/\/+$/, '');
	if (text.includes('*')) {
		if (!WILDCARD.test(text)) {
			throw new Error(`Wildcards are only allowed as a leading "*." or a trailing ".*": "${value}"`);
		}
		return text;
	}
	if (!HOST.test(text)) {
		throw new Error(`Not a valid website: "${value}"`);
	}
	return text;
}

/**
 * Patterns blocking a domain and its subdomains: example.com -> *.example.com, example.com.
 *
 * @param domain - plain domain
 */
export function domainPatterns(domain: string): string[] {
	const host = normalizeSite(domain);
	if (host.includes('*') || host.includes('/')) {
		return [host];
	}
	return [`*.${host}`, host];
}

function within(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

/**
 * Whether blocking a domain and its subdomains would hit sites an approval pattern allows (Chrome lets a block
 * win over an allow, so a published list must leave such a domain alone).
 *
 * @param approved - approved pattern
 * @param domain - domain of the list
 */
export function approvalOverlaps(approved: string, domain: string): boolean {
	let pattern = approved.toLowerCase();
	if (pattern.includes('://')) {
		try {
			pattern = new URL(pattern).hostname;
		} catch {
			return false;
		}
	} else {
		pattern = pattern.split('/', 1)[0].replace(/:[^:]*$/, '');
	}
	pattern = pattern.replace(/\.+$/, '');
	if (!pattern) {
		return false;
	}
	if (!pattern.startsWith('*.')) {
		return within(pattern, domain);
	}
	let core = pattern.slice(2);
	if (!core.endsWith('.*')) {
		return within(core, domain) || within(domain, core);
	}
	core = core.slice(0, -2);
	const labels = domain.split('.');
	for (let cut = 1; cut < labels.length; cut++) {
		const head = labels.slice(0, cut).join('.');
		if (within(head, core) || within(core, head)) {
			return true;
		}
	}
	return false;
}

function isListDomain(token: string): boolean {
	if (token.includes('*') || token.includes('/') || IPV4.test(token) || SUFFIX.test(token)) {
		return false;
	}
	try {
		return normalizeSite(token) === token;
	} catch {
		return false;
	}
}

/**
 * Domains of a one-per-line list with # comments (hosts-file lines are tolerated). Only plain domains are taken:
 * wildcards, web addresses, IP addresses and bare public suffixes go to ignored.
 *
 * @param text - the list
 * @param ignored - collects the entries left out
 */
export function parseSiteList(text: string, ignored?: string[]): string[] {
	const domains: string[] = [];
	const seen = new Set<string>();
	for (const line of text.split(/\r?\n/)) {
		const body = line.split('#', 1)[0].trim();
		if (!body) {
			continue;
		}
		const parts = body.split(/\s+/);
		const token = parts[parts.length - 1].toLowerCase();
		if (seen.has(token)) {
			continue;
		}
		seen.add(token);
		if (isListDomain(token)) {
			domains.push(token);
		} else {
			ignored?.push(token);
		}
	}
	return domains;
}
