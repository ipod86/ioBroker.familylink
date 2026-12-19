/*
 * Google Family Link adapter for ioBroker.
 *
 * The Family Link API is not public. Endpoints and payloads follow HAFamilyLink (MIT,
 * https://github.com/noiwid/HAFamilyLink), the Google login follows ioBroker.google-sharedlocations2 (MIT).
 */
import * as utils from '@iobroker/adapter-core';
import { ApiError, FamilyLinkApi, SessionExpiredError, type SessionCookie } from './lib/api';
import { GoogleSession, isNetworkError } from './lib/session';
import {
	parseAppliedLimits,
	parseAppNames,
	parseChildren,
	parseDevices,
	parseLocation,
	parseScreenTime,
	remainingMinutes,
	type Child,
} from './lib/parse';

/** Delays between failed logins, so a broken login does not hammer Google. */
const LOGIN_RETRY_DELAYS_MS = [5, 15, 60, 180].map(min => min * 60000);
/** Refresh the cookies with the browser once a day, as Google rotates them. */
const BROWSER_REFRESH_MS = 24 * 60 * 60 * 1000;
const MAX_INTERVAL_MIN = 35791;

type StateDef = Omit<ioBroker.StateCommon, 'name'> & { name: string };

class Familylink extends utils.Adapter {
	private api!: FamilyLinkApi;
	private session!: GoogleSession;
	private pollTimer: ioBroker.Timeout | undefined;
	private polling = false;
	private unloading = false;
	private failedLogins = 0;
	private lastLoginAttempt = 0;
	private lastBrowserRefresh = 0;
	private loggedIn = false;
	private children: Child[] = [];
	/** devices per child id, for the settings page */
	private readonly childDevices = new Map<string, { id: string; name: string }[]>();
	/** state ids that exist, to create objects only once */
	private readonly ensured = new Set<string>();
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
		this.session = new GoogleSession(this, utils.getAbsoluteInstanceDataDir(this), cookies =>
			this.isSessionWorking(cookies),
		);
		await this.session.load();
		this.api.setCookies(this.session.cookies);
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

	private async poll(): Promise<void> {
		if (this.polling) {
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
			for (const child of this.children) {
				await this.updateChild(child);
			}
			await this.setState('info.lastUpdate', Date.now(), true);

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
		}
	}

	private childBase(child: Child): string {
		return `children.${this.clean(child.id)}`;
	}

	private clean(id: string): string {
		return id.replace(this.FORBIDDEN_CHARS, '_').replace(/[.\s]/g, '_');
	}

