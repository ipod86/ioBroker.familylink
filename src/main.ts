/*
 * Google Family Link adapter for ioBroker.
 *
 * The Family Link API is not public. Endpoints and payloads follow HAFamilyLink (MIT,
 * https://github.com/noiwid/HAFamilyLink), the Google login follows ioBroker.google-sharedlocations2 (MIT).
 */
import * as utils from '@iobroker/adapter-core';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { networkInterfaces } from 'node:os';
import { fileUrl, type FileServer } from './lib/screenshot-url';
import { isChildCommandId } from './lib/command-id';
import { toLanguage } from './lib/login-texts';
import { ActionError, FamilyLinkActions, minutesFrom } from './lib/actions';
import { ApiError, FamilyLinkApi, SessionExpiredError, type SessionCookie } from './lib/api';
import { firstName, IdAllocator, MissingTracker, sanitizeName } from './lib/ids';
import { PinGuard } from './lib/pin';
import { widgetProtection } from './lib/widget';
import { COMMANDS, HELP } from './lib/help';
import { healthFindings } from './lib/health';
import {
	appsPerDevice,
	CAP,
	CAPS_BONUS,
	CAPS_TIME_LIMIT,
	dailyLimitRemaining,
	deviceSupports,
	parsePlayCategories,
	formatDuration,
	parseAppliedLimits,
	parseApps,
	parseChildren,
	parseContactRestriction,
	contactLevel,
	parseDeviceDetails,
	parseDevices,
	parseLocation,
	parseNotifications,
	parseRequests,
	type PendingRequest,
	parsePlayCategory,
	parseScreenTime,
	screenTimeHistory,
	parseSettingChoice,
	parseWebsites,
	remainingMinutes,
	type Child,
	type ChildApp,
	type DeviceAppEntry,
	type ChildDevice,
	type DeviceDetails,
	type DeviceLimits,
	type FamilyNotification,
	type WebsiteRestrictions,
} from './lib/parse';
import { mergeNotifications } from './lib/history';
import { placesNeedsUpdate, type SentPosition } from './lib/places';
import { WEB_FILTER_READ_NAMES } from './lib/payloads';
import {
	dailyLimitWeek,
	DAY_NAMES,
	deviceNextRestriction,
	formatHm,
	gateWindows,
	isoWeekday,
	nextRestriction,
	parseHm,
	parseTimeLimit,
	parseTodayWindows,
	schoolDay,
	todayPolicyStates,
	type DailyLimitWeekDay,
	type TimeLimitInfo,
	type TodayPolicyStates,
	type TodayWindow,
	type TodayWindows,
} from './lib/schedule';
import { GoogleSession, isAdminSender, isNetworkError, LOGIN_SCREENSHOT_FILE } from './lib/session';

/** Delays between failed logins, so a broken login does not hammer Google. */
const LOGIN_RETRY_DELAYS_MS = [5, 15, 60].map(min => min * 60000);
/** after this many failed logins in a row the adapter stops trying on its own and waits for "Log in now" */
const MAX_AUTO_LOGIN_FAILURES = 4;
/** Refresh the cookies with the browser once a day, as Google rotates them. */
const BROWSER_REFRESH_MS = 24 * 60 * 60 * 1000;
/** info.refresh does nothing while the data is younger than this, or an update was asked for this long ago */
const MANUAL_REFRESH_MS = 20 * 1000;
/** Settings that rarely change (contacts, web filter, Google Play, notifications) are read every 30 minutes. */
const SETTINGS_REFRESH_MS = 30 * 60 * 1000;
const MAX_INTERVAL_MIN = 35791;
const DAY_MS = 24 * 60 * 60 * 1000;

const CONTACT_LEVELS: Record<number, string> = {
	1: 'Anyone',
	3: 'Only contacts I add',
	4: 'Contacts I add and limited groups',
};
const WEB_FILTER_STATES: Record<string, string> = {
	filtered: 'Try to block explicit sites',
	approved_only: 'Only allow approved sites',
};

type StateDef = Omit<ioBroker.StateCommon, 'name'> & { name: string };

const RO = { read: true, write: false } as const;
const RW = { read: true, write: true } as const;

/** What the last poll found for a child, for the commands. */
interface ChildCache {
	child: Child;
	websites?: WebsiteRestrictions;
	playCategory?: string;
	settingsReadAt: number;
	/** devices of appsandusage (with their capabilities) */
	devices: ChildDevice[];
	/** applied limits per device of the last poll */
	limits: DeviceLimits[];
}

/** What the adapter keeps across restarts (instance data dir), like HA's stores. */
interface StoredData {
	/** per child: package -> app limit before pause_app (minutes, -1 none, -2 unlimited) */
	paused: Record<string, Record<string, number>>;
	/** per child: site list sync source and the patterns it added */
	siteSync: Record<string, { source: string; pushed: string[] }>;
}

/** "Any device" in the language of the system, for the places table. */
const ANY_DEVICE: Record<string, string> = {
	en: 'Any device',
	de: 'Jedes Gerät',
	ru: 'Любое устройство',
	pt: 'Qualquer dispositivo',
	nl: 'Elk apparaat',
	fr: "N'importe quel appareil",
	it: 'Qualsiasi dispositivo',
	es: 'Cualquier dispositivo',
	pl: 'Dowolne urządzenie',
	uk: 'Будь-який пристрій',
	'zh-cn': '任何设备',
};

class Familylink extends utils.Adapter {
	private api!: FamilyLinkApi;
	private actions!: FamilyLinkActions;
	private session!: GoogleSession;
	private pollTimer: ioBroker.Timeout | undefined;
	private polling = false;
	private pollAgain = false;
	private lastManualRefresh = 0;
	private lastUpdateAt = 0;
	/** Writable states without a value of their own (buttons, inputs): confirmed as sent. */
	private readonly commandOnly = new Set<string>();
	/** Limit of the wait in onUnload (adapter timers are already stopped there). */
	private unloadTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
	/** Objects kept because of custom settings (warned once). */
	private readonly keptForCustom = new Set<string>();
	private unloading = false;
	private failedLogins = 0;
	private lastLoginAttempt = 0;
	private lastBrowserRefresh = 0;
	private loggedIn = false;
	/** A poll went through since the start (for the system health). */
	private polledOnce = false;
	/** Last known state per child|device for the events: installed apps, limit reached, offline. */
	/** Checks the PIN of the widget */
	private readonly pinGuard = new PinGuard();
	private eventMemory = new Map<string, { apps: Set<string>; reached: boolean; offline: boolean }>();
	/** Open requests of the children (approve an app, ...), by child id. */
	private requests = new Map<string, PendingRequest[]>();
	/** The same in the order of the numbered channels requests.<n> (oldest first), by child id. */
	private requestSlots = new Map<string, PendingRequest[]>();
	private systemLanguage = 'en';
	private stored: StoredData = { paused: {}, siteSync: {} };
	/** unsupported commands already logged */
	private readonly unsupportedLogged = new Set<string>();
	private children: Child[] = [];
	/** per child id: what the last poll found */
	private readonly cache = new Map<string, ChildCache>();
	/** devices per child id, for the settings page */
	private readonly childDevices = new Map<string, { id: string; name: string }[]>();
	/** object id parts of the children, and of devices and apps per child id, read from native */
	private childIds = new IdAllocator();
	private deviceIds = new Map<string, IdAllocator>();
	private appIds = new Map<string, IdAllocator>();
	/** state ids that exist, to create objects only once */
	private readonly ensured = new Set<string>();
	/** last common.states written per state id */
	private readonly statesLists = new Map<string, string>();
	/** last position sent to places, per child and places user */
	private readonly placesSent = new Map<string, SentPosition>();
	/** state ids written in the current poll, to delete states a feature no longer delivers */
	private readonly written = new Set<string>();
	/** objects missing in Google's answers, deleted after two successful polls */
	private readonly trackers = new Map<string, MissingTracker>();
	/** optional reads Google refused with 403, logged once */
	private readonly forbidden = new Set<string>();
	/** last logged error, so the same error is not repeated every poll */
	private lastError = '';
	/** network errors in a row, for a quick retry before the normal interval */
	private networkErrors = 0;

	public constructor(options: Partial<utils.AdapterOptions> = {}) {
		super({
			...options,
			name: 'familylink',
		});
		this.on('ready', this.onReady.bind(this));
		this.on('stateChange', this.onStateChange.bind(this));
		this.on('message', this.onMessage.bind(this));
		this.on('unload', this.onUnload.bind(this));
	}

	private async onReady(): Promise<void> {
		await this.setState('info.connection', false, true);
		// file storage of the instance for the login screenshot
		await this.setForeignObjectNotExistsAsync(this.namespace, {
			type: 'meta',
			common: { name: 'Files of the instance', type: 'meta.user' },
			native: {},
		});
		this.api = new FamilyLinkApi(
			(endpoint, childId, data) => void this.storeRaw(endpoint, childId, data).catch(() => undefined),
		);
		this.actions = new FamilyLinkActions(this.api, undefined, ms => this.delay(ms), {
			lockKeepsAllowedApps: this.config.lockKeepsAllowedApps !== false,
		});
		await this.setState(
			'widget.settings',
			// protection for all widgets: only whether a PIN is set, never the PIN itself
			JSON.stringify(widgetProtection(this.config)),
			true,
		);
		await this.loadStored();
		const systemConfig = await this.getForeignObjectAsync('system.config');
		const language = systemConfig?.common?.language;
		this.systemLanguage = typeof language === 'string' && language in ANY_DEVICE ? language : 'en';
		this.session = new GoogleSession(this, utils.getAbsoluteInstanceDataDir(this), cookies =>
			this.isSessionWorking(cookies),
		);
		this.session.language = toLanguage(this.systemLanguage);
		this.session.screenshotUrl = await this.screenshotUrl().catch(() => '');
		await this.session.load();
		this.api.setCookies(this.session.cookies);
		await this.loadIdMaps();
		this.subscribeStates('info.login');
		this.subscribeStates('info.refresh');
		this.subscribeStates('info.loginCode');
		this.subscribeStates('info.loginCodeSend');
		this.subscribeStates('info.loginInput');
		this.subscribeStates('children.*');
		if (!this.config.rawData) {
			await this.deleteUnlessUsed('raw', true);
		}
		// random start delay, so not every installation asks Google at the same second
		this.schedulePoll(Math.floor(Math.random() * 10000) + 2000);
	}

	private storedFile(): string {
		return join(utils.getAbsoluteInstanceDataDir(this), 'commands.json');
	}

	private async loadStored(): Promise<void> {
		try {
			const data = JSON.parse(await readFile(this.storedFile(), 'utf8')) as Partial<StoredData>;
			this.stored = { paused: data.paused ?? {}, siteSync: data.siteSync ?? {} };
		} catch {
			this.stored = { paused: {}, siteSync: {} };
		}
	}

	private async saveStored(): Promise<void> {
		try {
			await writeFile(this.storedFile(), JSON.stringify(this.stored));
		} catch (e) {
			this.log.warn(`Could not save the paused apps and site list sync: ${(e as Error).message}`);
		}
	}

	private intervalMs(): number {
		const minutes = Math.min(Math.max(Math.round(Number(this.config.pollInterval) || 5), 1), MAX_INTERVAL_MIN);
		return minutes * 60000;
	}

	/** Delay of the next poll: after a network error retry soon (30 s, 60 s, 120 s), then the normal interval. */
	private nextDelayMs(): number {
		const interval = this.intervalMs();
		if (this.networkErrors > 0 && this.networkErrors <= 3) {
			return Math.min(interval, 30000 * 2 ** (this.networkErrors - 1));
		}
		return interval;
	}

	private schedulePoll(delayMs: number): void {
		if (this.unloading) {
			return;
		}
		if (this.pollTimer) {
			this.clearTimeout(this.pollTimer);
		}
		this.pollTimer = this.setTimeout(() => {
			this.pollTimer = undefined;
			void this.poll()
				.catch(e => this.log.error(`Polling failed: ${(e as Error).message}`))
				// a poll asked for while one was running (e.g. to read back a command) comes right after it
				.finally(() => this.schedulePoll(this.pollAgain ? 1000 : this.nextDelayMs()));
		}, delayMs);
	}

	private async isSessionWorking(cookies: SessionCookie[]): Promise<boolean> {
		const probe = new FamilyLinkApi();
		probe.setCookies(cookies);
		if (!probe.hasSession()) {
			return false;
		}
		try {
			await probe.getMembers();
			return true;
		} catch (e) {
			this.log.debug(`Session check failed: ${(e as Error).message}`);
			return false;
		}
	}

	/** Full link to the login screenshot through an enabled web instance, else through admin. */
	private async screenshotUrl(): Promise<string> {
		const servers: FileServer[] = [];
		for (const adapter of ['web', 'admin'] as const) {
			const objects = await this.getForeignObjectsAsync(`system.adapter.${adapter}.*`, 'instance');
			for (const obj of Object.values(objects)) {
				const native = obj.native as { port?: number; secure?: boolean; bind?: string };
				if (obj.common.enabled && native.port) {
					servers.push({ adapter, secure: !!native.secure, port: native.port, bind: native.bind ?? '' });
				}
			}
		}
		const hostIp =
			Object.values(networkInterfaces())
				.flat()
				.find(i => i && i.family === 'IPv4' && !i.internal)?.address ?? '';
		return fileUrl(servers, hostIp, this.namespace, LOGIN_SCREENSHOT_FILE);
	}

	private async ensureLogin(force = false): Promise<boolean> {
		if (this.session.loginRunning) {
			// a poll during a running login is not a failed attempt
			return false;
		}
		if (!force && !this.session.isValid()) {
			// the first login with the password only starts with the button "Log in now" (info.login),
			// so Google does not ask for a confirmation the user does not expect
			await this.session.setLoginStatus(this.session.canLogin() ? 'pressButton' : 'noCredentials');
			return false;
		}
		if (!force && this.failedLogins >= MAX_AUTO_LOGIN_FAILURES) {
			// repeated password logins can cause confirmation prompts on the phone or lock the account
			await this.session.setLoginStatus('autoStopped');
			return false;
		}
		const delay =
			LOGIN_RETRY_DELAYS_MS[Math.min(Math.max(this.failedLogins - 1, 0), LOGIN_RETRY_DELAYS_MS.length - 1)];
		if (!force && this.failedLogins > 0 && Date.now() - this.lastLoginAttempt < delay) {
			this.log.debug(
				`Not logged in, next login attempt in ${Math.round((delay - (Date.now() - this.lastLoginAttempt)) / 60000)} min.`,
			);
			return false;
		}
		this.lastLoginAttempt = Date.now();
		const ok = await this.session.login(force);
		this.api.setCookies(this.session.cookies);
		if (ok) {
			this.failedLogins = 0;
			this.lastBrowserRefresh = Date.now();
		} else {
			this.failedLogins++;
			if (this.failedLogins >= MAX_AUTO_LOGIN_FAILURES) {
				this.log.warn(
					`Could not log in to Google (${this.failedLogins} failed attempts). Automatic logins are stopped, press "Log in now" in the instance settings.`,
				);
				await this.session.setLoginStatus('autoStopped');
			} else {
				const next = LOGIN_RETRY_DELAYS_MS[Math.min(this.failedLogins - 1, LOGIN_RETRY_DELAYS_MS.length - 1)];
				this.log.warn(
					`Could not log in to Google (${this.failedLogins} failed attempts), next try in ${next / 60000} min.`,
				);
			}
		}
		return ok;
	}

