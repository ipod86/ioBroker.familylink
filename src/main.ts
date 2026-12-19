/*
 * Google Family Link adapter for ioBroker.
 *
 * The Family Link API is not public. Endpoints and payloads follow HAFamilyLink (MIT,
 * https://github.com/noiwid/HAFamilyLink), the Google login follows ioBroker.google-sharedlocations2 (MIT).
 */
import * as utils from '@iobroker/adapter-core';
import { ActionError, FamilyLinkActions } from './lib/actions';
import { ApiError, FamilyLinkApi, SessionExpiredError, type SessionCookie } from './lib/api';
import { firstName, IdAllocator, isLegacyChildKey, isLegacyDeviceKey } from './lib/ids';
import {
	appsPerDevice,
	formatDuration,
	parseAppliedLimits,
	parseApps,
	parseChildren,
	parseContactRestriction,
	parseDeviceDetails,
	parseDevices,
	parseLocation,
	parseNotifications,
	parsePlayCategory,
	parseScreenTime,
	parseSettingChoice,
	parseWebsites,
	remainingMinutes,
	type Child,
	type ChildApp,
	type DeviceAppEntry,
	type DeviceDetails,
	type DeviceLimits,
	type WebsiteRestrictions,
} from './lib/parse';
import { WEB_FILTER_READ_NAMES } from './lib/payloads';
import {
	DAY_NAMES,
	formatHm,
	isoWeekday,
	nextRestriction,
	parseHm,
	parseTimeLimit,
	parseTodayWindows,
	type TimeLimitInfo,
	type TodayWindow,
	type TodayWindows,
	type WindowSlot,
} from './lib/schedule';
import { GoogleSession, isNetworkError } from './lib/session';

/** Delays between failed logins, so a broken login does not hammer Google. */
const LOGIN_RETRY_DELAYS_MS = [5, 15, 60, 180].map(min => min * 60000);
/** Refresh the cookies with the browser once a day, as Google rotates them. */
const BROWSER_REFRESH_MS = 24 * 60 * 60 * 1000;
/** Settings that rarely change (contacts, web filter, Google Play, notifications) are read every 30 minutes. */
const SETTINGS_REFRESH_MS = 30 * 60 * 1000;
const MAX_INTERVAL_MIN = 35791;
const DAY_MS = 24 * 60 * 60 * 1000;

const CONTACT_LEVELS: Record<number, string> = {
	0: 'Not set (anyone)',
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
}