	private async updateChild(child: Child): Promise<void> {
		const base = this.childBase(child);
		await this.ensureObject(base, 'device', child.name);
		await this.writeState(
			`${base}.name`,
			{ name: 'Name', type: 'string', role: 'text', read: true, write: false },
			child.name,
		);

		const usage = await this.api.getAppsAndUsage(child.id);
		const now = new Date();
		const devices = parseDevices(usage);
		this.childDevices.set(
			child.id,
			devices.map(d => ({ id: d.id, name: d.name })),
		);
		const appNames = parseAppNames(usage);
		const screen = parseScreenTime(usage, now);
		const limits = await this.api.getAppliedTimeLimits(child.id);
		const applied = parseAppliedLimits(limits, now);

		await this.writeState(
			`${base}.screenTimeToday`,
			{
				name: 'Screen time today (all devices)',
				type: 'number',
				role: 'value',
				unit: 'min',
				read: true,
				write: false,
			},
			Math.round(screen.total / 60),
		);
		const apps = Object.entries(screen.perApp)
			.sort((a, b) => b[1] - a[1])
			.map(([pkg, seconds]) => ({ app: pkg, name: appNames[pkg] ?? pkg, minutes: Math.round(seconds / 60) }));
		await this.writeState(
			`${base}.appsToday`,
			{ name: 'Screen time per app today', type: 'string', role: 'json', read: true, write: false },
			JSON.stringify(apps),
		);

		await this.ensureObject(`${base}.devices`, 'folder', 'Devices');
		const knownIds = new Set([...devices.map(d => d.id), ...applied.map(a => a.deviceId)]);
		for (const deviceId of knownIds) {
			const device = devices.find(d => d.id === deviceId);
			const limit = applied.find(a => a.deviceId === deviceId);
			const dBase = `${base}.devices.${this.clean(deviceId)}`;
			await this.ensureObject(dBase, 'channel', device?.name ?? deviceId, { deviceId });
			await this.writeState(
				`${dBase}.name`,
				{ name: 'Device name', type: 'string', role: 'info.name', read: true, write: false },
				device?.name ?? '',
			);
			await this.writeState(
				`${dBase}.model`,
				{ name: 'Model', type: 'string', role: 'info.model', read: true, write: false },
				device?.model ?? '',
			);
			await this.writeState(
				`${dBase}.lastActivity`,
				{ name: 'Last activity', type: 'number', role: 'value.time', read: true, write: false },
				device?.lastActivity || null,
			);
			await this.writeState(
				`${dBase}.screenTimeToday`,
				{ name: 'Screen time today', type: 'number', role: 'value', unit: 'min', read: true, write: false },
				Math.round((screen.perDevice[deviceId] ?? 0) / 60),
			);
			await this.writeState(
				`${dBase}.usedToday`,
				{
					name: 'Time used today (counted for the daily limit)',
					type: 'number',
					role: 'value',
					unit: 'min',
					read: true,
					write: false,
				},
				limit?.usedMinutes ?? null,
			);
			await this.writeState(
				`${dBase}.dailyLimitEnabled`,
				{ name: 'Daily limit active today', type: 'boolean', role: 'indicator', read: true, write: false },
				limit?.dailyLimitEnabled ?? false,
			);
			await this.writeState(
				`${dBase}.dailyLimit`,
				{ name: 'Daily limit today', type: 'number', role: 'value', unit: 'min', read: true, write: false },
				limit?.dailyLimitMinutes ?? 0,
			);
			await this.writeState(
				`${dBase}.remaining`,
				{
					name: 'Time left today (empty = no limit)',
					type: 'number',
					role: 'value',
					unit: 'min',
					read: true,
					write: false,
				},
				limit ? remainingMinutes(limit) : null,
			);
			await this.writeState(
				`${dBase}.bonusRemaining`,
				{ name: 'Time bonus left', type: 'number', role: 'value', unit: 'min', read: true, write: false },
				limit?.bonusMinutes ?? 0,
			);
			await this.writeState(
				`${dBase}.locked`,
				{
					name: 'Device locked (write true to lock, false to unlock)',
					type: 'boolean',
					role: 'switch',
					read: true,
					write: true,
				},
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
					read: true,
					write: true,
					def: 0,
				},
				undefined,
			);
		}