	private async setConnected(connected: boolean): Promise<void> {
		this.loggedIn = connected;
		await this.setStateChangedAsync('info.connection', connected, true);
		if (connected) {
			await this.session.setLoginStatus('ok');
		}
	}

	private logOnce(level: 'warn' | 'error', message: string): void {
		if (message !== this.lastError) {
			this.lastError = message;
			this.log[level](message);
		} else {
			this.log.debug(message);
		}
	}

	/**
	 * Read which object id belongs to which Google id (native.childId, deviceId, packageName), so an object keeps
	 * its id when the name changes in Google. Objects of the old development versions (raw Google ids as object
	 * ids) are left out, they get deleted.
	 */
	private async loadIdMaps(): Promise<void> {
		const prefix = `${this.namespace}.children.`;
		const range = { startkey: prefix, endkey: `${prefix}香` };
		const children: [string, string][] = [];
		const devices = new Map<string, [string, string][]>();
		const apps = new Map<string, [string, string][]>();
		const childOfKey = new Map<string, string>();
		const deviceView = await this.getObjectViewAsync('system', 'device', range);
		for (const row of deviceView.rows) {
			const parts = row.id.slice(prefix.length).split('.');
			const childId = (row.value?.native as { childId?: string } | undefined)?.childId;
			if (parts.length === 1 && childId) {
				children.push([childId, parts[0]]);
				childOfKey.set(parts[0], childId);
				if (!this.children.some(c => c.id === childId)) {
					const name = row.value?.common?.name;
					this.children.push({ id: childId, name: typeof name === 'string' ? name : parts[0] });
				}
			}
		}
		const channelView = await this.getObjectViewAsync('system', 'channel', range);
		for (const row of channelView.rows) {
			const parts = row.id.slice(prefix.length).split('.');
			const childId = childOfKey.get(parts[0]);
			if (!childId || parts.length !== 3) {
				continue;
			}
			const native = (row.value?.native ?? {}) as { deviceId?: string; packageName?: string };
			if (parts[1] === 'devices' && native.deviceId) {
				devices.set(childId, [...(devices.get(childId) ?? []), [native.deviceId, parts[2]]]);
				// devices for the settings page before the first poll
				const list = this.childDevices.get(childId) ?? [];
				if (!list.some(d => d.id === native.deviceId)) {
					const name = row.value?.common?.name;
					list.push({ id: native.deviceId, name: typeof name === 'string' ? name : parts[2] });
					this.childDevices.set(childId, list);
				}
			} else if (parts[1] === 'apps' && native.packageName) {
				apps.set(childId, [...(apps.get(childId) ?? []), [native.packageName, parts[2]]]);
			}
		}
		this.childIds = new IdAllocator(children);
		this.deviceIds = new Map([...devices].map(([childId, list]) => [childId, new IdAllocator(list)]));
		this.appIds = new Map([...apps].map(([childId, list]) => [childId, new IdAllocator(list)]));
	}

	private allocator(map: Map<string, IdAllocator>, childId: string): IdAllocator {
		let allocator = map.get(childId);
		if (!allocator) {
			allocator = new IdAllocator();
			map.set(childId, allocator);
		}
		return allocator;
	}

	private async poll(): Promise<void> {
		if (this.polling) {
			this.pollAgain = true;
			return;
		}
		this.pollAgain = false;
		this.polling = true;
		try {
			if (!this.api.hasSession() && !(await this.ensureLogin())) {
				await this.setConnected(false);
				return;
			}
			let members: unknown;
			try {
				members = await this.api.getMembers();
			} catch (e) {
				if (!(e instanceof SessionExpiredError)) {
					throw e;
				}
				this.log.info('The Google session expired, logging in again.');
				if (!(await this.ensureLogin())) {
					await this.setConnected(false);
					return;
				}
				members = await this.api.getMembers();
			}
			await this.setConnected(true);
			this.lastError = '';
			this.networkErrors = 0;
			this.children = parseChildren(members);
			this.log.debug(`Supervised children: ${this.children.map(c => c.name).join(', ') || 'none'}`);
			if (!this.children.length) {
				this.logOnce('warn', 'Family Link lists no supervised child for this account. Is it a parent account?');
			}
			this.written.clear();
			const fromGoogle = this.children;
			await this.loadIdMaps();
			// loadIdMaps adds the children of the objects for the settings page; poll only Google's
			this.children = fromGoogle;
			await this.deleteVanishedChildren(members);
			for (const child of this.children) {
				await this.updateChild(child);
			}
			await this.updateNotifications();
			this.polledOnce = true;
			this.lastUpdateAt = Date.now();
			await this.setState('info.lastUpdate', this.lastUpdateAt, true);

			if (Date.now() - this.lastBrowserRefresh > BROWSER_REFRESH_MS) {
				this.lastBrowserRefresh = Date.now();
				if (await this.session.refreshWithBrowser(true)) {
					this.api.setCookies(this.session.cookies);
					this.log.debug('Google cookies refreshed with the browser.');
				}
			}
		} catch (e) {
			if (e instanceof SessionExpiredError) {
				await this.setConnected(false);
				this.logOnce('warn', `${e.message}, logging in again at the next poll.`);
				this.api.setCookies([]);
			} else if ((e instanceof ApiError && e.status === 0) || isNetworkError(e)) {
				await this.setConnected(false);
				this.networkErrors++;
				this.logOnce('warn', `Google is not reachable: ${(e as Error).message}`);
			} else {
				this.logOnce('error', `Polling Family Link failed: ${(e as Error).message}`);
			}
		} finally {
			this.polling = false;
		}
	}

	/**
	 * Delete children no longer in the family: only from a successful members answer that lists at least one
	 * child, and only after two such answers in a row without the child.
	 *
	 * @param members - members answer (succeeded, else this is not called)
	 */
	private async deleteVanishedChildren(members: unknown): Promise<void> {
		const known = [...this.childIds.entries()].map(([childId]) => childId);
		const gone = this.missing('children').observe(
			known,
			this.children.map(c => c.id),
			members !== null && members !== undefined && this.children.length > 0,
		);
		for (const childId of gone) {
			const key = this.childIds.get(childId);
			if (!key) {
				continue;
			}
			this.log.info(`Child ${key} is no longer in the family, deleting its states.`);
			if (!(await this.deleteUnlessUsed(`children.${key}`, true))) {
				continue;
			}
			this.forget(`children.${key}`);
			const rawKey = sanitizeName(childId, this.FORBIDDEN_CHARS);
			if (await this.deleteUnlessUsed(`raw.${rawKey}`, true)) {
				this.forget(`raw.${rawKey}`);
			}
			this.childIds.remove(childId);
			this.cache.delete(childId);
			this.childDevices.delete(childId);
			this.deviceIds.delete(childId);
			this.appIds.delete(childId);
		}
	}

	/**
	 * The tracker of one kind of object (children, devices or apps of a child).
	 *
	 * @param scope - kind and child
	 */
	private missing(scope: string): MissingTracker {
		let tracker = this.trackers.get(scope);
		if (!tracker) {
			tracker = new MissingTracker();
			this.trackers.set(scope, tracker);
		}
		return tracker;
	}

	/**
	 * Forget the created objects below an id (after deleting it).
	 *
	 * @param id - object id without namespace
	 */
	private forget(id: string): void {
		for (const known of [...this.ensured]) {
			if (known === id || known.startsWith(`${id}.`)) {
				this.ensured.delete(known);
			}
		}
	}

	private childBase(child: Child): string {
		return `children.${this.childIds.allocate(child.id, firstName(child.name), this.FORBIDDEN_CHARS)}`;
	}

	/**
	 * Read something optional; a failure is only logged with debug.
	 *
	 * @param what - name for the log
	 * @param read - the request
	 */
	private async optional<T>(what: string, read: () => Promise<T>): Promise<T | undefined> {
		try {
			return await read();
		} catch (e) {
			if (e instanceof SessionExpiredError) {
				throw e;
			}
			if (e instanceof ApiError && e.status === 403) {
				// a permission of this endpoint, not the session: no new login, logged once
				if (!this.forbidden.has(what)) {
					this.forbidden.add(what);
					this.log.warn(`Google refuses ${what} (HTTP 403): the account lacks the permission for it.`);
				}
				return undefined;
			}
			this.log.debug(`${what} not available: ${(e as Error).message}`);
			return undefined;
		}
	}

	private async updateChild(child: Child): Promise<void> {
		const base = this.childBase(child);
		const cache: ChildCache = this.cache.get(child.id) ?? { child, settingsReadAt: 0, devices: [], limits: [] };
		cache.child = child;
		this.cache.set(child.id, cache);
		await this.ensureObject(base, 'device', child.name, { childId: child.id });
		await this.updateChildInfo(base, child);

		const usage = await this.api.getAppsAndUsage(child.id);
		const now = new Date();
		const devices = parseDevices(usage);
		const apps = parseApps(usage);
		const screen = parseScreenTime(usage, now);
		const appNames = Object.fromEntries(apps.map(a => [a.packageName, a.title]));
		const appIcons = Object.fromEntries(apps.map(a => [a.packageName, a.iconUrl]));
		const limitsRaw = await this.api.getAppliedTimeLimits(child.id);
		const applied = parseAppliedLimits(limitsRaw, now);
		const timeLimitRaw = await this.optional('timeLimit', () => this.api.getTimeLimit(child.id));
		const timeLimit = timeLimitRaw === undefined ? undefined : parseTimeLimit(timeLimitRaw);
		const policyToday: TodayPolicyStates = timeLimit ? todayPolicyStates(timeLimitRaw, timeLimit, now) : {};
		const limitWeek = timeLimit ? dailyLimitWeek(timeLimitRaw, timeLimit, isoWeekday(now)) : undefined;
		cache.devices = devices;
		cache.limits = applied;
		const devicesRaw = await this.optional('devices', () => this.api.getDevices(child.id));
		const details = devicesRaw === undefined ? [] : parseDeviceDetails(devicesRaw);

		// screen time
		const total = Math.round(screen.total / 60);
		await this.writeState(
			`${base}.screenTimeToday`,
			{ name: 'Screen time today (all devices)', type: 'number', role: 'value', unit: 'min', ...RO },
			total,
		);
		await this.writeState(
			`${base}.screenTimeTodayFormatted`,
			{ name: 'Screen time today (h:mm)', type: 'string', role: 'text', ...RO },
			formatDuration(total),
		);
		const appsToday = Object.entries(screen.perApp)
			.sort((a, b) => b[1] - a[1])
			.map(([pkg, seconds]) => ({
				app: pkg,
				name: appNames[pkg] ?? pkg,
				minutes: Math.round(seconds / 60),
				icon: appIcons[pkg] ?? '',
			}));
		await this.writeState(
			`${base}.appsToday`,
			{ name: 'Screen time per app today', type: 'string', role: 'json', ...RO },
			JSON.stringify(appsToday),
		);
		await this.writeState(
			`${base}.topApp`,
			{ name: 'Most used app today', type: 'string', role: 'text', ...RO },
			appsToday[0]?.name ?? '',
		);
		await this.writeState(
			`${base}.topAppMinutes`,
			{ name: 'Screen time of the most used app today', type: 'number', role: 'value', unit: 'min', ...RO },
			appsToday[0]?.minutes ?? 0,
		);

		// devices
		await this.ensureObject(`${base}.devices`, 'folder', 'Devices');
		const allocator = this.allocator(this.deviceIds, child.id);
		const seen = [...new Set([...devices.map(d => d.id), ...applied.map(a => a.deviceId)])];
		const deviceList: { id: string; name: string }[] = [];
		const windows: TodayWindows[] = [];
		const appsByDevice = appsPerDevice(apps, screen.perDeviceApp);
		const appliedRows = Array.isArray(limitsRaw) && Array.isArray(limitsRaw[1]) ? (limitsRaw[1] as unknown[]) : [];
		for (const deviceId of seen) {
			const device = devices.find(d => d.id === deviceId);
			const name = device?.name ?? deviceId;
			deviceList.push({ id: deviceId, name });
			const dKey = allocator.allocate(deviceId, name, this.FORBIDDEN_CHARS);
			const row = appliedRows.find(
				(r): r is unknown[] =>
					Array.isArray(r) && (r[25] === deviceId || (Array.isArray(r[0]) && r[0][3] === deviceId)),
			);
			const deviceWindows = row
				? parseTodayWindows(row, now, timeLimit)
				: {
						bedtime: { enabledToday: false, active: false },
						schooltime: { enabledToday: false, active: false },
					};
			// HA #155: a window cannot run while its policy is off today
			gateWindows(deviceWindows, policyToday.bedtimeEnabledToday, policyToday.schoolTimeEnabledToday);
			if (row) {
				windows.push(deviceWindows);
			}
			await this.updateDevice(`${base}.devices.${dKey}`, {
				childId: child.id,
				deviceId,
				name,
				device,
				limit: applied.find(a => a.deviceId === deviceId),
				detail: details.find(d => d.id === deviceId),
				screenMinutes: Math.round((screen.perDevice[deviceId] ?? 0) / 60),
				deviceApps: appsByDevice.get(deviceId) ?? [],
				windows: deviceWindows,
				timeLimit,
				now,
			});
		}
		this.childDevices.set(child.id, deviceList);
		await this.updateHistory(base, child.id, usage, now, deviceList, appNames);
		await this.updateEvents(base, child, deviceList, {
			apps: appsByDevice,
			limits: applied,
			activity: new Map(devices.map(d => [d.id, d.lastActivity])),
			now,
		});
		// only from successful, non-empty answers, and only after two of them without the device
		const goneDevices = this.missing(`devices|${child.id}`).observe(
			[...allocator.entries()].map(([deviceId]) => deviceId),
			[...seen, ...details.map(d => d.id)],
			devices.length > 0 && devicesRaw !== undefined,
		);
		if (goneDevices.length) {
			for (const [deviceId, dKey] of allocator.entries()) {
				if (goneDevices.includes(deviceId)) {
					this.log.info(`Device ${dKey} of ${child.name} is no longer in Family Link, deleting its states.`);
					if (await this.deleteUnlessUsed(`${base}.devices.${dKey}`, true)) {
						this.forget(`${base}.devices.${dKey}`);
						allocator.remove(deviceId);
					}
				}
			}
		}

		const limitedToday = applied.filter(a => a.dailyLimitEnabled && a.dailyLimitMinutes > 0);
		const sameLimit =
			limitedToday.length > 0 &&
			limitedToday.every(a => a.dailyLimitMinutes === limitedToday[0].dailyLimitMinutes)
				? limitedToday[0].dailyLimitMinutes
				: null;
		await this.updateChildCommands(base, devices.length || deviceList.length, sameLimit);
		if (devicesRaw !== undefined) {
			// the device answer was read: states a device no longer gets (no details, unsupported) go
			for (const dKey of deviceList.map(d => allocator.get(d.id)).filter(Boolean)) {
				await this.pruneStates(`${base}.devices.${dKey}`);
			}
		}
		await this.updateToday(base, now, windows, timeLimit, policyToday);
		if (timeLimit && limitWeek) {
			await this.updateSchedule(base, timeLimit, limitWeek);
			for (const channel of [
				'today',
				'schedule',
				'schedule.dailyLimit',
				'schedule.bedtime',
				'schedule.schoolTime',
			]) {
				await this.pruneStates(`${base}.${channel}`);
			}
		}
		await this.updateSettings(base, timeLimit);
		await this.updateApps(base, child, apps, screen.perApp, now, deviceList);

		if (Date.now() - cache.settingsReadAt > SETTINGS_REFRESH_MS) {
			cache.settingsReadAt = Date.now();
			await this.updateRareSettings(base, cache);
		}

		if (this.config.location) {
			await this.optional('location', () => this.updateLocation(child, false));
		}
	}

