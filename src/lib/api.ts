import { createHash } from 'node:crypto';

/** Base URL of the Family Link web API (the one familylink.google.com uses itself). */
const BASE_URL = 'https://kidsmanagement-pa.clients6.google.com/kidsmanagement/v1';
const ORIGIN = 'https://familylink.google.com';
/** Public API key of the Family Link web app (sent by every browser that opens familylink.google.com). */
const API_KEY = 'AIzaSyAQb1gupaJhY3CXQy2xmTwJMcjmot3M2hw';
const REQUEST_TIMEOUT_MS = 20000;

/** Minimal cookie shape, compatible with puppeteer's CookieData. */
export interface SessionCookie {
	/** Cookie name. */
	name: string;
	/** Cookie value. */
	value: string;
	/** Cookie domain. */
	domain: string;
}

/** Thrown when Google does not accept the session (401/403): a new login is needed. */
export class SessionExpiredError extends Error {
	/**
	 * Create the error.
	 *
	 * @param message - what went wrong
	 */
	constructor(message: string) {
		super(message);
		this.name = 'SessionExpiredError';
	}
}

/** Thrown for every other failed request; status is 0 if Google was not reachable. */
export class ApiError extends Error {
	/**
	 * Create the error.
	 *
	 * @param message - what went wrong
	 * @param status - HTTP status, 0 if Google was not reachable
	 */
	constructor(
		message: string,
		public readonly status: number,
	) {
		super(message);
		this.name = 'ApiError';
	}
}

/** Called with every answer, for the raw data debug option. */
export type RawListener = (endpoint: string, childId: string, data: unknown) => void;

/**
 * Client for the Family Link web API, authenticated with the cookies of a logged in Google session.
 * Endpoints and payloads follow HAFamilyLink (MIT, https://github.com/noiwid/HAFamilyLink).
 */
export class FamilyLinkApi {
	private cookies: SessionCookie[] = [];

	/**
	 * Create the client.
	 *
	 * @param onRaw - called with every answer (raw data debug option)
	 */
	constructor(private readonly onRaw?: RawListener) {}

	/**
	 * Use a new set of cookies.
	 *
	 * @param cookies - cookies of the Google session
	 */
	setCookies(cookies: SessionCookie[]): void {
		this.cookies = cookies.filter(c => c.domain.replace(/^\./, '').endsWith('google.com'));
	}

	/** true if the cookies contain what an authenticated request needs. */
	hasSession(): boolean {
		return this.sapisid() !== undefined;
	}

	/** The SAPISID cookie of .google.com (regional duplicates like .google.de must not be used). */
	private sapisid(): string | undefined {
		const candidates = this.cookies.filter(c => c.name === 'SAPISID');
		const main = candidates.find(c => c.domain.replace(/^\./, '') === 'google.com');
		return (main ?? candidates[0])?.value;
	}

	private headers(): Record<string, string> {
		const sapisid = this.sapisid();
		if (!sapisid) {
			throw new SessionExpiredError('No Google session (SAPISID cookie missing)');
		}
		const timestamp = Math.floor(Date.now() / 1000);
		const hash = createHash('sha1').update(`${timestamp} ${sapisid} ${ORIGIN}`).digest('hex');
		// one value per name, cookies of google.com win over subdomains
		const byName = new Map<string, string>();
		for (const cookie of this.cookies) {
			if (cookie.domain.replace(/^\./, '') === 'google.com' || !byName.has(cookie.name)) {
				byName.set(cookie.name, cookie.value);
			}
		}
		return {
			Authorization: `SAPISIDHASH ${timestamp}_${hash}`,
			'X-Goog-Api-Key': API_KEY,
			'X-Goog-AuthUser': '0',
			Origin: ORIGIN,
			'Content-Type': 'application/json+protobuf',
			Cookie: [...byName].map(([name, value]) => `${name}=${value}`).join('; '),
			'User-Agent':
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
		};
	}

