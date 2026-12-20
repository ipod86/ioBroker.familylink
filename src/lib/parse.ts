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
	/** E-mail address, empty if not sent. */
	email?: string;
	/** Birthday as YYYY-MM-DD, empty if not sent. */
	birthday?: string;
	/** Role in the family as Google names it. */
	role?: string;
	/** Age band as Google names it. */
	ageBand?: string;
	/** Given name. */
	givenName?: string;
	/** Family name. */
	familyName?: string;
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
	/** What the device can do (capabilityInfo.capabilities), empty if not sent. */
	capabilities: string[];
}

/** Screen time of one day, summed up from the app usage sessions. */
export interface ScreenTime {
	/** Seconds per device id. */
	perDevice: Record<string, number>;
	/** Seconds per app (package name), over all devices. */
	perApp: Record<string, number>;
	/** Seconds per device id and app. */
	perDeviceApp: Record<string, Record<string, number>>;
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
	/** Override id of the running time bonus (to cancel it), undefined if none. */
	bonusOverrideId?: string;
	/** Start of the usage day (ms, applied row [13]), undefined if not sent. */
	usageDayStart?: number;
	/** End of the usage day (ms, applied row [9]), undefined if not sent. */
	usageDayEnd?: number;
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
	/** Raw battery state code of that device ([8][1]), undefined if not sent. */
	batteryState?: number;
	/** Saved place the child is at ([4] = [id, name, address]), empty if none. */
	placeId: string;
	/** Name of the saved place, empty if none. */
	placeName: string;
	/** Address of the saved place, empty if none. */
	placeAddress: string;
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
				result.push({ id, name: str(at(member, 3, 0)) || id, email: str(at(member, 3, 3)), role: 'child' });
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
		const birthday = isObject(profile.birthday) ? profile.birthday : {};
		const [year, month, day] = [birthday.year, birthday.month, birthday.day].map(numberFrom);
		children.push({
			id,
			name: str(profile.displayName) || id,
			email: str(profile.email),
			birthday:
				year && month && day ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '',
			role: str(member.role),
			ageBand: str(member.ageBandLabel),
			givenName: str(profile.givenName),
			familyName: str(profile.familyName),
		});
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
			capabilities:
				isObject(entry.capabilityInfo) && Array.isArray(entry.capabilityInfo.capabilities)
					? entry.capabilityInfo.capabilities.filter((c): c is string => typeof c === 'string')
					: [],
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
	const result: ScreenTime = { perDevice: {}, perApp: {}, perDeviceApp: {}, total: 0 };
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
			const apps = (result.perDeviceApp[device] ??= {});
			apps[pkg] = (apps[pkg] ?? 0) + seconds;
		}
		result.perApp[pkg] = (result.perApp[pkg] ?? 0) + seconds;
	}
	return result;
}

/** Screen time of one day, for the history. */
export interface DayUsage {
	/** Local date YYYY-MM-DD. */
	date: string;
	/** Seconds on all devices. */
	total: number;
	/** Seconds per device id. */
	perDevice: Record<string, number>;
	/** Seconds per app (package). */
	perApp: Record<string, number>;
}

/**
 * Screen time of the last days from the app usage sessions (Google keeps about 30 days), oldest first,
 * today included. Days without use are in the list with 0.
 *
 * @param data - parsed JSON answer of `people/{id}/appsandusage`
 * @param today - the current local day
 * @param days - number of days, today included
 */
