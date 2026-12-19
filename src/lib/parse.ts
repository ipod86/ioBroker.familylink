/**
 * Parsers for the answers of the (unofficial) Family Link web API.
 *
 * Google answers most endpoints with positional "protobuf-like" arrays. The positions below follow the
 * analysis of the Home Assistant integration HAFamilyLink (MIT, https://github.com/noiwid/HAFamilyLink,
 * GOOGLE_FAMILY_LINK_API_ANALYSIS.md). Every access is guarded, a changed answer must never throw.
 */

/** A supervised child of the family. */
export interface Child {
	/** Google user id, used in all other endpoints. */
	id: string;
	/** Display name as shown in Family Link. */
	name: string;
}

/** A device of a child as listed by the apps and usage endpoint. */
export interface ChildDevice {
	/** Device id. */
	id: string;
	/** Name given in Family Link, else the model. */
	name: string;
	/** Model name. */
	model: string;
	/** Last activity in ms since epoch, 0 if unknown. */
	lastActivity: number;
}

/** Screen time of one day, summed up from the app usage sessions. */
export interface ScreenTime {
	/** Seconds per device id. */
	perDevice: Record<string, number>;
	/** Seconds per app (package name), over all devices. */
	perApp: Record<string, number>;
	/** Seconds over all devices. */
	total: number;
}

/** Applied time limits of one device for today. */
export interface DeviceLimits {
	/** Device id. */
	deviceId: string;
	/** true if a parent locked the device (override 1 or 7). */
	locked: boolean;
	/** Minutes used today as counted by Google for the daily limit, undefined if not sent. */
	usedMinutes?: number;
	/** true if a daily limit applies today, undefined if no row for today was found. */
	dailyLimitEnabled?: boolean;
	/** Daily limit in minutes, 0 if none. */
	dailyLimitMinutes: number;
	/** Minutes of a running time bonus that are left, 0 if no bonus. */
	bonusMinutes: number;
}

/** Last known location of a child. */
export interface ChildLocation {
	/** Latitude in degrees. */
	latitude: number;
	/** Longitude in degrees. */
	longitude: number;
	/** Accuracy in meters, undefined if not sent. */
	accuracy?: number;
	/** Time of the fix in ms since epoch. */
	timestamp: number;
	/** Address as Google resolved it, empty if not sent. */
	address: string;
	/** Id of the device that provided the location. */
	sourceDeviceId: string;
	/** Battery level of the device that provided the location, undefined if not sent. */
	battery?: number;
}

type Json = unknown;

function isObject(value: Json): value is Record<string, Json> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: Json): string {
	return typeof value === 'string' ? value : '';
}

function at(value: Json, ...path: number[]): Json {
	let current = value;
	for (const index of path) {
		if (!Array.isArray(current) || current.length <= index) {
			return undefined;
		}
		current = current[index];
	}
	return current;
}

function numberFrom(value: Json): number | undefined {
	if (typeof value === 'number' && Number.isFinite(value)) {
		return value;
	}
	if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
		return Number(value);
	}
	return undefined;
}

/**
 * Supervised children from `families/mine/members`.
 *
 * @param data - parsed JSON answer
 */
export function parseChildren(data: Json): Child[] {
	// positional answer ("application/json+protobuf"): [[member...], meta, ownId], member = [id, null, role, [name, ...]]
	// with role 1 = family manager, 2 = parent, 4 = supervised child
	if (Array.isArray(data)) {
		const list = at(data, 0);
		const result: Child[] = [];
		for (const member of Array.isArray(list) ? list : []) {
			const id = str(at(member, 0));
			if (id && at(member, 2) === 4) {
				result.push({ id, name: str(at(member, 3, 0)) || id });
			}
		}
		return result;
	}
	const members = isObject(data) && Array.isArray(data.members) ? data.members : [];
	const children: Child[] = [];
	for (const member of members) {
		if (!isObject(member)) {
			continue;
		}
		const supervision = member.memberSupervisionInfo;
		if (!isObject(supervision) || supervision.isSupervisedMember !== true) {
			continue;
		}
		const id = str(member.userId);
		if (!id) {
			continue;
		}
		const profile = isObject(member.profile) ? member.profile : {};
		children.push({ id, name: str(profile.displayName) || id });
	}
	return children;
}

/**
 * Devices of a child from `people/{id}/appsandusage`.
 *
 * @param data - parsed JSON answer
 */
export function parseDevices(data: Json): ChildDevice[] {
	const list = isObject(data) && Array.isArray(data.deviceInfo) ? data.deviceInfo : [];
	const devices: ChildDevice[] = [];
	for (const entry of list) {
		if (!isObject(entry)) {
			continue;
		}
		const id = str(entry.deviceId);
		if (!id) {
			continue;
		}
		const display = isObject(entry.displayInfo) ? entry.displayInfo : {};
		const model = str(display.model);
		devices.push({
			id,
			name: str(display.friendlyName).trim() || model || id,
			model,
			lastActivity: numberFrom(display.lastActivityTimeMillis) ?? 0,
		});
	}
	return devices;
}

/**
 * Names of the apps of a child (package name to label) from `people/{id}/appsandusage`.
 *
 * @param data - parsed JSON answer
 */
export function parseAppNames(data: Json): Record<string, string> {
	const list = isObject(data) && Array.isArray(data.apps) ? data.apps : [];
	const names: Record<string, string> = {};
	for (const app of list) {
		if (!isObject(app)) {
			continue;
		}
		const pkg = str(app.packageName);
		const title = str(app.title);
		if (pkg && title) {
			names[pkg] = title;
		}
	}
	return names;
}