	/**
	 * Screen time of the last 7 and 30 days (Google keeps the sessions of about 30 days).
	 *
	 * @param base - channel of the child
	 * @param childId - Google id of the child
	 * @param usage - answer of appsandusage
	 * @param now - now
	 * @param deviceList - devices of the child
	 * @param appNames - app names by package
	 */
	private async updateHistory(
		base: string,
		childId: string,
		usage: unknown,
		now: Date,
		deviceList: { id: string; name: string }[],
		appNames: Record<string, string>,
	): Promise<void> {
		const allocator = this.allocator(this.deviceIds, childId);
		const days = screenTimeHistory(usage, now, 30).map(day => ({
			date: day.date,
			weekday: new Date(`${day.date}T12:00:00`).getDay(),
			minutes: Math.round(day.total / 60),
			devices: Object.entries(day.perDevice)
				.map(([id, seconds]) => ({
					device: allocator.get(id) ?? id,
					name: deviceList.find(d => d.id === id)?.name ?? id,
					minutes: Math.round(seconds / 60),
				}))
				.sort((a, b) => b.minutes - a.minutes),
			apps: Object.entries(day.perApp)
				.map(([app, seconds]) => ({ app, name: appNames[app] ?? app, minutes: Math.round(seconds / 60) }))
				.filter(a => a.minutes > 0)
				.sort((a, b) => b.minutes - a.minutes),
		}));
		const week = days.slice(-7);
		const before = days.slice(-8, -1);
		await this.ensureObject(`${base}.history`, 'channel', 'Screen time of the last days');
		await this.writeState(
			`${base}.history.week`,
			{
				name: 'Screen time of the last 7 days, today included (oldest first)',
				type: 'string',
				role: 'json',
				...RO,
			},
			JSON.stringify(week),
		);
		await this.writeState(
			`${base}.history.month`,
			{
				name: 'Screen time of the last 30 days, today included (oldest first, without apps)',
				type: 'string',
				role: 'json',
				...RO,
			},
			JSON.stringify(days.map(({ apps: _apps, ...day }) => day)),
		);
		await this.writeState(
			`${base}.history.yesterday`,
			{ name: 'Screen time yesterday', type: 'number', role: 'value', unit: 'min', ...RO },
			days[days.length - 2]?.minutes ?? 0,
		);
		await this.writeState(
			`${base}.history.average7`,
			{
				name: 'Average screen time of the 7 days before today',
				type: 'number',
				role: 'value',
				unit: 'min',
				...RO,
			},
			Math.round(before.reduce((sum, d) => sum + d.minutes, 0) / Math.max(1, before.length)),
		);
	}

	/**
	 * Events for scripts: a new app on a device, a device that reached its daily limit, a device that has been
	 * offline for the configured hours. Each event is written once, as JSON; the first poll after the start only
	 * learns the current state.
	 *
	 * @param base - channel of the child
	 * @param child - the child
	 * @param deviceList - devices of the child
	 * @param data - what the poll found
	 * @param data.apps - apps per device
	 * @param data.limits - applied limits per device
	 * @param data.activity - last activity per device (ms)
	 * @param data.now - now
	 */
	private async updateEvents(
		base: string,
		child: Child,
		deviceList: { id: string; name: string }[],
		data: {
			apps: Map<string, { app: string; name: string }[]>;
			limits: DeviceLimits[];
			activity: Map<string, number>;
			now: Date;
		},
	): Promise<void> {
		await this.ensureObject(`${base}.events`, 'channel', 'Events (written once per event)');
		const defs = {
			newApp: 'New app on a device: {time, app, name, device, deviceName}',
			limitReached: 'A device reached its daily limit: {time, device, deviceName, limit}',
			deviceOffline:
				'A device has been offline for the configured hours: {time, device, deviceName, lastActivity}',
		};
		for (const [key, name] of Object.entries(defs)) {
			await this.writeState(`${base}.events.${key}`, { name, type: 'string', role: 'json', ...RO }, undefined);
		}
		const allocator = this.allocator(this.deviceIds, child.id);
		const offlineMs = Math.max(0, Number(this.config.offlineHours) || 0) * 3600000;
		const time = data.now.getTime();
		for (const device of deviceList) {
			const key = `${child.id}|${device.id}`;
			const known = this.eventMemory.get(key);
			const deviceKey = allocator.get(device.id) ?? device.id;
			const apps = data.apps.get(device.id) ?? [];
			const limit = data.limits.find(l => l.deviceId === device.id);
			const left = limit ? dailyLimitRemaining(limit) : null;
			const reached = left !== null && left <= 0;
			const activity = data.activity.get(device.id) ?? 0;
			const offline = offlineMs > 0 && activity > 0 && time - activity > offlineMs;
			const current = { apps: new Set(apps.map(a => a.app)), reached, offline };
			this.eventMemory.set(key, current);
			if (!known) {
				continue;
			}
			const event = { time, device: deviceKey, deviceName: device.name };
			// an empty list is no answer: keep the apps known before, so nothing is reported as new afterwards
			// and apps installed in the meantime are still reported with the next real list
			if (!apps.length) {
				current.apps = known.apps;
			} else if (known.apps.size) {
				for (const app of apps.filter(a => !known.apps.has(a.app))) {
					this.log.info(`New app on ${device.name} of ${child.name}: ${app.name}.`);
					await this.setStateAsync(
						`${base}.events.newApp`,
						JSON.stringify({ ...event, app: app.app, name: app.name }),
						true,
					);
				}
			}
			if (reached && !known.reached) {
				await this.setStateAsync(
					`${base}.events.limitReached`,
					JSON.stringify({ ...event, limit: limit?.dailyLimitMinutes ?? null }),
					true,
				);
			}
			if (offline && !known.offline) {
				await this.setStateAsync(
					`${base}.events.deviceOffline`,
					JSON.stringify({ ...event, lastActivity: activity }),
					true,
				);
			}
		}
	}

	private async updateChildCommands(base: string, deviceCount: number, limitToday: number | null): Promise<void> {
		await this.writeState(
			`${base}.deviceCount`,
			{ name: 'Number of devices', type: 'number', role: 'value', ...RO },
			deviceCount,
		);
		await this.writeState(
			`${base}.dailyLimitToday`,
			{
				name: 'Daily limit today on all devices (write minutes; empty if the devices differ)',
				type: 'number',
				role: 'level',
				unit: 'min',
				min: 0,
				max: 1440,
				...RW,
			},
			limitToday,
		);
		await this.writeState(
			`${base}.blockDeviceForSchool`,
			{
				name: 'Block all apps except phone, messages, maps ...',
				type: 'boolean',
				role: 'button',
				read: false,
				write: true,
			},
			undefined,
		);
		await this.writeState(
			`${base}.unblockAllApps`,
			{ name: 'Unblock all apps', type: 'boolean', role: 'button', read: false, write: true },
			undefined,
		);
		await this.writeState(
			`${base}.pauseApps`,
			{ name: 'Pause apps (package names, comma separated)', type: 'string', role: 'text', ...RW },
			'',
		);
		await this.writeState(
			`${base}.resumeApps`,
			{
				name: 'Resume paused apps (package names, comma separated, empty = all)',
				type: 'string',
				role: 'text',
				...RW,
			},
			'',
		);
	}

	private async updateChildInfo(base: string, child: Child): Promise<void> {
		await this.writeState(`${base}.name`, { name: 'Name', type: 'string', role: 'text', ...RO }, child.name);
		await this.writeState(`${base}.id`, { name: 'Google user id', type: 'string', role: 'text', ...RO }, child.id);
		await this.writeState(
			`${base}.email`,
			{ name: 'E-mail address', type: 'string', role: 'text', ...RO },
			child.email ?? '',
		);
		await this.writeState(
			`${base}.birthday`,
			{ name: 'Birthday (YYYY-MM-DD)', type: 'string', role: 'date', ...RO },
			child.birthday ?? '',
		);
		await this.writeState(
			`${base}.role`,
			{ name: 'Role in the family', type: 'string', role: 'text', ...RO },
			child.role ?? '',
		);
		await this.writeState(
			`${base}.ageBand`,
			{ name: 'Age band', type: 'string', role: 'text', ...RO },
			child.ageBand ?? '',
		);
		await this.writeState(
			`${base}.givenName`,
			{ name: 'Given name', type: 'string', role: 'text', ...RO },
			child.givenName ?? '',
		);
		await this.writeState(
			`${base}.familyName`,
			{ name: 'Family name', type: 'string', role: 'text', ...RO },
			child.familyName ?? '',
		);
	}

	private async updateDevice(
		dBase: string,
		d: {
			childId: string;
			deviceId: string;
			name: string;
			device: ChildDevice | undefined;
			limit: DeviceLimits | undefined;
			detail: DeviceDetails | undefined;
			screenMinutes: number;
			deviceApps: DeviceAppEntry[];
			windows: TodayWindows;
			timeLimit: TimeLimitInfo | undefined;
			now: Date;
		},
	): Promise<void> {
		const { deviceId, name, device, limit, detail } = d;
		const caps = device?.capabilities ?? [];
		const timeLimits = deviceSupports(caps, ...CAPS_TIME_LIMIT);
		await this.ensureObject(dBase, 'channel', name, { deviceId });
		await this.writeState(`${dBase}.name`, { name: 'Device name', type: 'string', role: 'info.name', ...RO }, name);
		await this.writeState(
			`${dBase}.id`,
			{ name: 'Google device id', type: 'string', role: 'text', ...RO },
			deviceId,
		);
		await this.writeState(
			`${dBase}.model`,
			{ name: 'Model', type: 'string', role: 'info.model', ...RO },
			device?.model ?? '',
		);
		await this.writeState(
			`${dBase}.lastActivity`,
			{ name: 'Last activity', type: 'number', role: 'value.time', ...RO },
			device?.lastActivity || null,
		);
		await this.writeState(
			`${dBase}.capabilities`,
			{ name: 'What the device supports', type: 'string', role: 'json', ...RO },
			JSON.stringify(caps),
		);
		await this.writeState(
			`${dBase}.screenTimeToday`,
			{ name: 'Screen time today', type: 'number', role: 'value', unit: 'min', ...RO },
			d.screenMinutes,
		);
		await this.writeState(
			`${dBase}.usedToday`,
			{
				name: 'Time used today (counted for the daily limit)',
				type: 'number',
				role: 'value',
				unit: 'min',
				...RO,
			},
			limit?.usedMinutes ?? null,
		);
		await this.writeState(
			`${dBase}.usageDayStart`,
			{ name: 'Start of the usage day', type: 'number', role: 'value.time', ...RO },
			limit?.usageDayStart ?? null,
		);
		await this.writeState(
			`${dBase}.usageDayEnd`,
			{ name: 'End of the usage day', type: 'number', role: 'value.time', ...RO },
			limit?.usageDayEnd ?? null,
		);
		await this.writeState(
			`${dBase}.dailyLimitEnabled`,
			{ name: 'Daily limit active today (empty = unknown)', type: 'boolean', role: 'indicator', ...RO },
			limit?.dailyLimitEnabled ?? null,
		);
		const remaining = limit ? remainingMinutes(limit) : null;
		const limitLeft = limit ? dailyLimitRemaining(limit) : null;
		if (timeLimits) {
			await this.writeState(
				`${dBase}.dailyLimit`,
				{
					name: 'Daily limit today (write minutes to change today on this device)',
					type: 'number',
					role: 'level',
					unit: 'min',
					min: 0,
					max: 1440,
					...RW,
				},
				limit?.dailyLimitEnabled === undefined ? null : limit.dailyLimitMinutes,
			);
			await this.writeState(
				`${dBase}.remaining`,
				{
					name: 'Time left today (bonus included, empty = daily limit off)',
					type: 'number',
					role: 'value',
					unit: 'min',
					...RO,
				},
				remaining,
			);
			await this.writeState(
				`${dBase}.dailyLimitReached`,
				{ name: 'Daily limit reached (bonus not counted)', type: 'boolean', role: 'indicator', ...RO },
				limitLeft !== null && limitLeft <= 0,
			);
			const next = deviceNextRestriction(d.now, d.windows, d.timeLimit, {
				dailyLimitEnabled: limit?.dailyLimitEnabled,
				remaining,
			});
			await this.writeState(
				`${dBase}.nextRestriction`,
				{ name: 'Next restriction', type: 'string', role: 'text', ...RO },
				next.text,
			);
			await this.writeState(
				`${dBase}.nextRestrictionType`,
				{
					name: 'Type of the next restriction',
					type: 'string',
					role: 'text',
					states: { '': 'none', bedtime: 'bedtime', school_time: 'school time', daily_limit: 'daily limit' },
					...RO,
				},
				next.kind,
			);
			await this.writeState(
				`${dBase}.nextRestrictionTime`,
				{ name: 'When the next restriction starts or ends', type: 'number', role: 'value.time', ...RO },
				next.time,
			);
			for (const [kind, prefix, label] of [
				['bedtime', 'bedtime', 'Bedtime'],
				['schooltime', 'schoolTime', 'School time'],
			] as const) {
				await this.writeState(
					`${dBase}.${prefix}Active`,
					{ name: `${label} running now`, type: 'boolean', role: 'indicator', ...RO },
					d.windows[kind].active,
				);
			}
		} else {
			await this.removeStates(dBase, [
				'dailyLimit',
				'remaining',
				'dailyLimitReached',
				'nextRestriction',
				'nextRestrictionType',
				'nextRestrictionTime',
				'bedtimeActive',
				'schoolTimeActive',
			]);
		}
		const bonus = deviceSupports(caps, ...CAPS_BONUS);
		if (bonus) {
			await this.writeState(
				`${dBase}.bonusRemaining`,
				{ name: 'Time bonus left', type: 'number', role: 'value', unit: 'min', ...RO },
				limit?.bonusMinutes ?? 0,
			);
			await this.writeState(
				`${dBase}.addBonus`,
				{
					name: 'Grant time bonus (minutes, replaces the rest of today)',
					type: 'number',
					role: 'level',
					unit: 'min',
					min: 0,
					max: 1440,
					def: 0,
					...RW,
				},
				undefined,
			);
			await this.writeState(
				`${dBase}.cancelBonus`,
				{ name: 'Cancel the time bonuses of today', type: 'boolean', role: 'button', read: false, write: true },
				undefined,
			);
		} else {
			await this.removeStates(dBase, ['bonusRemaining', 'addBonus', 'cancelBonus']);
		}
		if (deviceSupports(caps, CAP.onDemandLock)) {
			await this.writeState(
				`${dBase}.locked`,
				{ name: 'Device locked (write true to lock, false to unlock)', type: 'boolean', role: 'switch', ...RW },
				limit?.locked ?? false,
			);
		} else {
			await this.removeStates(dBase, ['locked']);
		}
		if (deviceSupports(caps, CAP.ring)) {
			await this.writeState(
				`${dBase}.ring`,
				{ name: 'Let the device ring', type: 'boolean', role: 'button', read: false, write: true },
				undefined,
			);
		} else {
			await this.removeStates(dBase, ['ring']);
		}
		await this.writeState(
			`${dBase}.appCount`,
			{ name: 'Number of apps on the device', type: 'number', role: 'value', ...RO },
			d.deviceApps.length,
		);
		await this.writeState(
			`${dBase}.apps`,
			{
				name: 'Apps on the device (settings apply to the whole child)',
				type: 'string',
				role: 'json',
				...RO,
			},
			JSON.stringify(d.deviceApps),
		);
		if (detail) {
			await this.writeState(
				`${dBase}.battery`,
				{ name: 'Battery', type: 'number', role: 'value.battery', unit: '%', ...RO },
				detail.battery ?? null,
			);
			await this.writeState(
				`${dBase}.batteryState`,
				{ name: 'Battery state code (raw, meaning not confirmed)', type: 'number', role: 'value', ...RO },
				detail.batteryState ?? null,
			);
			await this.writeState(
				`${dBase}.lastSync`,
				{ name: 'Last sync with Google', type: 'number', role: 'value.time', ...RO },
				detail.lastSync ?? null,
			);
			await this.writeState(
				`${dBase}.lastUsageUpload`,
				{ name: 'Last upload of the app usage', type: 'number', role: 'value.time', ...RO },
				detail.lastUsageUpload ?? null,
			);
			await this.writeState(
				`${dBase}.androidVersion`,
				{ name: 'Android version', type: 'string', role: 'info.firmware', ...RO },
				detail.androidVersion,
			);
			await this.writeState(
				`${dBase}.build`,
				{ name: 'Build', type: 'string', role: 'text', ...RO },
				detail.build,
			);
			await this.writeState(
				`${dBase}.playServices`,
				{ name: 'Google Play services version', type: 'string', role: 'text', ...RO },
				detail.playServices,
			);
			await this.writeState(
				`${dBase}.timezone`,
				{ name: 'Time zone', type: 'string', role: 'text', ...RO },
				detail.timezone,
			);
			await this.writeState(
				`${dBase}.restrictions`,
				{ name: 'Restrictions on the device', type: 'string', role: 'json', ...RO },
				JSON.stringify(detail.restrictions),
			);
		}
	}