		if (this.config.location) {
			await this.updateLocation(child, false);
		}
		if (this.config.rawData) {
			// read only for the raw data, to see what else the API offers
			await this.api.getTimeLimit(child.id).catch(e => this.log.debug(`timeLimit: ${(e as Error).message}`));
			await this.api.getDevices(child.id).catch(e => this.log.debug(`devices: ${(e as Error).message}`));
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
		const ro = { read: true, write: false } as const;
		await this.writeState(
			`${base}.latitude`,
			{ name: 'Latitude', type: 'number', role: 'value.gps.latitude', unit: '°', ...ro },
			location.latitude,
		);
		await this.writeState(
			`${base}.longitude`,
			{ name: 'Longitude', type: 'number', role: 'value.gps.longitude', unit: '°', ...ro },
			location.longitude,
		);
		await this.writeState(
			`${base}.position`,
			{ name: 'Position (latitude;longitude)', type: 'string', role: 'value.gps', ...ro },
			`${location.latitude};${location.longitude}`,
		);
		await this.writeState(
			`${base}.accuracy`,
			{ name: 'Accuracy', type: 'number', role: 'value.gps.accuracy', unit: 'm', ...ro },
			location.accuracy ?? null,
		);
		await this.writeState(
			`${base}.timestamp`,
			{ name: 'Time of the location', type: 'number', role: 'value.time', ...ro },
			location.timestamp,
		);
		await this.writeState(
			`${base}.address`,
			{ name: 'Address', type: 'string', role: 'text', ...ro },
			location.address,
		);
		await this.writeState(
			`${base}.battery`,
			{ name: 'Battery of the locating device', type: 'number', role: 'value.battery', unit: '%', ...ro },
			location.battery ?? null,
		);
		await this.writeState(
			`${base}.sourceDevice`,
			{ name: 'Locating device (id)', type: 'string', role: 'text', ...ro },
			location.sourceDeviceId,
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
			const user = (row.name || '').trim() || child.name.split(/\s+/)[0];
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
		await this.extendObjectAsync(id, { common: { name } });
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
				await this.ensureObject(
					`raw.${this.clean(childId)}`,
					'channel',
					this.children.find(c => c.id === childId)?.name ?? childId,
				);
				id = `raw.${this.clean(childId)}.${endpoint}`;
			}
			await this.writeState(
				id,
				{ name: `Raw answer ${endpoint}`, type: 'string', role: 'json', read: true, write: false },
				json,
			);
		} catch (e) {
			this.log.debug(`Could not store raw data: ${(e as Error).message}`);
		}
	}

	/**
	 * Find child and device for a state id below children.<child>.devices.<device>.
	 *
	 * @param id - full state id
	 */
	private resolveDevice(id: string): { child: Child; deviceId: string } | undefined {
		const parts = id.split('.');
		const childKey = parts[3];
		const child = this.children.find(c => this.clean(c.id) === childKey);
		if (!child || parts[4] !== 'devices') {
			return undefined;
		}
		return { child, deviceId: parts[5] };
	}

	private async onStateChange(id: string, state: ioBroker.State | null | undefined): Promise<void> {
		if (!state || state.ack) {
			return;
		}
		try {
			if (id === `${this.namespace}.info.login`) {
				this.log.info('New Google login requested.');
				if (await this.ensureLogin(true)) {
					await this.poll();
				}
				return;
			}
			if (!this.loggedIn) {
				this.log.warn(`Cannot execute ${id}: not logged in to Family Link.`);
				return;
			}
			if (id.endsWith('.location.refresh')) {
				const childKey = id.split('.')[3];
				const child = this.children.find(c => this.clean(c.id) === childKey);
				if (child) {
					await this.updateLocation(child, true);
					// the device needs a moment for the fresh fix
					this.setTimeout(
						() =>
							void this.updateLocation(child, false).catch(e =>
								this.log.warn(`Location: ${(e as Error).message}`),
							),
						30000,
					);
				}
				return;
			}
			const target = this.resolveDevice(id);
			if (!target) {
				return;
			}
			const realDeviceId = await this.realDeviceId(id, target.deviceId);
			if (id.endsWith('.locked')) {
				const lock = !!state.val;
				await this.api.setDeviceLock(target.child.id, realDeviceId, lock);
				this.log.info(`Device ${realDeviceId} of ${target.child.name} ${lock ? 'locked' : 'unlocked'}.`);
				await this.setState(id, lock, true);
			} else if (id.endsWith('.addBonus')) {
				const minutes = Math.round(Number(state.val));
				if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) {
					this.log.warn(`Invalid time bonus "${String(state.val)}", use 1 to 1440 minutes.`);
					await this.setState(id, 0, true);
					return;
				}
				await this.api.addTimeBonus(target.child.id, realDeviceId, minutes);
				this.log.info(`Time bonus of ${minutes} min granted to ${target.child.name}.`);
				await this.setState(id, minutes, true);
			} else {
				return;
			}
			// read back what Google applied
			this.setTimeout(() => void this.poll(), 5000);
		} catch (e) {
			this.log.error(`Command ${id} failed: ${(e as Error).message}`);
			// confirm with the real value at the next poll
			this.setTimeout(() => void this.poll(), 2000);
		}
	}

	/**
	 * The cleaned id in the object tree can differ from Google's device id, the channel keeps the original.
	 *
	 * @param stateId - full state id below the device channel
	 * @param fallback - device id from the object id
	 */
	private async realDeviceId(stateId: string, fallback: string): Promise<string> {
		const channelId = stateId.split('.').slice(0, -1).join('.');
		const obj = await this.getForeignObjectAsync(channelId);
		const native = obj?.native as { deviceId?: string } | undefined;
		return native?.deviceId || fallback;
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
				const list: { label: string; value: string }[] = [{ label: 'Any device', value: '' }];
				for (const child of this.children) {
					for (const device of this.childDevices.get(child.id) ?? []) {
						list.push({ label: `${child.name}: ${device.name}`, value: device.id });
					}
				}
				reply(list);
				break;
			}
			case 'help':
				reply({
					commands: {
						getChildren: 'List of the supervised children as [{label, value}] (value = child id)',
						getDevices: 'List of the devices of all children as [{label, value}] (value = device id)',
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