class Familylink extends utils.Adapter {
	private api!: FamilyLinkApi;
	private actions!: FamilyLinkActions;
	private session!: GoogleSession;
	private pollTimer: ioBroker.Timeout | undefined;
	private polling = false;
	private pollAgain = false;
	private unloading = false;
	private failedLogins = 0;
	private lastLoginAttempt = 0;
	private lastBrowserRefresh = 0;
	private loggedIn = false;
	private legacyCleaned = false;
	private notificationsReadAt = 0;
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
	/** last location timestamp sent to places, per child */
	private readonly placesSent = new Map<string, number>();
	/** last logged error, so the same error is not repeated every poll */
	private lastError = '';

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
		this.api = new FamilyLinkApi((endpoint, childId, data) => void this.storeRaw(endpoint, childId, data));
		this.actions = new FamilyLinkActions(this.api);
		this.session = new GoogleSession(this, utils.getAbsoluteInstanceDataDir(this), cookies =>
			this.isSessionWorking(cookies),
		);
		await this.session.load();
		this.api.setCookies(this.session.cookies);
		await this.loadIdMaps();
		this.subscribeStates('info.login');
		this.subscribeStates('children.*');
		if (!this.config.rawData) {
			await this.delObjectAsync('raw', { recursive: true }).catch(() => undefined);
		}
		// random start delay, so not every installation asks Google at the same second
		this.schedulePoll(Math.floor(Math.random() * 10000) + 2000);
	}

	private intervalMs(): number {
		const minutes = Math.min(Math.max(Math.round(Number(this.config.pollInterval) || 5), 1), MAX_INTERVAL_MIN);
		return minutes * 60000;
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
			void this.poll().finally(() => this.schedulePoll(this.intervalMs()));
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

	private async ensureLogin(force = false): Promise<boolean> {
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
			const next = LOGIN_RETRY_DELAYS_MS[Math.min(this.failedLogins - 1, LOGIN_RETRY_DELAYS_MS.length - 1)];
			this.log.warn(
				`Could not log in to Google (${this.failedLogins} failed attempts), next try in ${next / 60000} min.`,
			);
		}
		return ok;
	}

	private async setConnected(connected: boolean): Promise<void> {
		this.loggedIn = connected;
		await this.setStateChangedAsync('info.connection', connected, true);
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
			if (parts.length === 1 && childId && !isLegacyChildKey(parts[0])) {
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
			if (parts[1] === 'devices' && native.deviceId && !isLegacyDeviceKey(parts[2])) {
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
			this.children = parseChildren(members);
			this.log.debug(`Supervised children: ${this.children.map(c => c.name).join(', ') || 'none'}`);
			if (!this.children.length) {
				this.logOnce('warn', 'Family Link lists no supervised child for this account. Is it a parent account?');
			}
			await this.loadIdMaps();
			for (const child of this.children) {
				await this.updateChild(child);
			}
			await this.updateNotifications();
			await this.setState('info.lastUpdate', Date.now(), true);
			if (!this.legacyCleaned && this.children.length) {
				this.legacyCleaned = true;
				await this.deleteLegacyObjects();
			}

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
				this.logOnce('warn', `Google is not reachable: ${(e as Error).message}`);
			} else {
				this.logOnce('error', `Polling Family Link failed: ${(e as Error).message}`);
			}
		} finally {
			this.polling = false;
			if (this.pollAgain && !this.unloading) {
				this.pollAgain = false;
				this.schedulePoll(1000);
			}
		}
	}

	/** Delete children and devices of the old development versions, which used the Google ids as object ids. */
	private async deleteLegacyObjects(): Promise<void> {
		const prefix = `${this.namespace}.children.`;
		const range = { startkey: prefix, endkey: `${prefix}香` };
		const legacy = new Set<string>();
		for (const type of ['device', 'channel', 'folder'] as const) {
			const view = await this.getObjectViewAsync('system', type, range);
			for (const row of view.rows) {
				const parts = row.id.slice(prefix.length).split('.');
				if (isLegacyChildKey(parts[0])) {
					legacy.add(`children.${parts[0]}`);
				} else if (parts.length === 3 && parts[1] === 'devices' && isLegacyDeviceKey(parts[2])) {
					legacy.add(`children.${parts.join('.')}`);
				}
			}
		}
		for (const id of legacy) {
			this.log.info(`Deleting ${id} of an older version (object ids are names now).`);
			await this.delObjectAsync(id, { recursive: true }).catch(e =>
				this.log.warn(`Could not delete ${id}: ${(e as Error).message}`),
			);
			this.forget(id);
		}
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
			this.log.debug(`${what} not available: ${(e as Error).message}`);
			return undefined;
		}
	}

	private async updateChild(child: Child): Promise<void> {
		const base = this.childBase(child);
		const cache: ChildCache = this.cache.get(child.id) ?? { child, settingsReadAt: 0 };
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
		const limitsRaw = await this.api.getAppliedTimeLimits(child.id);
		const applied = parseAppliedLimits(limitsRaw, now);
		const timeLimitRaw = await this.optional('timeLimit', () => this.api.getTimeLimit(child.id));
		const timeLimit = timeLimitRaw === undefined ? undefined : parseTimeLimit(timeLimitRaw);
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
			.map(([pkg, seconds]) => ({ app: pkg, name: appNames[pkg] ?? pkg, minutes: Math.round(seconds / 60) }));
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
			if (row) {
				windows.push(parseTodayWindows(row, now, timeLimit));
			}
			await this.updateDevice(
				`${base}.devices.${dKey}`,
				deviceId,
				name,
				device,
				applied.find(a => a.deviceId === deviceId),
				details.find(d => d.id === deviceId),
				Math.round((screen.perDevice[deviceId] ?? 0) / 60),
				appsByDevice.get(deviceId) ?? [],
			);
		}
		this.childDevices.set(child.id, deviceList);
		if (devices.length && devicesRaw !== undefined) {
			const known = new Set([...seen, ...details.map(d => d.id)]);
			for (const [deviceId, dKey] of allocator.entries()) {
				if (!known.has(deviceId)) {
					this.log.info(`Device ${dKey} of ${child.name} is no longer in Family Link, deleting its states.`);
					await this.delObjectAsync(`${base}.devices.${dKey}`, { recursive: true }).catch(() => undefined);
					this.forget(`${base}.devices.${dKey}`);
					allocator.remove(deviceId);
				}
			}
		}

		await this.updateToday(base, now, windows, timeLimit);
		if (timeLimit) {
			await this.updateSchedule(base, timeLimit);
		}
		await this.updateSettings(base, timeLimit);
		await this.updateApps(base, child, apps, screen.perApp, now, deviceList);

		if (Date.now() - cache.settingsReadAt > SETTINGS_REFRESH_MS) {
			cache.settingsReadAt = Date.now();
			await this.updateRareSettings(base, cache);
		}

		if (this.config.location) {
			await this.updateLocation(child, false);
		}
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
	}

	private async updateDevice(
		dBase: string,
		deviceId: string,
		name: string,
		device: { model: string; lastActivity: number } | undefined,
		limit: DeviceLimits | undefined,
		detail: DeviceDetails | undefined,
		screenMinutes: number,
		deviceApps: DeviceAppEntry[],
	): Promise<void> {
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
			`${dBase}.screenTimeToday`,
			{ name: 'Screen time today', type: 'number', role: 'value', unit: 'min', ...RO },
			screenMinutes,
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
			`${dBase}.dailyLimitEnabled`,
			{ name: 'Daily limit active today', type: 'boolean', role: 'indicator', ...RO },
			limit?.dailyLimitEnabled ?? false,
		);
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
			limit?.dailyLimitMinutes ?? 0,
		);
		const remaining = limit ? remainingMinutes(limit) : null;
		await this.writeState(
			`${dBase}.remaining`,
			{ name: 'Time left today (empty = no limit)', type: 'number', role: 'value', unit: 'min', ...RO },
			remaining,
		);
		await this.writeState(
			`${dBase}.dailyLimitReached`,
			{ name: 'Daily limit reached', type: 'boolean', role: 'indicator', ...RO },
			remaining !== null && remaining <= 0,
		);
		await this.writeState(
			`${dBase}.bonusRemaining`,
			{ name: 'Time bonus left', type: 'number', role: 'value', unit: 'min', ...RO },
			limit?.bonusMinutes ?? 0,
		);
		await this.writeState(
			`${dBase}.locked`,
			{ name: 'Device locked (write true to lock, false to unlock)', type: 'boolean', role: 'switch', ...RW },
			limit?.locked ?? false,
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
			`${dBase}.appCount`,
			{ name: 'Number of apps on the device', type: 'number', role: 'value', ...RO },
			deviceApps.length,
		);
		await this.writeState(
			`${dBase}.apps`,
			{
				name: 'Apps on the device (settings apply to the whole child)',
				type: 'string',
				role: 'json',
				...RO,
			},
			JSON.stringify(deviceApps),
		);
		await this.writeState(
			`${dBase}.cancelBonus`,
			{ name: 'Cancel the time bonuses of today', type: 'boolean', role: 'button', read: false, write: true },
			undefined,
		);
		await this.writeState(
			`${dBase}.ring`,
			{ name: 'Let the device ring', type: 'boolean', role: 'button', read: false, write: true },
			undefined,
		);
		if (detail) {
			await this.writeState(
				`${dBase}.battery`,
				{ name: 'Battery', type: 'number', role: 'value.battery', unit: '%', ...RO },
				detail.battery ?? null,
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

	private async updateToday(
		base: string,
		now: Date,
		windows: TodayWindows[],
		timeLimit: TimeLimitInfo | undefined,
	): Promise<void> {
		const tBase = `${base}.today`;
		await this.ensureObject(tBase, 'channel', 'Today');
		const pick = (kind: 'bedtime' | 'schooltime'): TodayWindow =>
			windows.map(w => w[kind]).find(w => w.active) ??
			windows.map(w => w[kind]).find(w => w.start !== undefined) ?? { enabledToday: false, active: false };
		for (const [kind, prefix, label] of [
			['bedtime', 'bedtime', 'Bedtime'],
			['schooltime', 'schoolTime', 'School time'],
		] as const) {
			const window = pick(kind);
			await this.writeState(
				`${tBase}.${prefix}EnabledToday`,
				{ name: `${label} applies today`, type: 'boolean', role: 'indicator', ...RO },
				windows.some(w => w[kind].enabledToday),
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

	private async updateSchedule(base: string, info: TimeLimitInfo): Promise<void> {
		const sBase = `${base}.schedule`;
		await this.ensureObject(sBase, 'channel', 'Weekly schedule');
		const slots = (list: WindowSlot[], day: number): { start: string; end: string; enabled: boolean }[] =>
			list
				.filter(s => s.day === day)
				.map(s => ({ start: formatHm(s.start), end: formatHm(s.end), enabled: s.enabled }));
		const week = DAY_NAMES.slice(1).map((dayName, index) => {
			const limit = info.dailyLimit.find(d => d.day === index + 1);
			return {
				day: dayName,
				dailyLimitMinutes: limit?.minutes ?? null,
				dailyLimitEnabled: limit?.enabled ?? false,
				bedtime: slots(info.bedtime, index + 1),
				schoolTime: slots(info.schoolTime, index + 1),
			};
		});
		await this.writeState(
			`${sBase}.json`,
			{ name: 'Weekly schedule', type: 'string', role: 'json', ...RO },
			JSON.stringify(week),
		);
		await this.ensureObject(`${sBase}.dailyLimit`, 'channel', 'Daily limit per weekday');
		await this.ensureObject(`${sBase}.bedtime`, 'channel', 'Bedtime per weekday');
		await this.ensureObject(`${sBase}.schoolTime`, 'channel', 'School time per weekday');
		for (let day = 1; day <= 7; day++) {
			const dayName = DAY_NAMES[day];
			const label = dayName[0].toUpperCase() + dayName.slice(1);
			await this.writeState(
				`${sBase}.dailyLimit.${dayName}`,
				{ name: `Daily limit ${label}`, type: 'number', role: 'level', unit: 'min', min: 0, max: 1440, ...RW },
				info.dailyLimit.find(d => d.day === day)?.minutes ?? null,
			);
			for (const [channel, list, what] of [
				['bedtime', info.bedtime, 'Bedtime'],
				['schoolTime', info.schoolTime, 'School time'],
			] as const) {
				const slot = list.find(s => s.day === day);
				await this.writeState(
					`${sBase}.${channel}.${dayName}Start`,
					{ name: `${what} ${label} start (HH:MM)`, type: 'string', role: 'text', ...RW },
					slot ? formatHm(slot.start) : '',
				);
				await this.writeState(
					`${sBase}.${channel}.${dayName}End`,
					{ name: `${what} ${label} end (HH:MM)`, type: 'string', role: 'text', ...RW },
					slot ? formatHm(slot.end) : '',
				);
				await this.writeState(
					`${sBase}.${channel}.${dayName}Enabled`,
					{ name: `${what} ${label} on`, type: 'boolean', role: 'indicator', ...RO },
					slot?.enabled ?? false,
				);
			}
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
					role: 'level.mode',
					states: CONTACT_LEVELS,
					...RW,
				},
				parseContactRestriction(contacts) ?? null,
			);
		}

		const websites = await this.optional('websites', () => this.api.getWebsites(childId));
		if (websites !== undefined) {
			const lists = parseWebsites(websites, WEB_FILTER_READ_NAMES);
			cache.websites = lists;
			const wBase = `${base}.web`;
			await this.ensureObject(wBase, 'channel', 'Chrome and web');
			await this.writeState(
				`${wBase}.filter`,
				{ name: 'Web filter', type: 'string', role: 'level.mode', states: WEB_FILTER_STATES, ...RW },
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
				['allowSite', 'Allow a site (write e.g. example.com)'],
				['blockSite', 'Block a site (write e.g. example.com)'],
				['removeSite', 'Remove a site from the lists'],
			]) {
				await this.writeState(`${wBase}.${id}`, { name: what, type: 'string', role: 'text', ...RW }, undefined);
			}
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
		await this.writeState(id, { name, type: 'string', role: 'level.mode', states: options, ...RW }, undefined);
		const json = JSON.stringify(options);
		if (this.statesLists.get(id) !== json) {
			// clear the old list first, extendObject merges objects
			await this.extendObjectAsync(id, { common: { states: null } });
			await this.extendObjectAsync(id, { common: { states: options } });
			this.statesLists.set(id, json);
		}
		await this.setStateChangedAsync(id, value, true);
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
				})),
			);
		const groups: [string, string, string, ChildApp[]][] = [
			['count', 'all', 'apps', apps],
			['blockedCount', 'blocked', 'blocked apps', apps.filter(a => a.blocked)],
			['alwaysAllowedCount', 'alwaysAllowed', 'always allowed apps', apps.filter(a => a.alwaysAllowed)],
			['limitedCount', 'limited', 'apps with an own limit', apps.filter(a => a.limitMinutes !== undefined)],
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
				`${aBase}.usageToday`,
				{ name: 'Used today', type: 'number', role: 'value', unit: 'min', ...RO },
				Math.round((usage[app.packageName] ?? 0) / 60),
			);
		}
		if (apps.length) {
			for (const [pkg, aKey] of allocator.entries()) {
				if (!current.has(pkg)) {
					this.log.debug(`App ${pkg} of ${child.name} is gone, deleting its states.`);
					await this.delObjectAsync(`${base}.apps.${aKey}`, { recursive: true }).catch(() => undefined);
					this.forget(`${base}.apps.${aKey}`);
					allocator.remove(pkg);
				}
			}
		}
	}

	private async updateNotifications(): Promise<void> {
		if (Date.now() - this.notificationsReadAt < SETTINGS_REFRESH_MS) {
			return;
		}
		this.notificationsReadAt = Date.now();
		const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
		const data = await this.optional('notificationElements', () => this.api.getNotifications(timeZone));
		if (data === undefined) {
			return;
		}
		const notifications = parseNotifications(data).map(n => ({
			...n,
			child: this.children.find(c => c.id === n.childId)?.name ?? '',
		}));
		await this.ensureObject('notifications', 'channel', 'Notifications of the parent account');
		await this.writeState(
			'notifications.json',
			{ name: 'Notifications (newest first)', type: 'string', role: 'json', ...RO },
			JSON.stringify(notifications),
		);
		const latest = notifications[0];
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
			if (this.placesSent.get(key) === timestamp) {
				continue;
			}
			this.placesSent.set(key, timestamp);
			this.log.debug(`Sending the location of ${child.name} (device ${deviceId}) as "${user}" to ${instance}.`);
			try {
				await this.sendToAsync(instance, 'send', { user, latitude, longitude, timestamp }, { timeout: 10000 });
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
		await this.setObjectNotExistsAsync(id, { type, common: { name }, native });
		await this.extendObjectAsync(id, { common: { name }, native });
		this.ensured.add(id);
	}

	/**
	 * Create the state once and write the value if it changed.
	 *
	 * @param id - state id
	 * @param common - common part of the object
	 * @param value - value to write, undefined = only create the object
	 */
	private async writeState(id: string, common: StateDef, value: ioBroker.StateValue | undefined): Promise<void> {
		if (!this.ensured.has(id)) {
			await this.setObjectNotExistsAsync(id, { type: 'state', common, native: {} });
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
				const key = childId.replace(this.FORBIDDEN_CHARS, '_').replace(/[.\s]/g, '_');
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
			if (local === 'info.login') {
				this.log.info('New Google login requested.');
				if (await this.ensureLogin(true)) {
					await this.poll();
				}
				return;
			}
			if (!this.loggedIn) {
				this.log.warn(`Cannot execute ${local}: not logged in to Family Link.`);
				return;
			}
			const parts = local.split('.');
			if (parts[0] !== 'children' || parts.length < 4) {
				return;
			}
			const childId = await this.nativeId(`children.${parts[1]}`, 'childId');
			const cache = this.cache.get(childId);
			if (!childId || !cache) {
				this.log.warn(`Cannot execute ${local}: unknown child.`);
				return;
			}
			const confirmed = await this.runCommand(parts, childId, cache, state);
			if (confirmed === undefined) {
				return;
			}
			await this.setState(local, confirmed, true);
			if (parts[2] === 'web' || parts[2] === 'play' || parts[3] === 'contactRestriction') {
				cache.settingsReadAt = 0;
			}
			// read back what Google applied
			this.schedulePoll(5000);
		} catch (e) {
			if (e instanceof ActionError) {
				this.log.warn(`${local}: ${e.message}`);
			} else {
				this.log.error(`Command ${local} failed: ${(e as Error).message}`);
			}
			// confirm with the real value at the next poll
			this.schedulePoll(2000);
		}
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
			return undefined;
		}

		if (section === 'devices' && parts.length === 5) {
			const deviceId = await this.nativeId(parts.slice(0, 4).join('.'), 'deviceId');
			if (!deviceId) {
				throw new ActionError('unknown device');
			}
			switch (last) {
				case 'locked':
					await this.api.setDeviceLock(childId, deviceId, bool);
					this.log.info(`Device ${parts[3]} of ${name} ${bool ? 'locked' : 'unlocked'}.`);
					return bool;
				case 'addBonus': {
					const minutes = Math.round(Number(val));
					if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) {
						await this.setState(parts.join('.'), 0, true);
						throw new ActionError(`Invalid time bonus "${String(val)}", use 1 to 1440 minutes.`);
					}
					await this.api.addTimeBonus(childId, deviceId, minutes);
					this.log.info(`Time bonus of ${minutes} min granted to ${name} on ${parts[3]}.`);
					return minutes;
				}
				case 'cancelBonus': {
					const count = await this.actions.cancelBonus(childId, deviceId);
					this.log.info(`${count} time bonus(es) of ${name} on ${parts[3]} cancelled.`);
					return val;
				}
				case 'ring':
					await this.actions.ring(childId, deviceId);
					this.log.info(`Device ${parts[3]} of ${name} is ringing.`);
					return val;
				case 'dailyLimit': {
					const minutes = Math.round(Number(val));
					await this.actions.setTodayDailyLimit(childId, deviceId, minutes);
					this.log.info(`Daily limit of today set to ${minutes} min for ${name} on ${parts[3]}.`);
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
				const minutes = Math.round(Number(val));
				await this.actions.setWeeklyDailyLimit(childId, day, minutes);
				this.log.info(`Weekly daily limit of ${name} on ${last} set to ${minutes} min.`);
				return minutes;
			}
			const match = /^([a-z]+)(Start|End)$/.exec(last);
			const day = match ? DAY_NAMES.indexOf(match[1]) : -1;
			if ((sub !== 'bedtime' && sub !== 'schoolTime') || !match || day < 1) {
				return undefined;
			}
			const hm = parseHm(val);
			if (!hm) {
				throw new ActionError(`Invalid time "${String(val)}", use HH:MM`);
			}
			const [start, end] = match[2] === 'Start' ? [hm, undefined] : [undefined, hm];
			if (sub === 'bedtime') {
				await this.actions.setWeeklyBedtime(childId, day, start, end);
			} else {
				await this.actions.setWeeklySchoolTime(childId, day, start, end);
			}
			this.log.info(`${sub === 'bedtime' ? 'Bedtime' : 'School time'} of ${name}: ${last} = ${formatHm(hm)}.`);
			return formatHm(hm);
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
				case 'dailyLimit': {
					const minutes = val === null || val === '' ? -1 : Math.round(Number(val));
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
			if (last === 'filter') {
				await this.actions.setWebFilter(childId, String(val));
				this.log.info(`Web filter of ${name} set to ${String(val)}.`);
				return String(val);
			}
			const actions: Record<string, 'allow' | 'block' | 'remove'> = {
				allowSite: 'allow',
				blockSite: 'block',
				removeSite: 'remove',
			};
			const action = actions[last];
			if (!action) {
				return undefined;
			}
			const site = typeof val === 'string' ? val : String(val ?? '');
			await this.actions.changeSite(childId, action, site, cache.websites ?? { approved: [], blocked: [] });
			this.log.info(`Site ${site} of ${name}: ${action}.`);
			return site;
		}

		if (section === 'play' && parts.length === 4 && (last === 'approval' || last === 'appsRating')) {
			await this.actions.setPlaySetting(childId, last, String(val), cache.playCategory);
			this.log.info(`Google Play ${last} of ${name} set to ${String(val)}.`);
			return String(val);
		}
		return undefined;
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
				const list: { label: string; value: string }[] = [{ label: 'Any device', value: '' }];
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
			case 'help':
				reply({
					commands: {
						getChildren: 'List of the supervised children as [{label, value}] (value = child id)',
						getDevices:
							'List of the devices as [{label, value}] (value = device id). The message {child: <child id>} limits it to one child.',
					},
				});
				break;
			default:
				reply({ error: `Unknown command ${obj.command}` });
		}
	}

	private onUnload(callback: () => void): void {
		this.unloading = true;
		try {
			if (this.pollTimer) {
				this.clearTimeout(this.pollTimer);
				this.pollTimer = undefined;
			}
			void this.setState('info.connection', false, true);
			void this.session?.stop();
		} finally {
			callback();
		}
	}
}

if (require.main !== module) {
	// Export the constructor in compact mode
	module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new Familylink(options);
} else {
	// otherwise start the instance directly
	(() => new Familylink())();
}