	/**
	 * Delete the states directly below a channel that this poll did not write (a feature Google no longer delivers,
	 * or a state of an older version). Only called after the answers that feed the channel were read.
	 *
	 * @param channel - channel id without namespace
	 */
	private async pruneStates(channel: string): Promise<void> {
		const prefix = `${this.namespace}.${channel}.`;
		const view = await this.getObjectViewAsync('system', 'state', { startkey: prefix, endkey: `${prefix}\u9999` });
		for (const row of view.rows) {
			const local = row.id.slice(this.namespace.length + 1);
			if (local.slice(channel.length + 1).includes('.') || this.written.has(local)) {
				continue;
			}
			this.log.debug(`Deleting ${local}: no longer delivered.`);
			if (await this.deleteUnlessUsed(local)) {
				this.ensured.delete(local);
			}
		}
	}

	/**
	 * Delete states a device does not support (once, they may exist from an older version).
	 *
	 * @param dBase - device channel
	 * @param names - state names
	 */
	private async removeStates(dBase: string, names: string[]): Promise<void> {
		for (const name of names) {
			const id = `${dBase}.${name}`;
			if (this.ensured.has(`${id}#removed`)) {
				continue;
			}
			this.ensured.add(`${id}#removed`);
			if (await this.deleteUnlessUsed(id)) {
				this.ensured.delete(id);
			}
		}
	}