export function screenTimeHistory(data: Json, today: Date, days: number): DayUsage[] {
	const result: DayUsage[] = [];
	for (let back = days - 1; back >= 0; back--) {
		const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
		const screen = parseScreenTime(data, day);
		const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
		result.push({ date, total: screen.total, perDevice: screen.perDevice, perApp: screen.perApp });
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
		if (action === 10 || action === 6) {
			// as HA: the id is kept even when the duration is encoded in an unknown way
			limits.bonusOverrideId = str(at(override, 0)) || undefined;
		}
		if (bonusSeconds !== undefined) {
			// Google ends a bonus at its creation time plus its duration
			const created = numberFrom(at(override, 1));
			const left = created === undefined ? bonusSeconds : bonusSeconds - (now.getTime() - created) / 1000;
			limits.bonusMinutes = Math.max(0, Math.ceil(left / 60));
		}

		limits.usageDayStart = numberFrom(row[13]);
		limits.usageDayEnd = numberFrom(row[9]);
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
 * Minutes left today, as HAFamilyLink computes them: only while the daily limit is on; a running bonus
 * replaces the rest of the limit.
 *
 * @param limits - applied limits of the device
 * @returns minutes left, or null if the daily limit is off or unknown
 */
export function remainingMinutes(limits: DeviceLimits): number | null {
	if (!limits.dailyLimitEnabled) {
		return null;
	}
	if (limits.bonusMinutes > 0) {
		return limits.bonusMinutes;
	}
	return Math.max(0, limits.dailyLimitMinutes - (limits.usedMinutes ?? 0));
}

/**
 * Minutes of the daily limit left, the bonus ignored (HA daily_limit_remaining, for "limit reached").
 *
 * @param limits - applied limits of the device
 * @returns minutes left, or null if the daily limit is off or unknown
 */
export function dailyLimitRemaining(limits: DeviceLimits): number | null {
	if (!limits.dailyLimitEnabled) {
		return null;
	}
	return Math.max(0, limits.dailyLimitMinutes - (limits.usedMinutes ?? 0));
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
		batteryState: numberFrom(at(location, 8, 1)),
		placeId: Array.isArray(at(location, 4)) ? str(at(location, 4, 0)) : '',
		placeName: Array.isArray(at(location, 4)) ? str(at(location, 4, 1)) : '',
		placeAddress: Array.isArray(at(location, 4)) ? str(at(location, 4, 2)) : '',
	};
}

/** An app of a child with its supervision settings. */
export interface ChildApp {
	/** Package name. */
	packageName: string;
	/** Label. */
	title: string;
	/** true if the app is blocked. */
	blocked: boolean;
	/** true if the app is always allowed (not counted, usable in downtime). */
	alwaysAllowed: boolean;
	/** Own daily limit in minutes, undefined if none. */
	limitMinutes?: number;
	/** Install time (ms), 0 if unknown. */
	installTime: number;
	/** Devices the app is installed on. */
	deviceIds: string[];
	/** What a parent may change (capabilityBlock, capabilityUsageLimit, capabilityAlwaysAllowApp). */
	capabilities: string[];
	/** Where the app comes from (googlePlay, unknownAppSource = sideloaded or preinstalled). */
	appSource: string;
	/** Icon URL, empty if none. */
	iconUrl: string;
	/** true if Google sent a usage limit object (HA "apps with limits"). */
	hasUsageLimit: boolean;
	/** true if Google sent an always allowed object (HA leaves such apps out of "apps without limits"). */
	hasAlwaysAllowedInfo: boolean;
}

/** Install times before 2010-01-02 are placeholders of system apps (Google sends 2010-01-01 or 1970). */
const MIN_INSTALL_TIME = Date.UTC(2010, 0, 2);

/**
 * Apps of a child with their settings from `people/{id}/appsandusage` (named JSON).
 *
 * @param data - parsed JSON answer
 */
export function parseApps(data: Json): ChildApp[] {
	const list = isObject(data) && Array.isArray(data.apps) ? data.apps : [];
	const apps: ChildApp[] = [];
	for (const app of list) {
		if (!isObject(app)) {
			continue;
		}
		const packageName = str(app.packageName);
		if (!packageName) {
			continue;
		}
		const setting = isObject(app.supervisionSetting) ? app.supervisionSetting : {};
		const always = isObject(setting.alwaysAllowedAppInfo) ? setting.alwaysAllowedAppInfo : undefined;
		const limit = isObject(setting.usageLimit) ? setting.usageLimit : undefined;
		const limitMinutes = limit && limit.enabled !== false ? numberFrom(limit.dailyUsageLimitMins) : undefined;
		apps.push({
			packageName,
			title: str(app.title) || packageName,
			blocked: setting.hidden === true,
			alwaysAllowed: !!always && str(always.alwaysAllowedState) !== 'alwaysAllowedStateDisabled',
			limitMinutes: limit ? (limitMinutes ?? 0) : undefined,
			installTime:
				(numberFrom(app.installTimeMillis) ?? 0) >= MIN_INSTALL_TIME ? numberFrom(app.installTimeMillis)! : 0,
			deviceIds: Array.isArray(app.deviceIds)
				? app.deviceIds.filter((d): d is string => typeof d === 'string')
				: [],
			capabilities: Array.isArray(app.supervisionCapabilities)
				? app.supervisionCapabilities.filter((c): c is string => typeof c === 'string')
				: [],
			appSource: str(app.appSource),
			iconUrl: str(app.iconUrl),
			hasUsageLimit: !!limit && Object.keys(limit).length > 0,
			hasAlwaysAllowedInfo: !!always && Object.keys(always).length > 0,
		});
	}
	return apps;
}

/** Details of a device from `people/{id}/devices` (positional). */
export interface DeviceDetails {
	/** Device id. */
	id: string;
	/** Battery level in percent, undefined if not sent. */
	battery?: number;
	/** Android version (from the build fingerprint), empty if unknown. */
	androidVersion: string;
	/** Build id, empty if unknown. */
	build: string;
	/** Time zone of the device, empty if unknown. */
	timezone: string;
	/** Restrictions applied on the device (no_factory_reset ...). */
	restrictions: string[];
	/** Google Play services version, empty if unknown. */
	playServices: string;
	/** Raw battery state code ([22][1], meaning not confirmed, HA reads it neither), undefined if not sent. */
	batteryState?: number;
	/** Last sync of the supervision with Google (ms, [11][10][0]), undefined if not sent. */
	lastSync?: number;
	/** Last upload of the app usage (ms, [17][0]), undefined if not sent. */
	lastUsageUpload?: number;
}

/**
 * Device details from `people/{id}/devices`: `[meta, [device...]]`, device[0] = id, [9][0] = build, [9][2] = Play
 * services, [11][0] = time zone, [11][7] = restrictions, [22] = [battery, state].
 *
 * @param data - parsed JSON answer
 */
export function parseDeviceDetails(data: Json): DeviceDetails[] {
	const list = at(data, 1);
	const result: DeviceDetails[] = [];
	for (const device of Array.isArray(list) ? list : []) {
		const id = str(at(device, 0));
		if (!id) {
			continue;
		}
		const fingerprint = str(at(device, 9, 0, 2));
		const version = /:(\d+(?:\.\d+)*)\//.exec(fingerprint);
		const battery = numberFrom(at(device, 22, 0));
		const restrictions: string[] = [];
		const restrictionList = at(device, 11, 7);
		for (const entry of Array.isArray(restrictionList) ? restrictionList : []) {
			const name = str(at(entry, 0));
			if (name) {
				restrictions.push(name);
			}
		}
		result.push({
			id,
			battery: battery !== undefined && battery >= 0 && battery <= 100 ? battery : undefined,
			androidVersion: version ? version[1] : '',
			build: str(at(device, 9, 0, 1)),
			timezone: str(at(device, 11, 0)),
			restrictions,
			playServices: str(at(device, 9, 2, 0)),
			batteryState: numberFrom(at(device, 22, 1)),
			lastSync: numberFrom(at(device, 11, 10, 0)),
			lastUsageUpload: numberFrom(at(device, 17, 0)),
		});
	}
	return result;
}

/**
 * Restriction level of calls and texts from `people/{id}/trustedcontacts` (index 2), undefined if unknown.
 *
 * @param data - parsed JSON answer
 */
export function parseContactRestriction(data: Json): number | undefined {
	const level = at(data, 2);
	return typeof level === 'number' && Number.isInteger(level) ? level : undefined;
}

/** Chrome web filter and the site lists. */
export interface WebsiteRestrictions {
	/** approved_only, filtered, or the name Google sent if it is unknown. */
	filterLevel: string;
	/** Allowed sites. */
	approved: string[];
	/** Blocked sites. */
	blocked: string[];
}

/**
 * Website restrictions from `people/{id}/websites:listRestrictions` (named JSON).
 *
 * @param data - parsed JSON answer
 * @param readNames - Google name to level
 */
export function parseWebsites(data: Json, readNames: Record<string, string>): WebsiteRestrictions {
	const result: WebsiteRestrictions = { filterLevel: '', approved: [], blocked: [] };
	if (!isObject(data)) {
		return result;
	}
	const level = str(data.filterLevel);
	result.filterLevel = readNames[level] ?? level;
	for (const item of Array.isArray(data.explicitWebsiteExceptions) ? data.explicitWebsiteExceptions : []) {
		if (!isObject(item) || !str(item.pattern)) {
			continue;
		}
		const kind = str(item.exceptionType).toLowerCase();
		if (kind === 'allow') {
			result.approved.push(str(item.pattern));
		} else if (kind === 'block') {
			result.blocked.push(str(item.pattern));
		}
	}
	return result;
}

/** A radio group of the settingResources answer. */
export interface SettingChoice {
	/** Selected value. */
	value: string;
	/** Option value to label. */
	options: Record<string, string>;
}

function settingRows(data: Json, resource: string): Json[][] {
	const rows = at(data, 0);
	return (Array.isArray(rows) ? rows : []).filter(
		(row): row is Json[] => Array.isArray(row) && at(row, 0, 0) === resource,
	);
}

/**
 * The selected option and the options of a setting resource (row[4] = [selected, options], label at option[7][5][0][0]).
 *
 * @param data - parsed answer of settingResources
 * @param resource - resource key
 */
export function parseSettingChoice(data: Json, resource: string): SettingChoice | undefined {
	for (const row of settingRows(data, resource)) {
		const selected = at(row, 4, 0);
		const options = at(row, 4, 1);
		if (typeof selected !== 'string') {
			continue;
		}
		const labels: Record<string, string> = {};
		for (const option of Array.isArray(options) ? options : []) {
			const value = str(at(option, 0));
			if (value) {
				labels[value] = str(at(option, 7, 5, 0, 0)) || value;
			}
		}
		return { value: selected, options: labels };
	}
	return undefined;
}

/**
 * Subkey of the apps & games category (resource 11), under which the rating is read and written.
 *
 * @param data - parsed answer of settingResources
 */
export function parsePlayCategory(data: Json): string | undefined {
	const subkey = at(settingRows(data, '11')[0], 0, 1);
	return typeof subkey === 'string' ? subkey : undefined;
}

/**
 * All Google Play content categories (subkeys of the resource 11 rows: Apps & games, Movies, TV, Books).
 *
 * @param data - parsed answer of a settingResources read with resource 2
 */
export function parsePlayCategories(data: Json): string[] {
	const result: string[] = [];
	for (const row of settingRows(data, '11')) {
		const subkey = at(row, 0, 1);
		if (typeof subkey === 'string' && !result.includes(subkey)) {
			result.push(subkey);
		}
	}
	return result;
}

/**
 * Minutes as h:mm.
 *
 * @param minutes - minutes
 */
export function formatDuration(minutes: number): string {
	const total = Math.max(0, Math.round(minutes));
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** An app as listed per device. */
export interface DeviceAppEntry {
	/** Package name. */
	app: string;
	/** Label. */
	name: string;
	/** Blocked (for the whole child). */
	blocked: boolean;
	/** Always allowed (for the whole child). */
	alwaysAllowed: boolean;
	/** Own daily limit in minutes (for the whole child), null if none. */
	dailyLimit: number | null;
	/** Minutes used today on this device. */
	minutesToday: number;
	/** Install time (ms), null if unknown. */
	installed: number | null;
	/** Icon URL from Google, empty if none. */
	icon: string;
}

/**
 * Group the apps of a child by the devices they are installed on, sorted by name.
 *
 * @param apps - apps of the child
 * @param perDeviceApp - seconds used today per device id and app
 */
export function appsPerDevice(
	apps: ChildApp[],
	perDeviceApp: Record<string, Record<string, number>>,
): Map<string, DeviceAppEntry[]> {
	const result = new Map<string, DeviceAppEntry[]>();
	for (const app of apps) {
		for (const deviceId of new Set(app.deviceIds)) {
			const list = result.get(deviceId) ?? [];
			list.push({
				app: app.packageName,
				name: app.title,
				blocked: app.blocked,
				alwaysAllowed: app.alwaysAllowed,
				dailyLimit: app.limitMinutes ?? null,
				minutesToday: Math.round((perDeviceApp[deviceId]?.[app.packageName] ?? 0) / 60),
				installed: app.installTime || null,
				icon: app.iconUrl,
			});
			result.set(deviceId, list);
		}
	}
	for (const list of result.values()) {
		list.sort((a, b) => a.name.localeCompare(b.name) || a.app.localeCompare(b.app));
	}
	return result;
}

/** A notification of the parent account. */
export interface FamilyNotification {
	/** Notification id. */
	id: string;
	/** Type code Google sends ([6]), undefined if none. */
	typeCode?: number;
	/** Time (ms). */
	time: number;
	/** Title, e.g. "New app installed". */
	title: string;
	/** Text. */
	text: string;
	/** Child the notification is about, empty if none. */
	childId: string;
	/** Link in the Family Link web app, e.g. /member/<id>/app/<package>. */
	link: string;
}

/**
 * Notifications from `people/me/notificationElements`: `[meta, [[id, [sec, nanos], [title], [text], childId, ...,
 * [null, [[link]]]]]]`, newest first.
 *
 * @param data - parsed answer
 */
export function parseNotifications(data: Json): FamilyNotification[] {
	const list = at(data, 1);
	const result: FamilyNotification[] = [];
	for (const item of Array.isArray(list) ? list : []) {
		const seconds = numberFrom(at(item, 1, 0));
		const title = str(at(item, 2, 0)).trim();
		if (seconds === undefined || !title) {
			continue;
		}
		result.push({
			id: str(at(item, 0)),
			typeCode: numberFrom(at(item, 6)),
			time: seconds * 1000 + Math.floor((numberFrom(at(item, 1, 1)) ?? 0) / 1e6),
			title,
			text: str(at(item, 3, 0)).trim(),
			childId: str(at(item, 4)),
			link: str(at(item, 7, 1, 0, 0)),
		});
	}
	return result.sort((a, b) => b.time - a.time);
}

/** A request of a child waiting for a parent (e.g. "approve this app"), from the high urgency notifications. */
export interface PendingRequest {
	/** Id of the notification element (needed to answer). */
	elementId: string;
	/** Id of the Play approval, empty if the request cannot be answered here. */
	approvalId: string;
	/** Google id of the child that asked. */
	childId: string;
	/** Time of the request (ms). */
	time: number;
	/** When Google drops the request (ms), undefined if unknown. */
	expires?: number;
	/** What is asked for, e.g. the app name. */
	name: string;
	/** Details, e.g. "App • Free". */
	detail: string;
	/** Full sentence of Google, e.g. "Ben wants you to approve Simply Piano." */
	title: string;
	/** Icon URL, empty if none. */
	icon: string;
	/** Link in the Family Link web app. */
	link: string;
}

/**
 * Plain text of Google's HTML snippet: the aria-label if there is one, and the text without tags.
 *
 * @param html - snippet like <span aria-label="...">text</span>
 */
function plainText(html: string): { label: string; text: string } {
	const label = /aria-label="([^"]*)"/.exec(html)?.[1] ?? '';
	const decode = (t: string): string =>
		t
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'")
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&amp;/g, '&');
	return { label: decode(label).trim(), text: decode(html.replace(/<[^>]*>/g, '')).trim() };
}