/**
 * Sum up the app usage sessions of one day.
 *
 * @param data - parsed JSON answer of `people/{id}/appsandusage`
 * @param day - the local day to sum up
 */
export function parseScreenTime(data: Json, day: Date): ScreenTime {
	const sessions = isObject(data) && Array.isArray(data.appUsageSessions) ? data.appUsageSessions : [];
	const result: ScreenTime = { perDevice: {}, perApp: {}, total: 0 };
	for (const session of sessions) {
		if (!isObject(session) || !isObject(session.date)) {
			continue;
		}
		const date = session.date;
		if (date.year !== day.getFullYear() || date.month !== day.getMonth() + 1 || date.day !== day.getDate()) {
			continue;
		}
		const seconds = numberFrom(str(session.usage).replace(/s$/, ''));
		if (seconds === undefined || seconds <= 0) {
			continue;
		}
		const device = str(session.deviceMudId);
		const appId = isObject(session.appId) ? session.appId : {};
		const pkg = str(appId.androidAppPackageName) || str(appId.chromeAppId) || 'unknown';
		result.total += seconds;
		if (device) {
			result.perDevice[device] = (result.perDevice[device] ?? 0) + seconds;
		}
		result.perApp[pkg] = (result.perApp[pkg] ?? 0) + seconds;
	}
	return result;
}

/**
 * Applied time limits per device from `people/{id}/appliedTimeLimits`.
 *
 * @param data - parsed JSON answer
 * @param now - current time, for the weekday and the running bonus
 */
export function parseAppliedLimits(data: Json, now: Date): DeviceLimits[] {
	const rows = at(data, 1);
	if (!Array.isArray(rows)) {
		return [];
	}
	// Google counts the weekday 1 = Monday ... 7 = Sunday
	const weekday = ((now.getDay() + 6) % 7) + 1;
	const result: DeviceLimits[] = [];
	for (const row of rows) {
		if (!Array.isArray(row) || row.length < 21) {
			continue;
		}
		const override = row[0];
		let deviceId = str(at(override, 3));
		if (!deviceId) {
			deviceId = str(row[25]);
		}
		if (!deviceId) {
			continue;
		}
		const action = numberFrom(at(override, 2));
		const limits: DeviceLimits = {
			deviceId,
			locked: action === 1 || action === 7,
			dailyLimitMinutes: 0,
			bonusMinutes: 0,
		};

		// time bonus: type 10 (Android, seconds at [13][0][0]) or 6 (ChromeOS, ms at [10][0])
		let bonusSeconds: number | undefined;
		if (action === 10) {
			bonusSeconds = numberFrom(at(override, 13, 0, 0));
		} else if (action === 6) {
			const ms = numberFrom(at(override, 10, 0));
			bonusSeconds = ms === undefined ? undefined : ms / 1000;
		}
		if (bonusSeconds !== undefined) {
			// Google ends a bonus at its creation time plus its duration
			const created = numberFrom(at(override, 1));
			const left = created === undefined ? bonusSeconds : bonusSeconds - (now.getTime() - created) / 1000;
			limits.bonusMinutes = Math.max(0, Math.ceil(left / 60));
		}

		const usedMs = numberFrom(row[20]);
		if (usedMs !== undefined) {
			limits.usedMinutes = Math.floor(usedMs / 60000);
		}

		// daily limit rows: [key, weekday, stateFlag (2 = on), minutes, createdMs, updatedMs]. The effective row
		// of today sits near the front (index < 10), a recurring copy can follow later and must not win.
		let priority = -1;
		row.forEach((item: Json, index: number) => {
			if (!Array.isArray(item) || item.length !== 6 || typeof item[0] !== 'string') {
				return;
			}
			const [, day, flag, minutes] = item as [string, Json, Json, Json];
			if (day !== weekday || typeof flag !== 'number' || typeof minutes !== 'number') {
				return;
			}
			const rowPriority = index < 10 ? 2 : 1;
			if (rowPriority >= priority) {
				priority = rowPriority;
				limits.dailyLimitEnabled = index < 10 && flag === 2;
				limits.dailyLimitMinutes = minutes;
			}
		});
		result.push(limits);
	}
	return result;
}

/**
 * Minutes left today, as the Family Link app shows them.
 *
 * @param limits - applied limits of the device
 * @returns minutes left, or null if no daily limit and no bonus applies
 */
export function remainingMinutes(limits: DeviceLimits): number | null {
	if (limits.bonusMinutes > 0) {
		// a bonus replaces the normal daily limit
		return limits.bonusMinutes;
	}
	if (limits.dailyLimitEnabled) {
		return Math.max(0, limits.dailyLimitMinutes - (limits.usedMinutes ?? 0));
	}
	return null;
}

/**
 * Location of a child from `families/mine/location/{id}`.
 *
 * @param data - parsed JSON answer
 */
export function parseLocation(data: Json): ChildLocation | undefined {
	const location = at(data, 1, 2);
	const latitude = numberFrom(at(location, 0, 0));
	const longitude = numberFrom(at(location, 0, 1));
	if (latitude === undefined || longitude === undefined) {
		return undefined;
	}
	return {
		latitude,
		longitude,
		accuracy: numberFrom(at(location, 2)),
		timestamp: numberFrom(at(location, 1)) ?? Date.now(),
		address: str(at(location, 5)),
		sourceDeviceId: str(at(location, 6)),
		battery: numberFrom(at(location, 8, 0)),
	};
}