	private async updateToday(
		base: string,
		now: Date,
		windows: TodayWindows[],
		timeLimit: TimeLimitInfo | undefined,
		policy: TodayPolicyStates,
	): Promise<void> {
		const tBase = `${base}.today`;
		await this.ensureObject(tBase, 'channel', 'Today');
		const pick = (kind: 'bedtime' | 'schooltime'): TodayWindow =>
			windows.map(w => w[kind]).find(w => w.active) ??
			windows.map(w => w[kind]).find(w => w.start !== undefined) ?? { enabledToday: false, active: false };
		// HA: the newest override of today wins over the weekly switch; without timeLimit the windows decide
		const scheduled = {
			bedtime: windows.some(w => w.bedtime.enabledToday),
			schooltime: windows.some(w => w.schooltime.enabledToday),
		};
		const enabledToday = {
			bedtime: policy.bedtimeEnabledToday ?? scheduled.bedtime,
			schooltime: policy.schoolTimeEnabledToday ?? scheduled.schooltime,
		};
		for (const [kind, prefix, label] of [
			['bedtime', 'bedtime', 'Bedtime'],
			['schooltime', 'schoolTime', 'School time'],
		] as const) {
			const window = pick(kind);
			await this.writeState(
				`${tBase}.${prefix}EnabledToday`,
				{
					name: `${label} applies today (overrides of today included)`,
					type: 'boolean',
					role: 'indicator',
					...RO,
				},
				enabledToday[kind],
			);
			await this.writeState(
				`${tBase}.${prefix}Active`,
				{ name: `${label} running now`, type: 'boolean', role: 'indicator', ...RO },
				windows.some(w => w[kind].active),
			);
			await this.writeState(
				`${tBase}.${prefix}Start`,
				{ name: `${label} start`, type: 'number', role: 'value.time', ...RO },
				window.start ?? null,
			);
			await this.writeState(
				`${tBase}.${prefix}End`,
				{ name: `${label} end`, type: 'number', role: 'value.time', ...RO },
				window.end ?? null,
			);
		}
		await this.writeState(
			`${tBase}.schoolTimeScheduledToday`,
			{
				name: 'School time window scheduled today (overrides ignored)',
				type: 'boolean',
				role: 'indicator',
				...RO,
			},
			scheduled.schooltime,
		);
		await this.writeState(
			`${tBase}.schoolTimeTodayOverride`,
			{
				name: 'School time switched for today only (empty = no override today)',
				type: 'boolean',
				role: 'indicator',
				...RO,
			},
			policy.schoolTimeTodayOverride ?? null,
		);
		// the window of today as HH:MM-HH:MM, empty while it is off today
		const todayWindow = (kind: 'bedtime' | 'schooltime'): string => {
			const w = pick(kind);
			if (!enabledToday[kind] || w.start === undefined || w.end === undefined) {
				return '';
			}
			const hm = (ms: number): string => {
				const d = new Date(ms);
				return formatHm([d.getHours(), d.getMinutes()]);
			};
			return `${hm(w.start)}-${hm(w.end)}`;
		};
		await this.writeState(
			`${tBase}.setBedtime`,
			{ name: 'Bedtime for today only (write HH:MM-HH:MM)', type: 'string', role: 'text', ...RW },
			todayWindow('bedtime'),
		);
		await this.writeState(
			`${tBase}.setSchoolTime`,
			{ name: 'School time for today only (write HH:MM-HH:MM)', type: 'string', role: 'text', ...RW },
			todayWindow('schooltime'),
		);
		const next = timeLimit
			? nextRestriction(now, { bedtime: pick('bedtime'), schooltime: pick('schooltime') }, timeLimit)
			: undefined;
		let text = 'none';
		if (next) {
			const start = new Date(next.start);
			const days = Math.round(
				(new Date(next.start).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY_MS,
			);
			const clock = formatHm([start.getHours(), start.getMinutes()]);
			const when =
				days <= 0
					? `at ${clock}`
					: days === 1
						? `tomorrow ${clock}`
						: `${DAY_NAMES[isoWeekday(start)]} ${clock}`;
			text = `${next.kind === 'bedtime' ? 'Bedtime' : 'School time'} ${when}`;
		}
		await this.writeState(
			`${tBase}.nextRestriction`,
			{ name: 'Next restriction', type: 'string', role: 'text', ...RO },
			text,
		);
		await this.writeState(
			`${tBase}.nextRestrictionStart`,
			{ name: 'Start of the next restriction', type: 'number', role: 'value.time', ...RO },
			next?.start ?? null,
		);
		await this.writeState(
			`${tBase}.nextRestrictionEnd`,
			{ name: 'End of the next restriction', type: 'number', role: 'value.time', ...RO },
			next?.end ?? null,
		);
	}

	private async updateSchedule(base: string, info: TimeLimitInfo, week: DailyLimitWeekDay[]): Promise<void> {
		const sBase = `${base}.schedule`;
		await this.ensureObject(sBase, 'channel', 'Weekly schedule');
		// the global switch wins: with the daily limit off no day has a limit (HA aggregate)
		const limitOff = info.dailyLimitEnabled === false;
		const json = DAY_NAMES.slice(1).map((dayName, index) => {
			const day = index + 1;
			const quota = week.find(w => w.day === day);
			const school = schoolDay(info, day);
			const bedtime = info.bedtime.find(s => s.day === day);
			return {
				day: dayName,
				dailyLimitMinutes: quota?.effectiveMinutes ?? null,
				dailyLimitWeeklyMinutes: quota?.weeklyMinutes ?? null,
				dailyLimitOverrideMinutes: quota?.overrideMinutes ?? null,
				dailyLimitOverrideApplied: quota?.appliedOverride ?? false,
				dailyLimitEnabled: limitOff ? false : (quota?.enabled ?? null),
				bedtime: bedtime
					? { start: formatHm(bedtime.start), end: formatHm(bedtime.end), enabled: bedtime.enabled }
					: null,
				bedtimeEnabled: info.bedtimeEnabled === false ? false : (bedtime?.enabled ?? null),
				schoolTime: school
					? {
							start: school.start ? formatHm(school.start) : null,
							end: school.end ? formatHm(school.end) : null,
							enabled: school.enabled,
							windows: school.windows,
						}
					: null,
				schoolTimeEnabled: info.schoolTimeEnabled === false ? false : (school?.enabled ?? null),
			};
		});
		await this.writeState(
			`${sBase}.json`,
			{ name: 'Weekly schedule', type: 'string', role: 'json', ...RO },
			JSON.stringify(json),
		);
		await this.ensureObject(`${sBase}.dailyLimit`, 'channel', 'Daily limit per weekday');
		await this.ensureObject(`${sBase}.bedtime`, 'channel', 'Bedtime per weekday');
		await this.ensureObject(`${sBase}.schoolTime`, 'channel', 'School time per weekday');
		for (let day = 1; day <= 7; day++) {
			const dayName = DAY_NAMES[day];
			const label = dayName[0].toUpperCase() + dayName.slice(1);
			const entry = json[day - 1];
			await this.writeState(
				`${sBase}.dailyLimit.${dayName}`,
				{
					name: `Daily limit ${label} (quota in force; today also on the devices)`,
					type: 'number',
					role: 'level',
					unit: 'min',
					min: 0,
					max: 1440,
					...RW,
				},
				entry.dailyLimitMinutes,
			);
			await this.writeState(
				`${sBase}.dailyLimit.${dayName}Enabled`,
				{ name: `Daily limit ${label} applies`, type: 'boolean', role: 'indicator', ...RO },
				entry.dailyLimitEnabled,
			);
			// bedtime: the slot's hours as HA shows them, also while the day is off
			const bedtime = info.bedtime.find(s => s.day === day);
			await this.writeState(
				`${sBase}.bedtime.${dayName}Start`,
				{ name: `Bedtime ${label} start (HH:MM)`, type: 'string', role: 'text', ...RW },
				bedtime ? formatHm(bedtime.start) : null,
			);
			await this.writeState(
				`${sBase}.bedtime.${dayName}End`,
				{ name: `Bedtime ${label} end (HH:MM)`, type: 'string', role: 'text', ...RW },
				bedtime ? formatHm(bedtime.end) : null,
			);
			await this.writeState(
				`${sBase}.bedtime.${dayName}Enabled`,
				{
					name: `Bedtime ${label} on (write to switch the day)`,
					type: 'boolean',
					role: 'switch.enable',
					...RW,
				},
				bedtime ? bedtime.enabled : null,
			);
			// school time: earliest start to latest end of the enabled slots, null on a day switched off
			const school = schoolDay(info, day);
			await this.writeState(
				`${sBase}.schoolTime.${dayName}Start`,
				{ name: `School time ${label} start (HH:MM, first window)`, type: 'string', role: 'text', ...RW },
				school?.start ? formatHm(school.start) : '',
			);
			await this.writeState(
				`${sBase}.schoolTime.${dayName}End`,
				{ name: `School time ${label} end (HH:MM, last window)`, type: 'string', role: 'text', ...RW },
				school?.end ? formatHm(school.end) : '',
			);
			await this.writeState(
				`${sBase}.schoolTime.${dayName}Enabled`,
				{
					name: `School time ${label} on (write to switch the day)`,
					type: 'boolean',
					role: 'switch.enable',
					...RW,
				},
				school ? school.enabled : null,
			);
			await this.writeState(
				`${sBase}.schoolTime.${dayName}Windows`,
				{
					name: `School time ${label} windows (write HH:MM-HH:MM, two windows comma separated for a break)`,
					type: 'string',
					role: 'text',
					...RW,
				},
				school ? school.windows.join(',') : null,
			);
		}
	}

	private async updateSettings(base: string, info: TimeLimitInfo | undefined): Promise<void> {
		const sBase = `${base}.settings`;
		await this.ensureObject(sBase, 'channel', 'Settings');
		await this.writeState(
			`${sBase}.dailyLimitEnabled`,
			{ name: 'Daily limit switched on', type: 'boolean', role: 'switch.enable', ...RW },
			info?.dailyLimitEnabled ?? null,
		);
		await this.writeState(
			`${sBase}.bedtimeEnabled`,
			{ name: 'Bedtime switched on (also for today)', type: 'boolean', role: 'switch.enable', ...RW },
			info?.bedtimeEnabled ?? null,
		);
		await this.writeState(
			`${sBase}.schoolTimeEnabled`,
			{ name: 'School time switched on (also for today)', type: 'boolean', role: 'switch.enable', ...RW },
			info?.schoolTimeEnabled ?? null,
		);
		await this.writeState(
			`${sBase}.downtimeUnlimitedApps`,
			{
				name: 'Allow apps with unlimited time during downtime',
				type: 'boolean',
				role: 'switch.enable',
				...RW,
			},
			info?.downtimeUnlimitedApps ?? null,
		);
	}

	private async updateRareSettings(base: string, cache: ChildCache): Promise<void> {
		const childId = cache.child.id;
		const contacts = await this.optional('trustedcontacts', () => this.api.getTrustedContacts(childId));
		if (contacts !== undefined) {
			await this.writeState(
				`${base}.settings.contactRestriction`,
				{
					name: 'Who may call and text',
					type: 'number',
					role: 'level',
					states: CONTACT_LEVELS,
					...RW,
				},
				// 0 = not set yet, which means anyone (1); 0 cannot be written back
				contactLevel(parseContactRestriction(contacts)),
			);
			await this.setStatesList(`${base}.settings.contactRestriction`, CONTACT_LEVELS);
		}

		const websites = await this.optional('websites', () => this.api.getWebsites(childId));
		if (websites !== undefined) {
			const lists = parseWebsites(websites, WEB_FILTER_READ_NAMES);
			cache.websites = lists;
			const wBase = `${base}.web`;
			await this.ensureObject(wBase, 'channel', 'Chrome and web');
			await this.writeState(
				`${wBase}.filter`,
				{ name: 'Web filter', type: 'string', role: 'text', states: WEB_FILTER_STATES, ...RW },
				lists.filterLevel,
			);
			await this.writeState(
				`${wBase}.approved`,
				{ name: 'Approved sites', type: 'string', role: 'json', ...RO },
				JSON.stringify(lists.approved),
			);
			await this.writeState(
				`${wBase}.blocked`,
				{ name: 'Blocked sites', type: 'string', role: 'json', ...RO },
				JSON.stringify(lists.blocked),
			);
			for (const [id, what] of [
				['allowSite', 'Allow sites (write e.g. example.com, several comma separated)'],
				['blockSite', 'Block sites (write e.g. example.com, several comma separated)'],
				['removeSite', 'Remove sites from the lists (several comma separated)'],
				[
					'syncSiteList',
					'Keep the blocked list in step with a list (https URL or domains; empty = stop and remove its entries)',
				],
			]) {
				await this.writeState(
					`${wBase}.${id}`,
					{ name: what, type: 'string', role: 'text', ...RW },
					id === 'syncSiteList' ? (this.stored.siteSync[childId]?.source ?? '') : '',
				);
			}
			await this.setStatesList(
				`${wBase}.removeSite`,
				Object.fromEntries([
					...lists.approved.map(site => [site, `${site} (allowed)`]),
					...lists.blocked.map(site => [site, `${site} (blocked)`]),
				]),
			);
			const sync = this.stored.siteSync[childId];
			await this.writeState(
				`${wBase}.syncedSites`,
				{ name: 'Blocked sites added by the site list sync', type: 'string', role: 'json', ...RO },
				JSON.stringify(sync?.pushed ?? []),
			);
		}

		const play = await this.optional('Google Play settings', () =>
			this.api.getSettingResources(
				childId,
				[
					['2', null],
					['7', null],
				],
				'playSettings',
			),
		);
		if (play !== undefined) {
			const pBase = `${base}.play`;
			await this.ensureObject(pBase, 'channel', 'Google Play');
			const approval = parseSettingChoice(play, '7');
			if (approval) {
				await this.writeSelect(
					`${pBase}.approval`,
					'Purchase and download approval',
					approval.options,
					approval.value,
				);
			}
			const category = parsePlayCategory(play);
			cache.playCategory = category;
			// the other content categories (movies, TV, books): read only, HA writes only apps & games
			for (const other of parsePlayCategories(play).filter(c => c !== category)) {
				const key = other.replace(this.FORBIDDEN_CHARS, '_').replace(/[^A-Za-z0-9]+/g, '');
				const data = await this.optional(`Google Play rating ${other}`, () =>
					this.api.getSettingResources(childId, [['13', other]], 'playRating'),
				);
				const choice = data === undefined ? undefined : parseSettingChoice(data, '13');
				if (choice && key) {
					await this.writeState(
						`${pBase}.rating${key}`,
						{ name: `Rating ${other}`, type: 'string', role: 'text', states: choice.options, ...RO },
						undefined,
					);
					await this.setStateChangedAsync(`${pBase}.rating${key}`, choice.value, true);
					await this.writeState(
						`${pBase}.rating${key}Label`,
						{ name: `Rating ${other} (label)`, type: 'string', role: 'text', ...RO },
						choice.options[choice.value] ?? choice.value,
					);
				}
			}
			if (category) {
				const ratingData = await this.optional('Google Play rating', () =>
					this.api.getSettingResources(childId, [['13', category]], 'playRating'),
				);
				const rating = ratingData === undefined ? undefined : parseSettingChoice(ratingData, '13');
				if (rating) {
					await this.writeSelect(
						`${pBase}.appsRating`,
						'Apps and games rating',
						rating.options,
						rating.value,
					);
				}
			}
		}
	}

	/**
	 * A writable select whose options come from Google.
	 *
	 * @param id - state id
	 * @param name - name
	 * @param options - value to label
	 * @param value - selected value
	 */
	private async writeSelect(id: string, name: string, options: Record<string, string>, value: string): Promise<void> {
		// written with its value, so it is not a command-only state: a command that fails keeps the real value
		await this.writeState(id, { name, type: 'string', role: 'text', states: options, ...RW }, value);
		await this.setStatesList(id, options);
	}

	private async updateApps(
		base: string,
		child: Child,
		apps: ChildApp[],
		usage: Record<string, number>,
		now: Date,
		deviceList: { id: string; name: string }[],
	): Promise<void> {
		const sBase = `${base}.appSummary`;
		await this.ensureObject(sBase, 'channel', 'Apps overview');
		const summary = (list: ChildApp[]): string =>
			JSON.stringify(
				list.map(a => ({
					app: a.packageName,
					name: a.title,
					blocked: a.blocked,
					alwaysAllowed: a.alwaysAllowed,
					limitMinutes: a.limitMinutes ?? null,
					installed: a.installTime || null,
					source: a.appSource,
					icon: a.iconUrl,
				})),
			);
		const groups: [string, string, string, ChildApp[]][] = [
			['count', 'all', 'apps', apps],
			['blockedCount', 'blocked', 'blocked apps', apps.filter(a => a.blocked)],
			['alwaysAllowedCount', 'alwaysAllowed', 'always allowed apps', apps.filter(a => a.alwaysAllowed)],
			['limitedCount', 'limited', 'apps with an own limit', apps.filter(a => a.limitMinutes !== undefined)],
			// HA apps_without_limits: not blocked, no limit and no always allowed setting
			[
				'withoutLimitsCount',
				'withoutLimits',
				'apps without limits',
				apps.filter(a => !a.blocked && !a.hasUsageLimit && !a.hasAlwaysAllowedInfo),
			],
			[
				'sideloadedCount',
				'sideloaded',
				'apps not from Google Play',
				apps.filter(a => a.appSource && a.appSource !== 'googlePlay'),
			],
		];
		for (const [countId, listId, what, list] of groups) {
			await this.writeState(
				`${sBase}.${countId}`,
				{ name: `Number of ${what}`, type: 'number', role: 'value', ...RO },
				list.length,
			);
			await this.writeState(
				`${sBase}.${listId}`,
				{ name: `List of ${what}`, type: 'string', role: 'json', ...RO },
				summary(list),
			);
		}
		const byInstall = apps.filter(a => a.installTime > 0).sort((a, b) => b.installTime - a.installTime);
		const paused = this.stored.paused[child.id] ?? {};
		await this.setStatesList(`${base}.resumeApps`, {
			'': 'All paused apps',
			...Object.fromEntries(
				Object.keys(paused).map(pkg => [pkg, apps.find(a => a.packageName === pkg)?.title ?? pkg]),
			),
		});
		await this.writeState(
			`${sBase}.paused`,
			{ name: 'Apps paused by the adapter (setting before the pause)', type: 'string', role: 'json', ...RO },
			JSON.stringify(paused),
		);
		await this.writeState(
			`${sBase}.lastInstalled`,
			{ name: 'Newest app', type: 'string', role: 'text', ...RO },
			byInstall[0]?.title ?? '',
		);
		await this.writeState(
			`${sBase}.lastInstalledTime`,
			{ name: 'Install time of the newest app', type: 'number', role: 'value.time', ...RO },
			byInstall[0]?.installTime ?? null,
		);
		await this.writeState(
			`${sBase}.installedLast7Days`,
			{ name: 'Apps installed in the last 7 days', type: 'string', role: 'json', ...RO },
			JSON.stringify(
				byInstall
					.filter(a => now.getTime() - a.installTime <= 7 * DAY_MS)
					.map(a => ({ app: a.packageName, name: a.title, installed: a.installTime })),
			),
		);

		// one channel per app, the id is the package name
		await this.ensureObject(`${base}.apps`, 'folder', 'Apps');
		const allocator = this.allocator(this.appIds, child.id);
		const current = new Set<string>();
		for (const app of apps) {
			const aKey = allocator.allocate(app.packageName, app.packageName, this.FORBIDDEN_CHARS);
			current.add(app.packageName);
			const aBase = `${base}.apps.${aKey}`;
			await this.ensureObject(aBase, 'channel', app.title, { packageName: app.packageName });
			await this.writeState(`${aBase}.name`, { name: 'Name', type: 'string', role: 'text', ...RO }, app.title);
			await this.writeState(
				`${aBase}.blocked`,
				{ name: 'Blocked', type: 'boolean', role: 'switch', ...RW },
				app.blocked,
			);
			await this.writeState(
				`${aBase}.alwaysAllowed`,
				{ name: 'Always allowed', type: 'boolean', role: 'switch', ...RW },
				app.alwaysAllowed,
			);
			await this.writeState(
				`${aBase}.dailyLimit`,
				{
					name: 'Own daily limit (-1 = none)',
					type: 'number',
					role: 'level',
					unit: 'min',
					min: -1,
					max: 1440,
					...RW,
				},
				app.limitMinutes ?? -1,
			);
			await this.writeState(
				`${aBase}.devices`,
				{ name: 'Installed on', type: 'string', role: 'text', ...RO },
				[...new Set(app.deviceIds)]
					.map(id => deviceList.find(d => d.id === id)?.name ?? id)
					.sort()
					.join(', '),
			);
			await this.writeState(
				`${aBase}.source`,
				{ name: 'Source (googlePlay, unknownAppSource)', type: 'string', role: 'text', ...RO },
				app.appSource,
			);
			await this.writeState(
				`${aBase}.sideloaded`,
				{ name: 'Not installed from Google Play', type: 'boolean', role: 'indicator', ...RO },
				!!app.appSource && app.appSource !== 'googlePlay',
			);
			await this.writeState(
				`${aBase}.icon`,
				{ name: 'Icon', type: 'string', role: 'url.icon', ...RO },
				app.iconUrl,
			);
			await this.writeState(
				`${aBase}.installTime`,
				{ name: 'Install time (empty = unknown)', type: 'number', role: 'value.time', ...RO },
				app.installTime || null,
			);
			await this.writeState(
				`${aBase}.paused`,
				{ name: 'Paused (1-minute limit; write false to resume)', type: 'boolean', role: 'switch', ...RW },
				app.packageName in paused,
			);
			await this.writeState(
				`${aBase}.usageToday`,
				{ name: 'Used today', type: 'number', role: 'value', unit: 'min', ...RO },
				Math.round((usage[app.packageName] ?? 0) / 60),
			);
		}
		const goneApps = this.missing(`apps|${child.id}`).observe(
			[...allocator.entries()].map(([pkg]) => pkg),
			current,
			apps.length > 0,
		);
		if (goneApps.length) {
			for (const [pkg, aKey] of allocator.entries()) {
				if (goneApps.includes(pkg)) {
					this.log.debug(`App ${pkg} of ${child.name} is gone, deleting its states.`);
					if (await this.deleteUnlessUsed(`${base}.apps.${aKey}`, true)) {
						this.forget(`${base}.apps.${aKey}`);
						allocator.remove(pkg);
					}
				}
			}
		}
	}

	private async updateNotifications(): Promise<void> {
		// every poll: requests of the children (approve an app) wait for an answer
		const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
		const data = await this.optional('notificationElements', () => this.api.getNotifications(timeZone));
		if (data === undefined) {
			return;
		}
		await this.updateRequests(parseRequests(data));
		const notifications = parseNotifications(data).map(n => ({
			...n,
			child: this.children.find(c => c.id === n.childId)?.name ?? '',
		}));
		await this.storeChildNotifications(notifications);
		await this.ensureObject('notifications', 'channel', 'Notifications of the parent account');
		await this.writeState(
			'notifications.json',
			{ name: 'Notifications (newest first)', type: 'string', role: 'json', ...RO },
			JSON.stringify(notifications),
		);
		const latest = notifications[0];
		const previous = await this.getStateAsync('notifications.latestId');
		await this.writeState(
			'notifications.latestId',
			{ name: 'Id of the latest notification', type: 'string', role: 'text', ...RO },
			latest?.id ?? '',
		);
		await this.writeState(
			'notifications.latestType',
			{ name: 'Type code of the latest notification', type: 'number', role: 'value', ...RO },
			latest?.typeCode ?? null,
		);
		await this.writeState(
			'notifications.newNotification',
			{ name: 'New notification (written once per new notification)', type: 'string', role: 'json', ...RO },
			undefined,
		);
		if (latest?.id && previous?.val && previous.val !== latest.id) {
			const known = notifications.findIndex(n => n.id === previous.val);
			for (const n of (known < 0 ? [latest] : notifications.slice(0, known)).reverse()) {
				await this.setStateAsync('notifications.newNotification', JSON.stringify(n), true);
			}
		}
		await this.writeState(
			'notifications.latest',
			{ name: 'Latest notification', type: 'string', role: 'text', ...RO },
			latest ? `${latest.title}${latest.text ? `: ${latest.text}` : ''}` : '',
		);
		await this.writeState(
			'notifications.latestTime',
			{ name: 'Time of the latest notification', type: 'number', role: 'value.time', ...RO },
			latest?.time ?? null,
		);
	}

	/**
	 * Keep the notifications of every child in children.<child>.notifications, also older ones that Google no longer
	 * returns (Google only keeps about a week).
	 *
	 * @param notifications - notifications of the parent account, newest first
	 */
	private async storeChildNotifications(notifications: FamilyNotification[]): Promise<void> {
		for (const child of this.children) {
			const id = `${this.childBase(child)}.notifications`;
			const previous = await this.getStateAsync(id);
			let stored: unknown = [];
			try {
				stored = typeof previous?.val === 'string' && previous.val ? JSON.parse(previous.val) : [];
			} catch {
				stored = [];
			}
			const merged = mergeNotifications(
				stored,
				notifications.filter(n => n.childId === child.id),
			);
			await this.writeState(
				id,
				{
					name: 'Notifications about this child (newest first, also older ones)',
					type: 'string',
					role: 'json',
					...RO,
				},
				JSON.stringify(merged),
			);
		}
	}

	/**
	 * Write the open requests of every child (requests.json, requests.count) and keep them for the commands.
	 *
	 * @param requests - open requests of all children
	 */
	private async updateRequests(requests: PendingRequest[]): Promise<void> {
		this.requests.clear();
		for (const request of requests) {
			const list = this.requests.get(request.childId) ?? [];
			list.push(request);
			this.requests.set(request.childId, list);
		}
		for (const child of this.children) {
			await this.writeRequests(child);
		}
	}

	private async writeRequests(child: Child): Promise<void> {
		const base = `${this.childBase(child)}.requests`;
		const list = this.requests.get(child.id) ?? [];
		// a folder: it holds the numbered channels of the single requests
		await this.ensureObject(base, 'folder', 'Requests of the child (e.g. approve an app)');
		await this.writeState(
			`${base}.json`,
			{ name: 'Open requests (newest first)', type: 'string', role: 'json', ...RO },
			JSON.stringify(
				list.map(r => ({
					id: r.elementId,
					approvalId: r.approvalId,
					canAnswer: !!r.approvalId,
					name: r.name,
					detail: r.detail,
					title: r.title,
					icon: r.icon,
					time: r.time,
					expires: r.expires ?? null,
				})),
			),
		);
		await this.writeState(
			`${base}.count`,
			{ name: 'Number of open requests', type: 'number', role: 'value', ...RO },
			list.length,
		);
		for (const [cmd, label] of [
			['approve', 'Approve a request (write its id from requests.json)'],
			['deny', 'Deny a request (write its id from requests.json)'],
		] as const) {
			await this.writeState(
				`${base}.${cmd}`,
				{ name: label, type: 'string', role: 'text', read: true, write: true, def: '' },
				'',
			);
			await this.setStatesList(
				`${base}.${cmd}`,
				Object.fromEntries(list.filter(r => r.approvalId).map(r => [r.elementId, r.name || r.title])),
			);
		}
		// one numbered channel per open request, 1 = the oldest: a new request does not shift the others
		const slots = [...list].sort((a, b) => a.time - b.time);
		this.requestSlots.set(child.id, slots);
		for (const [index, r] of slots.entries()) {
			const slot = `${base}.${index + 1}`;
			await this.ensureObject(slot, 'channel', `Request ${index + 1}`);
			await this.writeState(
				`${slot}.id`,
				{ name: 'Id of the request', type: 'string', role: 'text', ...RO },
				r.elementId,
			);
			await this.writeState(
				`${slot}.name`,
				{ name: 'What the child asks for', type: 'string', role: 'text', ...RO },
				r.name,
			);
			await this.writeState(
				`${slot}.detail`,
				{ name: 'Details (e.g. App • Free)', type: 'string', role: 'text', ...RO },
				r.detail,
			);
			await this.writeState(
				`${slot}.title`,
				{ name: 'Text of Google', type: 'string', role: 'text', ...RO },
				r.title,
			);
			await this.writeState(`${slot}.icon`, { name: 'Icon', type: 'string', role: 'url.icon', ...RO }, r.icon);
			await this.writeState(
				`${slot}.time`,
				{ name: 'Time of the request', type: 'number', role: 'value.time', ...RO },
				r.time,
			);
			await this.writeState(
				`${slot}.expires`,
				{ name: 'Google drops the request at', type: 'number', role: 'value.time', ...RO },
				r.expires ?? null,
			);
			await this.writeState(
				`${slot}.canAnswer`,
				{ name: 'Can be answered here', type: 'boolean', role: 'indicator', ...RO },
				!!r.approvalId,
			);
			for (const [cmd, label] of [
				['approve', 'Approve this request'],
				['deny', 'Deny this request'],
			] as const) {
				await this.writeState(
					`${slot}.${cmd}`,
					{ name: label, type: 'boolean', role: 'button', read: false, write: true },
					undefined,
				);
			}
		}
		// numbered channels of requests that are gone
		const view = await this.getObjectViewAsync('system', 'channel', {
			startkey: `${this.namespace}.${base}.`,
			endkey: `${this.namespace}.${base}.\u9999`,
		});
		for (const row of view.rows) {
			const key = row.id.slice(this.namespace.length + base.length + 2);
			if (/^\d+$/.test(key) && Number(key) > slots.length) {
				if (!(await this.deleteUnlessUsed(`${base}.${key}`, true))) {
					continue;
				}
				for (const id of [...this.ensured]) {
					if (id === `${base}.${key}` || id.startsWith(`${base}.${key}.`)) {
						this.ensured.delete(id);
					}
				}
			}
		}
	}

	private async updateLocation(child: Child, refresh: boolean): Promise<void> {
		const base = `${this.childBase(child)}.location`;
		await this.ensureObject(base, 'channel', 'Location');
		await this.writeState(
			`${base}.refresh`,
			{
				name: 'Request a fresh location from the device',
				type: 'boolean',
				role: 'button',
				read: false,
				write: true,
			},
			undefined,
		);
		const data = await this.api.getLocation(child.id, refresh);
		const location = data ? parseLocation(data) : undefined;
		if (!location) {
			this.log.debug(`No location shared for ${child.name}.`);
			return;
		}
		await this.writeState(
			`${base}.latitude`,
			{ name: 'Latitude', type: 'number', role: 'value.gps.latitude', unit: '°', ...RO },
			location.latitude,
		);
		await this.writeState(
			`${base}.longitude`,
			{ name: 'Longitude', type: 'number', role: 'value.gps.longitude', unit: '°', ...RO },
			location.longitude,
		);
		await this.writeState(
			`${base}.position`,
			{ name: 'Position (latitude;longitude)', type: 'string', role: 'value.gps', ...RO },
			`${location.latitude};${location.longitude}`,
		);
		await this.writeState(
			`${base}.accuracy`,
			{ name: 'Accuracy', type: 'number', role: 'value.gps.accuracy', unit: 'm', ...RO },
			location.accuracy ?? null,
		);
		await this.writeState(
			`${base}.timestamp`,
			{ name: 'Time of the location', type: 'number', role: 'value.time', ...RO },
			location.timestamp,
		);
		await this.writeState(
			`${base}.address`,
			{ name: 'Address', type: 'string', role: 'text', ...RO },
			location.address,
		);
		await this.writeState(
			`${base}.battery`,
			{ name: 'Battery of the locating device', type: 'number', role: 'value.battery', unit: '%', ...RO },
			location.battery ?? null,
		);
		await this.writeState(
			`${base}.batteryState`,
			{ name: 'Battery state code of the locating device (raw)', type: 'number', role: 'value', ...RO },
			location.batteryState ?? null,
		);
		await this.writeState(
			`${base}.placeName`,
			{ name: 'Saved place (empty = none)', type: 'string', role: 'text', ...RO },
			location.placeName,
		);
		await this.writeState(
			`${base}.placeId`,
			{ name: 'Id of the saved place', type: 'string', role: 'text', ...RO },
			location.placeId,
		);
		await this.writeState(
			`${base}.placeAddress`,
			{ name: 'Address of the saved place', type: 'string', role: 'text', ...RO },
			location.placeAddress,
		);
		const sourceName = this.childDevices.get(child.id)?.find(d => d.id === location.sourceDeviceId)?.name;
		await this.writeState(
			`${base}.sourceDevice`,
			{ name: 'Locating device', type: 'string', role: 'text', ...RO },
			sourceName ?? location.sourceDeviceId,
		);

		await this.sendToPlaces(
			child,
			location.latitude,
			location.longitude,
			location.timestamp,
			location.sourceDeviceId,
		);
	}

	/**
	 * Send a location to places for every enabled mapping row of this child and the locating device.
	 *
	 * @param child - the child
	 * @param latitude - latitude
	 * @param longitude - longitude
	 * @param timestamp - time of the fix (ms)
	 * @param deviceId - device that provided the location
	 */
	private async sendToPlaces(
		child: Child,
		latitude: number,
		longitude: number,
		timestamp: number,
		deviceId: string,
	): Promise<void> {
		const instance = this.config.placesInstance;
		if (!instance) {
			return;
		}
		const rows = (Array.isArray(this.config.placesMapping) ? this.config.placesMapping : []).filter(
			row => row.enabled && row.child === child.id && (!row.device || row.device === deviceId),
		);
		for (const row of rows) {
			const user = (row.name || '').trim() || firstName(child.name);
			const key = `${child.id}|${user}`;
			if (!placesNeedsUpdate(this.placesSent.get(key), latitude, longitude)) {
				continue;
			}
			this.log.debug(`Sending the location of ${child.name} (device ${deviceId}) as "${user}" to ${instance}.`);
			try {
				await this.sendToAsync(instance, 'send', { user, latitude, longitude, timestamp }, { timeout: 10000 });
				// remember the position only after a successful transfer, so a failed one is repeated
				this.placesSent.set(key, { latitude, longitude });
			} catch (e) {
				this.log.warn(`Could not send the location of ${user} to ${instance}: ${(e as Error).message}`);
			}
		}
	}

	private async ensureObject(
		id: string,
		type: 'device' | 'channel' | 'folder',
		name: string,
		native: Record<string, unknown> = {},
	): Promise<void> {
		if (this.ensured.has(id)) {
			return;
		}
		const existing = await this.getObjectAsync(id);
		if (!existing) {
			await this.setObjectNotExistsAsync(id, { type, common: { name }, native: { ...native, sourceName: name } });
		} else if (
			existing.native?.sourceName !== name ||
			Object.entries(native).some(([k, v]) => existing.native?.[k] !== v)
		) {
			// the name only follows Google when Google renamed it: a name the user gave in admin stays
			await this.extendObjectAsync(id, {
				...(existing.native?.sourceName !== name ? { common: { name } } : {}),
				native: { ...native, sourceName: name },
			});
		}
		this.ensured.add(id);
	}

	/**
	 * Delete an object of the adapter (with its children), unless the user set up history or other custom settings
	 * on it or below it: then it stays and a warning says so (once per object and start).
	 *
	 * @param id - object id without namespace
	 * @param recursive - with the objects below
	 * @returns true if it was deleted
	 */
	private async deleteUnlessUsed(id: string, recursive = false): Promise<boolean> {
		const own = await this.getObjectAsync(id).catch(() => null);
		const below = recursive
			? Object.values(await this.getForeignObjectsAsync(`${this.namespace}.${id}.*`).catch(() => ({})))
			: [];
		const used = [own, ...below].find(o => {
			const custom = (o?.common as { custom?: Record<string, unknown> } | undefined)?.custom;
			return !!custom && Object.keys(custom).length > 0;
		});
		if (used) {
			if (!this.keptForCustom.has(id)) {
				this.keptForCustom.add(id);
				this.log.warn(
					`${id} is no longer sent by Google, but it is kept because ${used._id} has history or other custom settings. Delete it by hand when it is no longer needed.`,
				);
			}
			return false;
		}
		try {
			await this.delObjectAsync(id, { recursive });
		} catch (e) {
			// keep remembering the id while the object still exists
			this.log.warn(`Could not delete ${id}: ${(e as Error).message}`);
			return false;
		}
		return true;
	}

	/**
	 * Bring a state that an older version created up to date: role, type, read, write, unit, min and max.
	 * The name, custom settings and history of the user stay.
	 *
	 * @param id - state id
	 * @param stored - common of the existing object
	 * @param wanted - common the adapter writes now
	 */
	private async updateDefinition(id: string, stored: Partial<ioBroker.StateCommon>, wanted: StateDef): Promise<void> {
		const changes: Partial<ioBroker.StateCommon> = {};
		for (const key of ['role', 'type', 'read', 'write', 'unit', 'min', 'max'] as const) {
			if (wanted[key] !== undefined && stored[key] !== wanted[key]) {
				Object.assign(changes, { [key]: wanted[key] });
			}
		}
		if (Object.keys(changes).length) {
			this.log.debug(`Updating the definition of ${id}: ${JSON.stringify(changes)}`);
			await this.extendObjectAsync(id, { common: changes });
		}
	}

	/**
	 * Replace the allowed values (common.states) of a command state, only when they changed.
	 *
	 * @param id - state id
	 * @param states - value -> label
	 */
	private async setStatesList(id: string, states: Record<string, string>): Promise<void> {
		const key = JSON.stringify(states);
		if (this.statesLists.get(id) === key) {
			return;
		}
		// clear first: extendObject merges the old keys into the new list otherwise
		await this.extendObjectAsync(id, { common: { states: null } });
		// nothing to choose (no open request, no listed site): one empty entry, common.states must be an object
		await this.extendObjectAsync(id, { common: { states: Object.keys(states).length ? states : { '': '-' } } });
		this.statesLists.set(id, key);
	}

	/**
	 * Create the state once (or bring its definition up to date) and write the value if it changed.
	 *
	 * @param id - state id
	 * @param common - common part of the object
	 * @param value - value to write, undefined = only create the object
	 */
	private async writeState(id: string, common: StateDef, value: ioBroker.StateValue | undefined): Promise<void> {
		this.written.add(id);
		if (value === undefined && common.write) {
			// no value to show, only a command: confirmed as sent (see confirmUnchanged)
			this.commandOnly.add(id);
		}
		if (!this.ensured.has(id)) {
			const existing = await this.getObjectAsync(id);
			if (!existing) {
				await this.setObjectNotExistsAsync(id, { type: 'state', common, native: {} });
			} else {
				await this.updateDefinition(id, existing.common as Partial<ioBroker.StateCommon>, common);
			}
			this.ensured.add(id);
		}
		if (value !== undefined) {
			await this.setStateChangedAsync(id, value, true);
		}
	}

	private async storeRaw(endpoint: string, childId: string, data: unknown): Promise<void> {
		if (!this.config.rawData) {
			return;
		}
		const json = JSON.stringify(data);
		this.log.debug(`RAW ${endpoint}${childId ? ` (${childId})` : ''}: ${json}`);
		try {
			await this.ensureObject('raw', 'folder', 'Raw API answers (debug)');
			let id = `raw.${endpoint}`;
			if (childId) {
				const key = sanitizeName(childId, this.FORBIDDEN_CHARS);
				await this.ensureObject(
					`raw.${key}`,
					'channel',
					this.children.find(c => c.id === childId)?.name ?? childId,
				);
				id = `raw.${key}.${endpoint}`;
			}
			await this.writeState(id, { name: `Raw answer ${endpoint}`, type: 'string', role: 'json', ...RO }, json);
		} catch (e) {
			this.log.debug(`Could not store raw data: ${(e as Error).message}`);
		}
	}

	/**
	 * Google id of a child, device or app, from native of its object (never from the object id).
	 *
	 * @param objectId - id of the device or channel (without namespace)
	 * @param field - native field
	 */
	private async nativeId(objectId: string, field: 'childId' | 'deviceId' | 'packageName'): Promise<string> {
		const obj = await this.getObjectAsync(objectId);
		const value = (obj?.native as Record<string, unknown> | undefined)?.[field];
		return typeof value === 'string' ? value : '';
	}

	private async onStateChange(id: string, state: ioBroker.State | null | undefined): Promise<void> {
		if (!state || state.ack) {
			return;
		}
		const local = id.slice(this.namespace.length + 1);
		try {
			if (local === 'info.loginCode') {
				// only keep what was typed; the button info.loginCodeSend sends it
				await this.setState(local, String(state.val ?? ''), true);
				return;
			}
			if (local === 'info.loginInput') {
				await this.setState(local, '', true);
				// clicks, keys and scrolling for scripts; text only through the live view (message loginInput from admin)
				await this.session.input(String(state.val ?? ''), false);
				return;
			}
			if (local === 'info.loginCodeSend') {
				await this.setState(local, true, true);
				const typed = String((await this.getStateAsync('info.loginCode'))?.val ?? '');
				const code = typed.replace(/^G-/i, '').replace(/[\s-]/g, '');
				if (!code) {
					return;
				}
				await this.setState('info.loginCode', '', true);
				if (!this.session.loginRunning) {
					await this.session.setLoginStatus('noLoginRunning');
					return;
				}
				this.session.submitCode(code);
				return;
			}
			if (local === 'info.refresh') {
				await this.setState(local, true, true);
				// a widget button: at most one extra poll per MANUAL_REFRESH_MS, Google is not asked more often
				// the data is fresh, or an update was just asked for: nothing to do (the widget does not ask then either)
				const now = Date.now();
				if (now - this.lastManualRefresh < MANUAL_REFRESH_MS || now - this.lastUpdateAt < MANUAL_REFRESH_MS) {
					this.log.debug('Update requested, but the data is only a few seconds old.');
					return;
				}
				this.lastManualRefresh = Date.now();
				this.log.debug('Update requested.');
				if (this.polling) {
					// the running poll may have read its data already: read again right after it
					this.pollAgain = true;
				} else {
					this.schedulePoll(0);
				}
				return;
			}
			if (local === 'info.login') {
				await this.setState(local, true, true);
				if (this.session.loginRunning) {
					// not a failed attempt: the running login goes on, its status stays in info.loginStatus
					this.log.info('A Google login is already running, see info.loginStatus.');
					return;
				}
				this.log.info('New Google login requested.');
				if (await this.ensureLogin(true)) {
					await this.poll();
				}
				return;
			}
			if (!this.loggedIn) {
				this.log.warn(`Cannot execute ${local}: not logged in to Family Link.`);
				await this.confirmUnchanged(local, state);
				return;
			}
			const parts = local.split('.');
			if (!isChildCommandId(parts)) {
				return;
			}
			const childId = await this.nativeId(`children.${parts[1]}`, 'childId');
			const cache = this.cache.get(childId);
			if (!childId || !cache) {
				this.log.warn(`Cannot execute ${local}: unknown child.`);
				await this.confirmUnchanged(local, state);
				return;
			}
			const confirmed = await this.runCommand(parts, childId, cache, state);
			if (confirmed === undefined) {
				await this.confirmUnchanged(local, state);
				return;
			}
			await this.setState(local, confirmed, true);
			if (parts[2] === 'web' || parts[2] === 'play' || parts[3] === 'contactRestriction') {
				cache.settingsReadAt = 0;
			}
			// read back what Google applied
			this.schedulePoll(5000);
		} catch (e) {
			if (e instanceof UnsupportedError) {
				// logged once in requireCapability
			} else if (e instanceof ActionError) {
				this.log.warn(`${local}: ${e.message}`);
			} else {
				this.log.error(`Command ${local} failed: ${(e as Error).message}`);
			}
			// a pure command is confirmed now, a value with the real value at the next poll
			await this.confirmUnchanged(local, state).catch(() => undefined);
			const parts = local.split('.');
			const childId =
				parts[0] === 'children' ? await this.nativeId(`children.${parts[1]}`, 'childId').catch(() => '') : '';
			const cache = childId ? this.cache.get(childId) : undefined;
			if (cache && (parts[2] === 'web' || parts[2] === 'play' || parts[3] === 'contactRestriction')) {
				cache.settingsReadAt = 0;
			}
			this.schedulePoll(2000);
		}
	}

	/**
	 * Confirm a command that was not carried out. A pure command (button, write-only input) has no value to read
	 * back, so it is confirmed as it is; a state with a value gets the real value at the next poll.
	 *
	 * @param local - state id without namespace
	 * @param state - the command
	 */
	private async confirmUnchanged(local: string, state: ioBroker.State): Promise<void> {
		// the command may have removed its own state (e.g. the button of an answered request)
		if (this.commandOnly.has(local) && (await this.getObjectAsync(local))) {
			await this.setState(local, state.val, true);
		}
	}

	/**
	 * Refuse a command the device does not support (logged once per device and command).
	 *
	 * @param cache - child cache
	 * @param deviceId - device
	 * @param what - command
	 * @param caps - any of these capabilities
	 */
	private requireCapability(cache: ChildCache, deviceId: string, what: string, ...caps: string[]): void {
		const device = cache.devices.find(d => d.id === deviceId);
		if (deviceSupports(device?.capabilities, ...caps)) {
			return;
		}
		const key = `${deviceId}|${what}`;
		if (!this.unsupportedLogged.has(key)) {
			this.unsupportedLogged.add(key);
			this.log.warn(
				`${device?.name ?? deviceId} does not support "${what}" (Google lists no ${caps.join(' or ')}).`,
			);
		}
		throw new UnsupportedError();
	}

	/**
	 * Devices of a child that take time limits (HA devices.time_limit_device_ids).
	 *
	 * @param cache - child cache
	 */
	private timeLimitDevices(cache: ChildCache): string[] {
		return cache.devices.filter(d => deviceSupports(d.capabilities, ...CAPS_TIME_LIMIT)).map(d => d.id);
	}

	/**
	 * Run a command. Returns the value to confirm with ack, undefined if the state is no command.
	 *
	 * @param parts - state id without namespace, split at the dots
	 * @param childId - Google id of the child
	 * @param cache - what the last poll found
	 * @param state - the new state
	 */
	private async runCommand(
		parts: string[],
		childId: string,
		cache: ChildCache,
		state: ioBroker.State,
	): Promise<ioBroker.StateValue | undefined> {
		const name = cache.child.name;
		const section = parts[2];
		const last = parts[parts.length - 1];
		const val = state.val;
		const bool = val === true || val === 'true' || val === 1 || val === '1';
		const text = typeof val === 'string' ? val : String(val ?? '');

		if (
			section === 'requests' &&
			(parts.length === 4 || (parts.length === 5 && /^\d+$/.test(parts[3]))) &&
			(last === 'approve' || last === 'deny')
		) {
			const slot = parts.length === 5 ? Number(parts[3]) : 0;
			if (slot && !bool) {
				return undefined;
			}
			const id = text.trim();
			const request = slot
				? (this.requestSlots.get(childId) ?? [])[slot - 1]
				: (this.requests.get(childId) ?? []).find(r => r.elementId === id || r.approvalId === id);
			if (!request) {
				throw new ActionError(
					slot
						? `no open request number ${slot} of ${name}`
						: `no open request "${id}" of ${name}, see requests.json`,
				);
			}
			if (!request.approvalId) {
				throw new ActionError(`the request "${request.name}" of ${name} cannot be answered here`);
			}
			await this.api.answerRequest(request.elementId, request.approvalId, childId, last === 'approve');
			this.log.info(`Request of ${name} for "${request.name}" ${last === 'approve' ? 'approved' : 'denied'}.`);
			this.requests.set(
				childId,
				(this.requests.get(childId) ?? []).filter(r => r !== request),
			);
			if (slot) {
				// confirm the button before its channel is renumbered or deleted
				await this.setState(parts.join('.'), true, true);
			}
			await this.writeRequests(cache.child);
			return slot ? undefined : id;
		}

		if (section === 'location' && last === 'refresh') {
			const child = cache.child;
			await this.updateLocation(child, true);
			// the device needs a moment for the fresh fix
			this.setTimeout(
				() =>
					void this.updateLocation(child, false).catch(e =>
						this.log.warn(`Location: ${(e as Error).message}`),
					),
				30000,
			);
			return true;
		}

		if (parts.length === 3) {
			switch (section) {
				case 'dailyLimitToday': {
					const minutes = minutesFrom(val);
					const how = await this.actions.setTodayDailyLimit(childId, this.timeLimitDevices(cache), minutes);
					this.log.info(
						how === 'override'
							? `Daily limit of today set to ${minutes} min on all devices of ${name}.`
							: `Daily limit of ${name} is off: only today's weekly quota was set to ${minutes} min.`,
					);
					return minutes;
				}
				case 'blockDeviceForSchool': {
					const result = await this.actions.blockDeviceForSchool(childId);
					this.log.info(
						`School mode for ${name}: ${result.blocked} apps blocked, ${result.unblocked} unblocked, ${result.failed.length} failed.`,
					);
					return val;
				}
				case 'unblockAllApps': {
					const result = await this.actions.unblockAllApps(childId);
					this.log.info(`${result.unblocked} apps of ${name} unblocked, ${result.failed.length} failed.`);
					return val;
				}
				case 'pauseApps':
				case 'resumeApps': {
					const packages = splitList(text);
					await this.pauseOrResume(childId, name, section === 'pauseApps', packages);
					return text;
				}
			}
			return undefined;
		}

		if (section === 'today' && parts.length === 4 && (last === 'setBedtime' || last === 'setSchoolTime')) {
			const window = parseWindow(text);
			if (last === 'setBedtime') {
				await this.actions.setBedtimeToday(childId, window[0], window[1]);
			} else {
				await this.actions.setSchoolTimeToday(childId, window[0], window[1]);
			}
			this.log.info(`${last === 'setBedtime' ? 'Bedtime' : 'School time'} of ${name} for today: ${text}.`);
			return text;
		}

		if (section === 'devices' && parts.length === 5) {
			const deviceId = await this.nativeId(parts.slice(0, 4).join('.'), 'deviceId');
			if (!deviceId) {
				throw new ActionError('unknown device');
			}
			switch (last) {
				case 'locked': {
					this.requireCapability(cache, deviceId, 'lock', CAP.onDemandLock);
					const bonusId = cache.limits.find(l => l.deviceId === deviceId)?.bonusOverrideId;
					await this.actions.setLocked(childId, deviceId, bool, bonusId);
					this.log.info(
						`Device ${parts[3]} of ${name} ${bool ? `locked${bonusId ? ' (running bonus cancelled)' : ''}` : 'unlocked'}.`,
					);
					return bool;
				}
				case 'addBonus': {
					this.requireCapability(cache, deviceId, 'time bonus', ...CAPS_BONUS);
					const minutes = Math.round(Number(val));
					if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) {
						await this.setState(parts.join('.'), 0, true);
						throw new ActionError(`Invalid time bonus "${String(val)}", use 1 to 1440 minutes.`);
					}
					const seen = await this.actions.addBonus(childId, deviceId, minutes);
					if (seen) {
						this.log.info(`Time bonus of ${minutes} min granted to ${name} on ${parts[3]}.`);
						// Google confirmed it: show it now, the read-back poll fills in the rest
						await this.setStateChangedAsync(`${parts.slice(0, 4).join('.')}.bonusRemaining`, minutes, true);
					} else {
						this.log.warn(
							`Google accepted the time bonus for ${parts[3]} of ${name} but does not show it applied.`,
						);
					}
					return minutes;
				}
				case 'cancelBonus': {
					this.requireCapability(cache, deviceId, 'time bonus', ...CAPS_BONUS);
					const count = await this.actions.cancelBonus(childId, deviceId);
					this.log.info(`${count} time bonus(es) of ${name} on ${parts[3]} cancelled.`);
					await this.setStateChangedAsync(`${parts.slice(0, 4).join('.')}.bonusRemaining`, 0, true);
					return val;
				}
				case 'ring':
					this.requireCapability(cache, deviceId, 'ring', CAP.ring);
					await this.actions.ring(childId, deviceId);
					this.log.info(`Device ${parts[3]} of ${name} is ringing.`);
					return val;
				case 'dailyLimit': {
					this.requireCapability(cache, deviceId, 'daily limit', ...CAPS_TIME_LIMIT);
					const minutes = minutesFrom(val);
					const how = await this.actions.setTodayDailyLimit(childId, [deviceId], minutes);
					this.log.info(
						how === 'override'
							? `Daily limit of today set to ${minutes} min for ${name} on ${parts[3]}.`
							: `Daily limit of ${name} is off: only today's weekly quota was set to ${minutes} min.`,
					);
					return minutes;
				}
			}
			return undefined;
		}

		if (section === 'settings' && parts.length === 4) {
			switch (last) {
				case 'dailyLimitEnabled': {
					const deleted = await this.actions.setDailyLimitEnabled(childId, bool);
					this.log.info(
						`Daily limit of ${name} switched ${bool ? 'on' : `off (${deleted} limit(s) of today removed)`}.`,
					);
					return bool;
				}
				case 'bedtimeEnabled':
					await this.actions.setBedtimeEnabled(childId, bool);
					this.log.info(`Bedtime of ${name} switched ${bool ? 'on' : 'off'} (weekly and today).`);
					return bool;
				case 'schoolTimeEnabled':
					await this.actions.setSchoolTimeEnabled(childId, bool);
					this.log.info(`School time of ${name} switched ${bool ? 'on' : 'off'} (weekly and today).`);
					return bool;
				case 'downtimeUnlimitedApps':
					await this.actions.setDowntimeUnlimitedApps(childId, bool);
					this.log.info(`Apps with unlimited time ${bool ? 'allowed' : 'blocked'} in downtime for ${name}.`);
					return bool;
				case 'contactRestriction': {
					const level = Math.round(Number(val));
					await this.actions.setContactRestriction(childId, level);
					this.log.info(`Calls and texts of ${name}: ${CONTACT_LEVELS[level]}.`);
					return level;
				}
			}
			return undefined;
		}

		if (section === 'schedule' && parts.length === 5) {
			const sub = parts[3];
			if (sub === 'dailyLimit') {
				const day = DAY_NAMES.indexOf(last);
				if (day < 1) {
					return undefined;
				}
				const minutes = minutesFrom(val);
				await this.actions.setWeeklyDailyLimit(childId, day, minutes, this.timeLimitDevices(cache));
				this.log.info(`Weekly daily limit of ${name} on ${last} set to ${minutes} min.`);
				return minutes;
			}
			const match = /^([a-z]+)(Start|End|Enabled|Windows)$/.exec(last);
			const day = match ? DAY_NAMES.indexOf(match[1]) : -1;
			if ((sub !== 'bedtime' && sub !== 'schoolTime') || !match || day < 1) {
				return undefined;
			}
			const what = sub === 'bedtime' ? 'Bedtime' : 'School time';
			if (match[2] === 'Enabled') {
				if (sub === 'bedtime') {
					await this.actions.setBedtimeDayEnabled(childId, day, bool);
				} else {
					await this.actions.setSchoolTimeDayEnabled(childId, day, bool);
				}
				this.log.info(`${what} of ${name} on ${match[1]} switched ${bool ? 'on' : 'off'}.`);
				return bool;
			}
			if (match[2] === 'Windows') {
				if (sub !== 'schoolTime') {
					return undefined;
				}
				const windows = splitList(text).map(parseWindow);
				await this.actions.setSchoolTimeWindows(childId, day, windows);
				const confirmed = windows.map(([s, e]) => `${formatHm(s)}-${formatHm(e)}`).join(',');
				this.log.info(`School time of ${name} on ${match[1]}: ${confirmed}.`);
				return confirmed;
			}
			const hm = parseHm(val);
			if (!hm) {
				throw new ActionError(`Invalid time "${String(val)}", use HH:MM`);
			}
			const bound = match[2] === 'Start' ? 'start' : 'end';
			if (sub === 'bedtime') {
				await this.actions.setWeeklyBedtime(childId, day, bound, hm);
			} else {
				await this.actions.setWeeklySchoolTime(childId, day, bound, hm);
			}
			const written = sub === 'bedtime' && bound === 'start' && hm[0] === 0 && hm[1] === 0 ? [23, 59] : hm;
			this.log.info(`${what} of ${name}: ${last} = ${formatHm(written as [number, number])}.`);
			return formatHm(written as [number, number]);
		}

		if (section === 'apps' && parts.length === 5) {
			const packageName = await this.nativeId(parts.slice(0, 4).join('.'), 'packageName');
			if (!packageName) {
				throw new ActionError('unknown app');
			}
			switch (last) {
				case 'blocked':
					await this.actions.setAppBlocked(childId, packageName, bool);
					this.log.info(`App ${packageName} of ${name} ${bool ? 'blocked' : 'unblocked'}.`);
					return bool;
				case 'alwaysAllowed':
					await this.actions.setAppAlwaysAllowed(childId, packageName, bool);
					this.log.info(
						`App ${packageName} of ${name} ${bool ? 'always allowed' : 'no longer always allowed'}.`,
					);
					return bool;
				case 'paused':
					await this.pauseOrResume(childId, name, bool, [packageName]);
					return packageName in (this.stored.paused[childId] ?? {});
				case 'dailyLimit': {
					const minutes = val === null || String(val).trim() === '' ? -1 : Math.round(Number(val));
					if (!Number.isFinite(minutes) || minutes < -1) {
						throw new ActionError(
							'use the limit in minutes, or -1 for no own limit (always allowed: apps.<app>.alwaysAllowed)',
						);
					}
					await this.actions.setAppLimit(childId, packageName, minutes);
					this.log.info(
						`App ${packageName} of ${name}: ${minutes >= 0 ? `limit ${minutes} min` : 'no own limit'}.`,
					);
					return minutes >= 0 ? minutes : -1;
				}
			}
			return undefined;
		}

		if (section === 'web' && parts.length === 4) {
			switch (last) {
				case 'filter':
					await this.actions.setWebFilter(childId, text);
					this.log.info(`Web filter of ${name} set to ${text}.`);
					return text;
				case 'allowSite':
				case 'blockSite':
					await this.actions.addSites(childId, last === 'allowSite' ? 'allow' : 'block', splitList(text));
					this.log.info(`Sites of ${name} ${last === 'allowSite' ? 'allowed' : 'blocked'}: ${text}.`);
					return text;
				case 'removeSite': {
					const result = await this.actions.removeSites(childId, splitList(text));
					this.log.info(
						`Sites of ${name} removed: ${result.removed.join(', ') || 'none'}${
							result.notListed.length ? `; not listed: ${result.notListed.join(', ')}` : ''
						}.`,
					);
					return text;
				}
				case 'syncSiteList':
					await this.syncSites(childId, name, text.trim());
					return text;
			}
			return undefined;
		}

		if (section === 'play' && parts.length === 4 && (last === 'approval' || last === 'appsRating')) {
			await this.actions.setPlaySetting(childId, last, text, cache.playCategory);
			this.log.info(`Google Play ${last} of ${name} set to ${text}.`);
			return text;
		}
		return undefined;
	}