/**
 * Open requests of the children: the high urgency list (`[0]`) of `people/me/notificationElements`.
 * An element is `[id, [sec, nanos], [titleHtml], [detailHtml], childId, childId, 1, [null, [[link]]],
 * [[label, link, [null, [[approvalId, requesterId], state]], ...], ...], [[iconUrl]], [expiresSec, nanos], ...]`.
 *
 * @param data - parsed answer
 */
export function parseRequests(data: Json): PendingRequest[] {
	const list = at(data, 0);
	const result: PendingRequest[] = [];
	for (const item of Array.isArray(list) ? list : []) {
		const elementId = str(at(item, 0));
		const seconds = numberFrom(at(item, 1, 0));
		if (!elementId || seconds === undefined) {
			continue;
		}
		let approvalId = '';
		const actions = at(item, 8);
		for (const action of Array.isArray(actions) ? actions : []) {
			const id = str(at(action, 2, 1, 0, 0));
			if (id) {
				approvalId = id;
				break;
			}
		}
		const link = str(at(item, 7, 1, 0, 0));
		if (!approvalId) {
			approvalId = /\/approval\/([^/?#]+)/.exec(link)?.[1] ?? '';
		}
		const title = plainText(str(at(item, 2, 0)));
		const detail = plainText(str(at(item, 3, 0)));
		const expires = numberFrom(at(item, 10, 0));
		result.push({
			elementId,
			approvalId: approvalId ? decodeURIComponent(approvalId) : '',
			childId: str(at(item, 4)),
			time: seconds * 1000 + Math.floor((numberFrom(at(item, 1, 1)) ?? 0) / 1e6),
			expires: expires === undefined ? undefined : expires * 1000,
			name: title.text,
			detail: detail.text,
			title: title.label || title.text,
			icon: str(at(item, 9, 0, 0)),
			link,
		});
	}
	return result.sort((a, b) => b.time - a.time);
}

/** Device capabilities HA gates its entities with (const.py). */
export const CAP = {
	onDemandLock: 'capabilityOnDemandLockDevice',
	ring: 'capabilityRing',
	unlockFor: 'capabilityUnlockFor',
	unlockUntilDeadline: 'capabilityTimeLimitUnlockUntilLockDeadline',
	bedtime: 'capabilityBedtime',
	schoolTime: 'capabilitySchoolTimeMode',
	lockWithDeadline: 'capabilityLockWithDeadline',
	appActivity: 'capabilityAppActivity',
	batteryReporting: 'capabilityBatteryReporting',
} as const;
/** A device enforces screen time rules (daily limit, windows) with one of these. */
export const CAPS_TIME_LIMIT = [CAP.bedtime, CAP.lockWithDeadline];
/** Bonus time needs one of these. */
export const CAPS_BONUS = [CAP.unlockFor, CAP.unlockUntilDeadline];

/**
 * Whether a device advertises one of the capabilities (HA devices.device_supports): an empty list means unknown
 * and counts as supported.
 *
 * @param capabilities - capabilities of the device
 * @param needed - any of these
 */
export function deviceSupports(capabilities: string[] | undefined, ...needed: string[]): boolean {
	if (!capabilities?.length) {
		return true;
	}
	return needed.some(c => capabilities.includes(c));
}