	private async request(
		method: 'GET' | 'POST',
		path: string,
		params: [string, string][] = [],
		body?: unknown,
		raw?: { endpoint: string; childId: string },
		plainJson = false,
	): Promise<unknown> {
		const url = new URL(`${BASE_URL}/${path}`);
		for (const [key, value] of params) {
			url.searchParams.append(key, value);
		}
		let response: Response;
		try {
			response = await fetch(url, {
				method,
				// "application/json" makes Google answer with named fields, "+protobuf" with positional arrays
				headers: { ...this.headers(), ...(plainJson ? { 'Content-Type': 'application/json' } : {}) },
				body: body === undefined ? undefined : JSON.stringify(body),
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
		} catch (e) {
			throw new ApiError(`Google not reachable: ${(e as Error).message}`, 0);
		}
		const text = await response.text();
		if (response.status === 401 || response.status === 403) {
			throw new SessionExpiredError(`Google rejected the session (HTTP ${response.status})`);
		}
		if (!response.ok) {
			throw new ApiError(
				`HTTP ${response.status} for ${path.split('/').pop()}: ${text.slice(0, 200)}`,
				response.status,
			);
		}
		let data: unknown = null;
		if (text.trim()) {
			try {
				data = JSON.parse(text);
			} catch {
				throw new ApiError(`Answer of ${path} is no JSON: ${text.slice(0, 100)}`, response.status);
			}
		}
		if (raw && this.onRaw) {
			this.onRaw(raw.endpoint, raw.childId, data);
		}
		return data;
	}

	/** Members of the family (parents and supervised children). */
	getMembers(): Promise<unknown> {
		return this.request('GET', 'families/mine/members', [], undefined, { endpoint: 'members', childId: '' }, true);
	}

	/**
	 * Apps, devices and usage sessions of a child.
	 *
	 * @param childId - user id of the child
	 */
	getAppsAndUsage(childId: string): Promise<unknown> {
		return this.request(
			'GET',
			`people/${encodeURIComponent(childId)}/appsandusage`,
			[
				['capabilities', 'CAPABILITY_APP_USAGE_SESSION'],
				['capabilities', 'CAPABILITY_SUPERVISION_CAPABILITIES'],
			],
			undefined,
			{ endpoint: 'appsAndUsage', childId },
			true,
		);
	}

	/**
	 * Applied time limits of today per device (lock state, bonus, daily limit, used time).
	 *
	 * @param childId - user id of the child
	 */
	getAppliedTimeLimits(childId: string): Promise<unknown> {
		return this.request(
			'GET',
			`people/${encodeURIComponent(childId)}/appliedTimeLimits`,
			[['capabilities', 'TIME_LIMIT_CLIENT_CAPABILITY_SCHOOLTIME']],
			undefined,
			{ endpoint: 'appliedTimeLimits', childId },
		);
	}

	/**
	 * Weekly schedule (bedtime, school time, daily limit). Only read for the raw data debug option so far.
	 *
	 * @param childId - user id of the child
	 */
	getTimeLimit(childId: string): Promise<unknown> {
		return this.request(
			'GET',
			`people/${encodeURIComponent(childId)}/timeLimit`,
			[
				['capabilities', 'TIME_LIMIT_CLIENT_CAPABILITY_SCHOOLTIME'],
				['timeLimitKey.type', 'SUPERVISED_DEVICES'],
			],
			undefined,
			{ endpoint: 'timeLimit', childId },
		);
	}

	/**
	 * Devices of a child (battery per device). Only read for the raw data debug option so far.
	 *
	 * @param childId - user id of the child
	 */
	getDevices(childId: string): Promise<unknown> {
		return this.request('GET', `people/${encodeURIComponent(childId)}/devices`, [], undefined, {
			endpoint: 'devices',
			childId,
		});
	}

	/**
	 * Location of a child. Returns null if the child does not share a location (HTTP 404).
	 *
	 * @param childId - user id of the child
	 * @param refresh - ask the device for a fresh fix (costs battery on the child's device)
	 */
	async getLocation(childId: string, refresh: boolean): Promise<unknown> {
		try {
			return await this.request(
				'GET',
				`families/mine/location/${encodeURIComponent(childId)}`,
				[
					// Google only accepts the numeric enum: 1 = do not refresh, 2 = refresh
					['locationRefreshMode', refresh ? '2' : '1'],
					['supportedConsents', 'SUPERVISED_LOCATION_SHARING'],
				],
				undefined,
				{ endpoint: 'location', childId },
			);
		} catch (e) {
			if (e instanceof ApiError && e.status === 404) {
				return null;
			}
			throw e;
		}
	}

	/**
	 * Lock or unlock a device.
	 *
	 * @param childId - user id of the child
	 * @param deviceId - device id
	 * @param lock - true to lock, false to unlock
	 */
	async setDeviceLock(childId: string, deviceId: string, lock: boolean): Promise<void> {
		// 7 = lock, but keep the apps without time limit reachable (what the app does), 4 = unlock
		await this.overrides(childId, [null, null, lock ? 7 : 4, deviceId]);
	}

	/**
	 * Grant a time bonus. Google replaces the rest of today's limit with it, it does not add up.
	 *
	 * @param childId - user id of the child
	 * @param deviceId - device id
	 * @param minutes - bonus in minutes
	 */
	async addTimeBonus(childId: string, deviceId: string, minutes: number): Promise<void> {
		const seconds = Math.round(minutes * 60);
		// ChromeOS device ids are much longer than Android ones and use another payload (HAFamilyLink #141)
		if (deviceId.length > 60) {
			await this.overrides(childId, [
				null,
				null,
				6,
				deviceId,
				null,
				null,
				null,
				null,
				null,
				null,
				[String(seconds * 1000)],
			]);
		} else {
			await this.overrides(childId, [
				null,
				null,
				10,
				deviceId,
				null,
				null,
				null,
				null,
				null,
				null,
				null,
				null,
				null,
				[[String(seconds), 0]],
			]);
		}
	}

	private async overrides(childId: string, override: unknown[]): Promise<void> {
		await this.request(
			'POST',
			`people/${encodeURIComponent(childId)}/timeLimitOverrides:batchCreate`,
			[],
			[null, childId, [override], [1]],
			{ endpoint: 'overrideResult', childId },
		);
	}
}
