import { createHash } from 'node:crypto';
import * as payloads from './payloads';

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

/** Thrown when Google does not accept the session (HTTP 401): a new login is needed. */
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
			Origin: ORIGIN,
			'Content-Type': 'application/json+protobuf',
			Cookie: [...byName].map(([name, value]) => `${name}=${value}`).join('; '),
			'User-Agent':
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
		};
	}

	private async request(
		method: 'GET' | 'POST' | 'PUT' | 'DELETE',
		path: string,
		options: {
			params?: [string, string][];
			body?: unknown;
			raw?: { endpoint: string; childId: string };
			/** "application/json" makes Google answer with named fields, "+protobuf" with positional arrays */
			plainJson?: boolean;
			headers?: Record<string, string>;
		} = {},
	): Promise<unknown> {
		const url = new URL(`${BASE_URL}/${path}`);
		for (const [key, value] of options.params ?? []) {
			url.searchParams.append(key, value);
		}
		let response: Response;
		try {
			response = await fetch(url, {
				method,
				headers: {
					...this.headers(),
					...(options.plainJson ? { 'Content-Type': 'application/json' } : {}),
					...options.headers,
				},
				body: options.body === undefined ? undefined : JSON.stringify(options.body),
				redirect: 'manual',
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
		} catch (e) {
			throw new ApiError(`Google not reachable: ${(e as Error).message}`, 0);
		}
		const text = await response.text();
		// Only 401 means the session is gone; 403 is a permission of one endpoint (HA does the same)
		if (response.status === 401) {
			throw new SessionExpiredError(`Google rejected the session (HTTP ${response.status})`);
		}
		if (!response.ok) {
			throw new ApiError(
				`HTTP ${response.status} for ${method} ${path.split('/').pop()}: ${text.slice(0, 200)}`,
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
		if (options.raw && this.onRaw) {
			this.onRaw(options.raw.endpoint, options.raw.childId, data);
		}
		return data;
	}

	private people(childId: string, suffix: string): string {
		return `people/${encodeURIComponent(childId)}/${suffix}`;
	}

	/** Members of the family (parents and supervised children). */
	getMembers(): Promise<unknown> {
		return this.request('GET', 'families/mine/members', {
			raw: { endpoint: 'members', childId: '' },
			plainJson: true,
		});
	}

	/**
	 * Apps, devices and usage sessions of a child.
	 *
	 * @param childId - user id of the child
	 */
	getAppsAndUsage(childId: string): Promise<unknown> {
		return this.request('GET', this.people(childId, 'appsandusage'), {
			params: [
				['capabilities', 'CAPABILITY_APP_USAGE_SESSION'],
				['capabilities', 'CAPABILITY_SUPERVISION_CAPABILITIES'],
			],
			raw: { endpoint: 'appsAndUsage', childId },
			plainJson: true,
		});
	}

	/**
	 * Applied time limits of today per device (lock state, bonus, daily limit, used time, windows).
	 *
	 * @param childId - user id of the child
	 */
	getAppliedTimeLimits(childId: string): Promise<unknown> {
		return this.request('GET', this.people(childId, 'appliedTimeLimits'), {
			params: [['capabilities', 'TIME_LIMIT_CLIENT_CAPABILITY_SCHOOLTIME']],
			raw: { endpoint: 'appliedTimeLimits', childId },
		});
	}

	/**
	 * Weekly schedule (bedtime, school time, daily limit), switches and stored overrides.
	 *
	 * @param childId - user id of the child
	 */
	getTimeLimit(childId: string): Promise<unknown> {
		return this.request('GET', this.people(childId, 'timeLimit'), {
			params: [
				['capabilities', 'TIME_LIMIT_CLIENT_CAPABILITY_SCHOOLTIME'],
				['timeLimitKey.type', 'SUPERVISED_DEVICES'],
			],
			raw: { endpoint: 'timeLimit', childId },
		});
	}

	/**
	 * Devices of a child (battery, Android version, time zone, restrictions).
	 *
	 * @param childId - user id of the child
	 */
	getDevices(childId: string): Promise<unknown> {
		return this.request('GET', this.people(childId, 'devices'), { raw: { endpoint: 'devices', childId } });
	}

	/**
	 * Restriction of calls and texts.
	 *
	 * @param childId - user id of the child
	 */
	getTrustedContacts(childId: string): Promise<unknown> {
		return this.request('GET', this.people(childId, 'trustedcontacts'), {
			raw: { endpoint: 'trustedContacts', childId },
		});
	}

	/**
	 * Chrome web filter and the allowed and blocked sites (named JSON).
	 *
	 * @param childId - user id of the child
	 */
	getWebsites(childId: string): Promise<unknown> {
		return this.request('GET', this.people(childId, 'websites:listRestrictions'), {
			raw: { endpoint: 'websites', childId },
			plainJson: true,
		});
	}

	/**
	 * Read setting resources (Google Play settings).
	 *
	 * @param childId - user id of the child
	 * @param resources - [resource, subkey] pairs
	 * @param endpoint - name for the raw data
	 */
	getSettingResources(childId: string, resources: [string, string | null][], endpoint: string): Promise<unknown> {
		return this.request('POST', 'people/settingResources', {
			body: payloads.settingResourcesRead(childId, resources),
			headers: { 'Accept-Language': 'en' },
			raw: { endpoint, childId },
		});
	}

	/**
	 * TEMPORARY diagnostic call (local probe branch only, never released): any kidsmanagement request.
	 *
	 * @param method - HTTP method
	 * @param path - path below kidsmanagement/v1
	 * @param body - JSON body (positional arrays)
	 * @param params - query parameters
	 */
	debugRequest(
		method: 'GET' | 'POST' | 'PUT' | 'DELETE',
		path: string,
		body?: unknown,
		params?: [string, string][],
	): Promise<unknown> {
		return this.request(method, path, { body, params, raw: { endpoint: 'debug', childId: '' } });
	}

	/**
	 * Approve or deny a request of a child (e.g. an app it wants to install).
	 *
	 * @param elementId - id of the notification element of the request
	 * @param approvalId - id of the Play approval
	 * @param childId - child that asked
	 * @param approve - true to approve, false to deny
	 */
	answerRequest(elementId: string, approvalId: string, childId: string, approve: boolean): Promise<unknown> {
		return this.request('PUT', `people/me/notificationElements/${encodeURIComponent(elementId)}`, {
			body: payloads.answerRequest(elementId, approvalId, childId, approve),
		});
	}

	/**
	 * Notifications of the parent account (e.g. new app installed).
	 *
	 * @param timeZone - IANA time zone for the timestamps
	 */
	getNotifications(timeZone: string): Promise<unknown> {
		return this.request('GET', 'people/me/notificationElements', {
			params: [
				['clientCapabilities', 'CAPABILITY_TIMEZONE'],
				['userTimeZone', timeZone],
			],
			raw: { endpoint: 'notifications', childId: '' },
		});
	}

	/**
	 * Location of a child. Returns null if there is no position: 404 and every other lasting 4xx
	 * (sharing off, access refused), like HA. 429 and 5xx are thrown (transient, keep the last position).
	 *
	 * @param childId - user id of the child
	 * @param refresh - ask the device for a fresh fix (costs battery on the child's device)
	 */
	async getLocation(childId: string, refresh: boolean): Promise<unknown> {
		try {
			return await this.request('GET', `families/mine/location/${encodeURIComponent(childId)}`, {
				params: [
					// Google only accepts the numeric enum: 1 = do not refresh, 2 = refresh
					['locationRefreshMode', refresh ? '2' : '1'],
					['supportedConsents', 'SUPERVISED_LOCATION_SHARING'],
				],
				raw: { endpoint: 'location', childId },
			});
		} catch (e) {
			if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
				return null;
			}
			throw e;
		}
	}

	/**
	 * Post overrides (lock, bonus, today's limits and windows).
	 *
	 * @param childId - user id of the child
	 * @param overrides - override rows
	 */
	createOverrides(childId: string, overrides: unknown[][]): Promise<unknown> {
		return this.request('POST', this.people(childId, 'timeLimitOverrides:batchCreate'), {
			body: payloads.batchCreate(childId, overrides),
			raw: { endpoint: 'overrideResult', childId },
		});
	}

	/**
	 * Delete an override (cancel a bonus, remove today's limit or window).
	 *
	 * @param childId - user id of the child
	 * @param overrideId - override id
	 */
	async deleteOverride(childId: string, overrideId: string): Promise<void> {
		await this.request('DELETE', this.people(childId, `timeLimitOverride/${encodeURIComponent(overrideId)}`));
	}

	/**
	 * Change the weekly schedule or a switch (timeLimit:update).
	 *
	 * @param childId - user id of the child
	 * @param body - request body from payloads
	 * @param methodParam - send ?$httpMethod=PUT as the web app does for the switches
	 */
	async updateTimeLimit(childId: string, body: unknown[], methodParam = true): Promise<void> {
		await this.request('PUT', this.people(childId, 'timeLimit:update'), {
			params: methodParam ? [['$httpMethod', 'PUT']] : [],
			body,
		});
	}

	/**
	 * Change the restrictions of an app (block, limit, always allowed).
	 *
	 * @param childId - user id of the child
	 * @param body - request body from payloads
	 */
	async updateAppRestrictions(childId: string, body: unknown[]): Promise<void> {
		await this.request('POST', this.people(childId, 'apps:updateRestrictions'), { body });
	}

	/**
	 * Let a device ring.
	 *
	 * @param childId - user id of the child
	 * @param deviceId - device id
	 */
	async ringDevice(childId: string, deviceId: string): Promise<void> {
		await this.request(
			'POST',
			this.people(childId, `devices/${encodeURIComponent(deviceId)}:executeRemoteAction`),
			{
				body: payloads.ringDevice(childId, deviceId),
			},
		);
	}

	/**
	 * Set who may call and text the child.
	 *
	 * @param childId - user id of the child
	 * @param level - 1 anyone, 3 only contacts I add, 4 contacts I add and limited groups
	 */
	async setContactRestriction(childId: string, level: number): Promise<void> {
		await this.request('POST', this.people(childId, 'trustedcontacts:update'), {
			body: payloads.contactRestrictionUpdate(childId, level),
		});
	}

	/**
	 * Run a setting action (web filter, Google Play settings).
	 *
	 * @param body - request body from payloads
	 * @param english - ask for English labels (HA does so for the Google Play settings, not for the web filter)
	 */
	performSettingAction(body: unknown[], english = true): Promise<unknown> {
		return this.request('POST', 'people/settingResources:performAction', {
			body,
			headers: english ? { 'Accept-Language': 'en' } : {},
		});
	}

	/**
	 * Add or remove allowed and blocked sites (named JSON).
	 *
	 * @param childId - user id of the child
	 * @param body - request body from payloads.websiteUpdate
	 */
	updateWebsites(childId: string, body: Record<string, unknown>): Promise<unknown> {
		return this.request('POST', this.people(childId, 'websites:updateRestrictions'), { body, plainJson: true });
	}

	/**
	 * Lock or unlock a device.
	 *
	 * @param childId - user id of the child
	 * @param deviceId - device id
	 * @param lock - true to lock, false to unlock
	 */
}