	/**
	 * Pause or resume apps (HA pause_app / resume_app) and keep the saved settings.
	 *
	 * @param childId - child
	 * @param name - child name for the log
	 * @param pause - pause, else resume
	 * @param packages - package names (resume: empty = all)
	 */
	private async pauseOrResume(childId: string, name: string, pause: boolean, packages: string[]): Promise<void> {
		const saved = (this.stored.paused[childId] ??= {});
		try {
			if (pause) {
				if (!packages.length) {
					throw new ActionError('No app given');
				}
				const result = await this.actions.pauseApps(childId, packages, saved);
				this.log.info(
					`Apps of ${name} paused: ${result.paused.join(', ') || 'none'}${
						result.skipped.length ? `; blocked, left alone: ${result.skipped.join(', ')}` : ''
					}.`,
				);
			} else {
				const result = await this.actions.resumeApps(childId, packages, saved);
				this.log.info(
					`Apps of ${name} resumed: ${result.resumed.join(', ') || 'none'}${
						result.kept.length ? `; changed since the pause, kept: ${result.kept.join(', ')}` : ''
					}${result.skipped.length ? `; blocked, still paused: ${result.skipped.join(', ')}` : ''}.`,
				);
			}
		} finally {
			if (!Object.keys(saved).length) {
				delete this.stored.paused[childId];
			}
			await this.saveStored();
		}
	}

	/**
	 * Site list sync (HA sync_site_list): an https URL is downloaded (no redirects, at most 1 MiB), anything else
	 * is taken as the list itself; an empty value stops the sync and removes what it added.
	 *
	 * @param childId - child
	 * @param name - child name for the log
	 * @param source - URL, list or empty
	 */
	private async syncSites(childId: string, name: string, source: string): Promise<void> {
		const entry = this.stored.siteSync[childId] ?? { source: '', pushed: [] };
		const pushed = new Set(entry.pushed);
		try {
			if (!source) {
				const removed = await this.actions.stopSiteListSync(childId, pushed);
				delete this.stored.siteSync[childId];
				this.log.info(`Site list sync of ${name} stopped: ${removed} entries removed.`);
				return;
			}
			if (entry.source && entry.source !== source && pushed.size) {
				throw new ActionError('Another site list is synced: write an empty value first to stop it');
			}
			let text = source;
			if (/^[a-z]+:\/\//i.test(source)) {
				text = await downloadSiteList(source);
			} else {
				text = source.replace(/[\s,;]+/g, '\n');
			}
			const result = await this.actions.syncSiteList(childId, text, pushed);
			this.stored.siteSync[childId] = { source, pushed: [...pushed].sort() };
			this.log.info(
				`Site list sync of ${name}: ${result.domains} domains, added ${result.added}, removed ${result.removed}, skipped ${result.skipped} approved, ignored ${result.ignored}.`,
			);
		} finally {
			if (this.stored.siteSync[childId]) {
				this.stored.siteSync[childId].pushed = [...pushed].sort();
			}
			await this.saveStored();
		}
	}

	/**
	 * Lists for the settings page (selectSendTo) and the help for AI agents.
	 *
	 * @param obj - the message
	 */
	private onMessage(obj: ioBroker.Message): void {
		if (!obj?.command || !obj.callback) {
			return;
		}
		const reply = (result: unknown): void => {
			this.sendTo(obj.from, obj.command, result, obj.callback);
		};
		switch (obj.command) {
			case 'getChildren':
				reply(this.children.map(c => ({ label: c.name, value: c.id })));
				break;
			case 'getDevices': {
				let message: unknown = obj.message;
				if (typeof message === 'string') {
					try {
						message = JSON.parse(message);
					} catch {
						message = { child: message };
					}
				}
				const requested = (message as { child?: unknown } | null)?.child;
				const childFilter = typeof requested === 'string' ? requested : '';
				const list: { label: string; value: string }[] = [
					{ label: ANY_DEVICE[this.systemLanguage], value: '' },
				];
				if (childFilter) {
					for (const device of this.childDevices.get(childFilter) ?? []) {
						list.push({ label: device.name, value: device.id });
					}
				} else {
					for (const child of this.children) {
						for (const device of this.childDevices.get(child.id) ?? []) {
							list.push({ label: `${child.name}: ${device.name}`, value: device.id });
						}
					}
				}
				reply(list);
				break;
			}
			case 'getChildFolders':
				// for the web component: value = id of the child's device object
				reply(
					[...this.childIds.entries()].map(([childId, key]) => ({
						label: this.children.find(c => c.id === childId)?.name ?? key,
						value: `${this.namespace}.children.${key}`,
					})),
				);
				break;
			case 'help':
				reply({ help: HELP, commands: COMMANDS });
				break;
			case 'loginInput': {
				// input of the live view in the instance settings: only admin may operate the login browser, and the
				// typed text is never stored anywhere
				if (!isAdminSender(obj.from)) {
					this.log.warn(
						`Input for the login browser from ${obj.from} ignored: only the instance settings may send it.`,
					);
					reply({ error: 'Only admin may operate the login browser' });
					break;
				}
				this.session
					.input((obj.message ?? {}) as object, true)
					.then(ok => reply({ ok }))
					.catch((e: Error) => reply({ error: e.message }));
				break;
			}
			case 'checkPin': {
				const message = obj.message as { pin?: unknown } | null;
				const wasBlocked = this.pinGuard.blocked;
				const result = this.pinGuard.check((this.config.widgetPin || '').trim(), message?.pin);
				if (!wasBlocked && this.pinGuard.blocked) {
					this.log.warn('Too many wrong PINs in the widget, further tries are blocked for a few minutes.');
				}
				reply(result);
				break;
			}
			case 'getHealth': {
				const places = this.config.placesInstance;
				const rows = (this.config.placesMapping ?? []).filter(r => r.enabled).length;
				const check = places
					? this.getForeignObjectAsync(`system.adapter.${places}`).then(o => !!o)
					: Promise.resolve(false);
				check
					.catch(() => true)
					.then(placesExists =>
						reply(
							healthFindings({
								hasAccount: !!this.config.googleUsername,
								failedLogins: this.failedLogins,
								loggedIn: this.loggedIn,
								polled: this.polledOnce,
								browserMissing: this.session.browserMissing,
								browserLibrary: this.session.browserLibrary,
								children: this.children.length,
								placesInstance: places,
								placesRows: this.config.location ? rows : 0,
								placesExists,
							}),
						),
					)
					.catch(() => reply([]));
				break;
			}
			default:
				reply({ error: `Unknown command ${obj.command}` });
		}
	}

	private onUnload(callback: () => void): void {
		this.unloading = true;
		if (this.pollTimer) {
			this.clearTimeout(this.pollTimer);
			this.pollTimer = undefined;
		}
		// close the login browser, but never wait longer than 2 s
		const stopped = Promise.all([
			this.setState('info.connection', false, true).catch(() => undefined),
			this.session?.stop().catch(() => undefined),
		]);
		const limit = new Promise<void>(resolve => {
			this.unloadTimer = globalThis.setTimeout(resolve, 2000);
		});
		void Promise.race([stopped, limit]).finally(() => {
			globalThis.clearTimeout(this.unloadTimer);
			callback();
		});
	}
}

/** A command the device does not support (already logged). */
class UnsupportedError extends Error {}

/**
 * Split a comma, semicolon or whitespace separated list.
 *
 * @param text - list
 */
function splitList(text: string): string[] {
	return text
		.split(/[\s,;]+/)
		.map(t => t.trim())
		.filter(Boolean);
}

/**
 * "HH:MM-HH:MM" to a window.
 *
 * @param text - window
 */
function parseWindow(text: string): [[number, number], [number, number]] {
	const [a, b] = text.split('-');
	const start = parseHm(a?.trim());
	const end = parseHm(b?.trim());
	if (!start || !end) {
		throw new ActionError(`Invalid window "${text}", use HH:MM-HH:MM`);
	}
	return [start, end];
}

const MAX_LIST_BYTES = 1024 * 1024;

/**
 * Download a site list as HA does: https only, no redirects, at most 1 MiB.
 *
 * @param url - https URL
 */
async function downloadSiteList(url: string): Promise<string> {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		throw new ActionError(`Invalid URL "${url}"`);
	}
	if (parsed.protocol !== 'https:') {
		throw new ActionError('The site list URL must start with https://');
	}
	let response: Response;
	try {
		response = await fetch(parsed, { redirect: 'manual', signal: AbortSignal.timeout(60000) });
	} catch (e) {
		throw new ActionError(`Could not download the site list: ${(e as Error).message}`);
	}
	if (response.status >= 300 && response.status < 400) {
		throw new ActionError('The site list URL redirects, use the final https:// address');
	}
	if (!response.ok) {
		throw new ActionError(`Could not download the site list: HTTP ${response.status}`);
	}
	const declared = Number(response.headers.get('content-length'));
	if (declared > MAX_LIST_BYTES) {
		throw new ActionError('The site list is larger than 1 MiB');
	}
	// read in chunks and stop at the limit, also when the server sends no content-length
	const chunks: Buffer[] = [];
	let size = 0;
	if (response.body) {
		const reader = response.body.getReader();
		for (;;) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			size += value.length;
			if (size > MAX_LIST_BYTES) {
				await reader.cancel();
				throw new ActionError('The site list is larger than 1 MiB');
			}
			chunks.push(Buffer.from(value));
		}
	}
	return Buffer.concat(chunks)
		.toString('utf8')
		.replace(/^\uFEFF/, '');
}

if (require.main !== module) {
	// Export the constructor in compact mode
	module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new Familylink(options);
} else {
	// otherwise start the instance directly
	(() => new Familylink())();
}
