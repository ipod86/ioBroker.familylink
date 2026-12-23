/**
 * The write commands, as sequences of API calls like HAFamilyLink sends them
 * (MIT, https://github.com/noiwid/HAFamilyLink, custom_components/familylink/client/api.py).
 */
import * as payloads from './payloads';
import { parseAppliedLimits } from './parse';
import {
	bedtimeSlotId,
	bonusOverrideIds,
	dailyLimitOverrideIds,
	dailyLimitSlotId,
	DAY_NAMES,
	findOverrides,
	formatHm,
	isoWeekday,
	parseTimeLimit,
	ruleOverridesToday,
	schoolDay,
	type Hm,
	type TimeLimitInfo,
} from './schedule';
import { approvalOverlaps, domainPatterns, normalizeSite, parseSiteList } from './websites';

/** The part of FamilyLinkApi the actions use (an interface, so tests can record the calls). */
export interface ActionApi {
	/** GET timeLimit. */
	getTimeLimit(childId: string): Promise<unknown>;
	/** GET appliedTimeLimits. */
	getAppliedTimeLimits(childId: string): Promise<unknown>;
	/** GET appsandusage. */
	getAppsAndUsage(childId: string): Promise<unknown>;
	/** GET websites:listRestrictions. */
	getWebsites(childId: string): Promise<unknown>;
	/** POST timeLimitOverrides:batchCreate, returns Google's answer. */
	createOverrides(childId: string, overrides: unknown[][]): Promise<unknown>;
	/** DELETE timeLimitOverride/{id}. */
	deleteOverride(childId: string, overrideId: string): Promise<void>;
	/** PUT timeLimit:update. */
	updateTimeLimit(childId: string, body: unknown[], methodParam?: boolean): Promise<void>;
	/** POST apps:updateRestrictions. */
	updateAppRestrictions(childId: string, body: unknown[]): Promise<void>;
	/** POST devices/{id}:executeRemoteAction. */
	ringDevice(childId: string, deviceId: string): Promise<void>;
	/** POST trustedcontacts:update. */
	setContactRestriction(childId: string, level: number): Promise<void>;
	/** POST settingResources:performAction. */
	performSettingAction(body: unknown[], english?: boolean): Promise<unknown>;
	/** POST websites:updateRestrictions, returns the lists. */
	updateWebsites(childId: string, body: Record<string, unknown>): Promise<unknown>;
}

/** Error with a message for the user (invalid value, missing slot). */
export class ActionError extends Error {
	/**
	 * Create the error.
	 *
	 * @param message - what the user has to know
	 */
	constructor(message: string) {
		super(message);
		this.name = 'ActionError';
	}
}

/** Default bedtime used when today has no weekly slot (HA _async_apply_bedtime_today does the same). */
const DEFAULT_BEDTIME: [Hm, Hm] = [
	[21, 30],
	[7, 0],
];

/** Apps HA keeps allowed in block_device_for_school. */
export const SCHOOL_WHITELIST = [
	'com.android.dialer',
	'com.android.contacts',
	'com.android.mms',
	'com.google.android.apps.messaging',
	'com.android.settings',
	'com.android.deskclock',
	'com.google.android.apps.maps',
	'com.android.emergency',
	'com.android.systemui',
	'com.android.launcher3',
	'com.google.android.gms',
];

/** Limit pause_app sets (HA app_pause.PAUSE_MINUTES). */
export const PAUSE_MINUTES = 1;
const UNLIMITED = -2;
const NO_LIMIT = -1;
/** sync_site_list limits (HA website_services). */
export const MAX_SYNC_DOMAINS = 2000;
const UPDATE_BATCH = 2500;
const SYNC_REMOVE_FLOOR = 20;

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The app limit value matching an app's current setting (HA app_pause.app_limit_setting): -2 always allowed,
 * -1 no own limit, minutes, undefined if the app is blocked.
 *
 * @param app - app of appsandusage (named JSON)
 */
export function appLimitSetting(app: JsonObject): number | undefined {
	const supervision = isObject(app.supervisionSetting) ? app.supervisionSetting : {};
	if (supervision.hidden) {
		return undefined;
	}
	const always = isObject(supervision.alwaysAllowedAppInfo) ? supervision.alwaysAllowedAppInfo : {};
	if (always.alwaysAllowedState === 'alwaysAllowedStateEnabled') {
		return UNLIMITED;
	}
	const limit = isObject(supervision.usageLimit) ? supervision.usageLimit : {};
	if (limit.enabled && Number.isInteger(limit.dailyUsageLimitMins)) {
		return limit.dailyUsageLimitMins as number;
	}
	return NO_LIMIT;
}

function appsOf(data: unknown): Map<string, JsonObject> {
	const result = new Map<string, JsonObject>();
	const list = isObject(data) && Array.isArray(data.apps) ? data.apps : [];
	for (const app of list) {
		if (isObject(app) && typeof app.packageName === 'string' && app.packageName) {
			result.set(app.packageName, app);
		}
	}
	return result;
}

function websiteLists(data: unknown): { approved: string[]; blocked: string[] } {
	const lists = { approved: [] as string[], blocked: [] as string[] };
	const items = isObject(data) && Array.isArray(data.explicitWebsiteExceptions) ? data.explicitWebsiteExceptions : [];
	for (const item of items) {
		if (!isObject(item) || typeof item.pattern !== 'string') {
			continue;
		}
		const kind = typeof item.exceptionType === 'string' ? item.exceptionType.toLowerCase() : '';
		if (kind === 'allow') {
			lists.approved.push(item.pattern);
		} else if (kind === 'block') {
			lists.blocked.push(item.pattern);
		}
	}
	return lists;
}

function coveredOf(data: unknown): Set<string> {
	const covered = new Set<string>();
	const items = isObject(data) && Array.isArray(data.filteredExceptions) ? data.filteredExceptions : [];
	for (const item of items) {
		if (isObject(item) && isObject(item.exception) && typeof item.exception.pattern === 'string') {
			covered.add(item.exception.pattern);
		}
	}
	return covered;
}

function* batches(
	insert: [string, string][],
	remove: [string, string][],
): Generator<[[string, string][], [string, string][]]> {
	const entries: [[string, string], boolean][] = [
		...insert.map((e): [[string, string], boolean] => [e, true]),
		...remove.map((e): [[string, string], boolean] => [e, false]),
	];
	for (let start = 0; start < entries.length; start += UPDATE_BATCH) {
		const chunk = entries.slice(start, start + UPDATE_BATCH);
		yield [chunk.filter(([, ins]) => ins).map(([e]) => e), chunk.filter(([, ins]) => !ins).map(([e]) => e)];
	}
}

function minutesOf(hm: Hm): number {
	return hm[0] * 60 + hm[1];
}

/** Options of the actions. */
export interface ActionOptions {
	/** Lock with code 7 (always allowed apps stay reachable) instead of 1; HA default true. */
	lockKeepsAllowedApps?: boolean;
}

/** The write commands. */
export class FamilyLinkActions {
	/** Lock with code 7 instead of 1. */
	lockKeepsAllowedApps: boolean;

	/**
	 * Create the actions.
	 *
	 * @param api - API client
	 * @param now - clock (tests)
	 * @param sleep - wait; the adapter passes its own timer (cleared on unload), the default does not wait (tests)
	 * @param options - options
	 */
	constructor(
		private readonly api: ActionApi,
		private readonly now: () => Date = () => new Date(),
		private readonly sleep: (ms: number) => Promise<void> = () => Promise.resolve(),
		options: ActionOptions = {},
	) {
		this.lockKeepsAllowedApps = options.lockKeepsAllowedApps ?? true;
	}

	private async timeLimit(childId: string): Promise<{ raw: unknown; info: TimeLimitInfo }> {
		const raw = await this.api.getTimeLimit(childId);
		return { raw, info: parseTimeLimit(raw) };
	}

	private startOfToday(): number {
		const midnight = new Date(this.now());
		midnight.setHours(0, 0, 0, 0);
		return midnight.getTime();
	}

	/**
	 * Switch the daily limit on or off. Off also deletes the daily limit overrides of the devices.
	 *
	 * @param childId - child
	 * @param enable - on
	 * @returns number of deleted overrides
	 */
	async setDailyLimitEnabled(childId: string, enable: boolean): Promise<number> {
		await this.api.updateTimeLimit(childId, payloads.dailyLimitSwitchUpdate(childId, enable));
		if (enable) {
			return 0;
		}
		const { raw } = await this.timeLimit(childId);
		const ids = dailyLimitOverrideIds(findOverrides(raw));
		for (const id of ids) {
			await this.api.deleteOverride(childId, id);
		}
		return ids.length;
	}

	/**
	 * Switch bedtime on or off: the weekly switch, plus an override so it applies today as well. Without a slot for
	 * today HA posts 21:30-07:00, so does this.
	 *
	 * @param childId - child
	 * @param enable - on
	 */
	async setBedtimeEnabled(childId: string, enable: boolean): Promise<void> {
		const { info } = await this.timeLimit(childId);
		if (!info.bedtimeRuleId) {
			throw new ActionError('Family Link sent no bedtime rule for this child, set up bedtime in the app first');
		}
		await this.api.updateTimeLimit(childId, payloads.weeklyPolicyUpdate(childId, info.bedtimeRuleId, enable));
		const weekday = isoWeekday(this.now());
		const slot = info.bedtime.find(s => s.day === weekday);
		const [start, end] = slot ? [slot.start, slot.end] : DEFAULT_BEDTIME;
		await this.api.createOverrides(childId, [
			payloads.bedtimeTodayOverride(enable, start, end, bedtimeSlotId(info, weekday)),
		]);
	}

	/**
	 * Switch school time on or off: the weekly switch, plus an override from now to 23:59 for today.
	 *
	 * @param childId - child
	 * @param enable - on
	 */
	async setSchoolTimeEnabled(childId: string, enable: boolean): Promise<void> {
		const { raw, info } = await this.timeLimit(childId);
		if (!info.schoolRuleId) {
			throw new ActionError('Family Link sent no school time rule for this child, set it up in the app first');
		}
		const now = this.now();
		const weekday = isoWeekday(now);
		await this.api.updateTimeLimit(childId, payloads.weeklyPolicyUpdate(childId, info.schoolRuleId, enable));
		if (!enable) {
			for (const o of ruleOverridesToday(raw, info.schoolRuleId, weekday, Number.NEGATIVE_INFINITY)) {
				await this.api.deleteOverride(childId, o.id);
			}
		}
		await this.api.createOverrides(childId, [
			payloads.schoolTimeTodayOverride(
				enable,
				[now.getHours(), now.getMinutes()],
				[23, 59],
				weekday,
				info.schoolRuleId,
			),
		]);
	}

	/**
	 * Allow or block the apps with unlimited time during downtime.
	 *
	 * @param childId - child
	 * @param allow - allowed
	 */
	async setDowntimeUnlimitedApps(childId: string, allow: boolean): Promise<void> {
		await this.api.updateTimeLimit(childId, payloads.downtimeUnlimitedAppsUpdate(childId, allow));
	}

	/**
	 * Weekly quota of a weekday (HA number.py): the weekly row, with the global switch read live so the write does
	 * not switch the limit on; for today and only while the limit is on also today's override on the devices.
	 *
	 * @param childId - child
	 * @param day - ISO weekday
	 * @param minutes - 0 ... 1440
	 * @param deviceIds - devices of the child that take time limits
	 */
	async setWeeklyDailyLimit(childId: string, day: number, minutes: number, deviceIds: string[]): Promise<void> {
		checkMinutes(minutes);
		const { info } = await this.timeLimit(childId);
		const limitOn = info.dailyLimitEnabled !== false;
		const rounded = Math.round(minutes);
		await this.api.updateTimeLimit(
			childId,
			payloads.weeklyDailyLimitUpdate(childId, dailyLimitSlotId(info, day), rounded, limitOn),
		);
		if (day === isoWeekday(this.now()) && limitOn) {
			const slot = dailyLimitSlotId(info, day);
			for (const deviceId of deviceIds) {
				await this.api.createOverrides(childId, [payloads.dailyLimitTodayOverride(deviceId, rounded, slot)]);
			}
		}
	}

	/**
	 * Today's quota (HA set_daily_limit service): while the limit is on, an override per device; while it is off
	 * only the weekly row of today, the limit stays off (Google enforces an override even then).
	 *
	 * @param childId - child
	 * @param deviceIds - devices
	 * @param minutes - 0 ... 1440
	 * @returns "override" or "weekly"
	 */
	async setTodayDailyLimit(childId: string, deviceIds: string[], minutes: number): Promise<'override' | 'weekly'> {
		checkMinutes(minutes);
		const { info } = await this.timeLimit(childId);
		const today = isoWeekday(this.now());
		const rounded = Math.round(minutes);
		const slot = dailyLimitSlotId(info, today);
		if (info.dailyLimitEnabled === false) {
			await this.api.updateTimeLimit(childId, payloads.weeklyDailyLimitUpdate(childId, slot, rounded, false));
			return 'weekly';
		}
		if (!deviceIds.length) {
			throw new ActionError('No device of this child takes a daily limit');
		}
		for (const deviceId of deviceIds) {
			await this.api.createOverrides(childId, [payloads.dailyLimitTodayOverride(deviceId, rounded, slot)]);
		}
		return 'override';
	}

	/**
	 * Change one bound of the weekly bedtime of a day (HA time.py). The other bound must be known; a start of 00:00
	 * is written as 23:59 (HA bedtime_start_from_ha: Google's slot of day N starts on day N).
	 *
	 * @param childId - child
	 * @param day - ISO weekday
	 * @param bound - start or end
	 * @param value - new time
	 */
	async setWeeklyBedtime(childId: string, day: number, bound: 'start' | 'end', value: Hm): Promise<void> {
		const { info } = await this.timeLimit(childId);
		const slot = info.bedtime.find(s => s.day === day);
		if (!slot) {
			throw new ActionError(`The ${DAY_NAMES[day]} bedtime is not known, the other bound is unknown`);
		}
		let start = bound === 'start' ? value : slot.start;
		const end = bound === 'end' ? value : slot.end;
		if (bound === 'start' && start[0] === 0 && start[1] === 0) {
			start = [23, 59];
		}
		await this.api.updateTimeLimit(
			childId,
			payloads.weeklyWindowUpdate(childId, bedtimeSlotId(info, day), start, end),
			false,
		);
	}

	/**
	 * Bedtime for today only (HA set_bedtime scope today): a type-9 override, the weekly schedule stays.
	 *
	 * @param childId - child
	 * @param start - start
	 * @param end - end
	 */
	async setBedtimeToday(childId: string, start: Hm, end: Hm): Promise<void> {
		const { info } = await this.timeLimit(childId);
		const day = isoWeekday(this.now());
		await this.api.createOverrides(childId, [
			payloads.bedtimeTodayOverride(true, start, end, bedtimeSlotId(info, day)),
		]);
	}

	/**
	 * Change one bound of the weekly school time of a day (HA time.py): a start goes to the first enabled slot, an
	 * end to the last one, so a break survives.
	 *
	 * @param childId - child
	 * @param day - ISO weekday
	 * @param bound - start or end
	 * @param value - new time
	 */
	async setWeeklySchoolTime(childId: string, day: number, bound: 'start' | 'end', value: Hm): Promise<void> {
		const { info } = await this.timeLimit(childId);
		const school = schoolDay(info, day);
		const target = bound === 'start' ? school?.firstSlot : school?.lastSlot;
		if (!target) {
			throw new ActionError(`Cannot set the ${DAY_NAMES[day]} school time: the other bound is unknown`);
		}
		const start = bound === 'start' ? value : target.start;
		const end = bound === 'end' ? value : target.end;
		if (minutesOf(end) <= minutesOf(start)) {
			throw new ActionError('School time must end after it starts (it cannot run past midnight)');
		}
		await this.api.updateTimeLimit(
			childId,
			payloads.weeklySchoolSlotsUpdate(childId, [[target.slotId, start, end]]),
			false,
		);
	}

	/**
	 * Every school time window of a day at once (HA async_set_school_time_windows): one or two windows, two add a
	 * break, one removes it. The day must have a slot already.
	 *
	 * @param childId - child
	 * @param day - ISO weekday
	 * @param windows - windows in order
	 */
	async setSchoolTimeWindows(childId: string, day: number, windows: [Hm, Hm][]): Promise<void> {
		if (!windows.length) {
			throw new ActionError('No school time window given');
		}
		for (let i = 0; i < windows.length; i++) {
			const [start, end] = windows[i];
			if (minutesOf(end) <= minutesOf(start)) {
				throw new ActionError(
					`Invalid school time window ${formatHm(start)}-${formatHm(end)}: the end must be after the start`,
				);
			}
			if (i > 0 && minutesOf(start) <= minutesOf(windows[i - 1][1])) {
				throw new ActionError('School time windows go in order and must not overlap');
			}
		}
		if (windows.length > 2) {
			throw new ActionError('Family Link allows one break per day, so at most two windows');
		}
		const { info } = await this.timeLimit(childId);
		const rows = info.schoolTime.filter(s => s.day === day).sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
		if (!rows.length) {
			throw new ActionError(
				`No weekly school time slot for ${DAY_NAMES[day]}: create one in the Family Link app first`,
			);
		}
		const kept = Math.min(rows.length, windows.length);
		const updated: [string, Hm, Hm][] = rows
			.slice(0, kept)
			.map((row, i) => [row.slotId, windows[i][0], windows[i][1]]);
		const deleted = rows.slice(kept).map(row => row.slotId);
		let created: [number, Hm, Hm, string][] = [];
		if (windows.length > kept) {
			if (!info.schoolRuleId) {
				throw new ActionError(
					'Cannot add a school time window: the school time rule of this account is not known',
				);
			}
			created = windows
				.slice(kept)
				.map(([start, end]): [number, Hm, Hm, string] => [day, start, end, info.schoolRuleId!]);
		}
		const anchor = updated.slice(0, 1);
		for (const row of created) {
			await this.api.updateTimeLimit(childId, payloads.weeklySchoolSlotsUpdate(childId, anchor, [row]), false);
		}
		for (const slotId of deleted) {
			await this.api.updateTimeLimit(
				childId,
				payloads.weeklySchoolSlotsUpdate(childId, anchor, [], [slotId]),
				false,
			);
		}
		const rest = created.length || deleted.length ? updated.slice(1) : updated;
		for (const row of rest) {
			await this.api.updateTimeLimit(childId, payloads.weeklySchoolSlotsUpdate(childId, [row]), false);
		}
	}

	/**
	 * Switch the weekly school time of a day on or off, keeping its hours (HA async_set_school_time_day_enabled).
	 *
	 * @param childId - child
	 * @param day - ISO weekday
	 * @param enable - on
	 */
	async setSchoolTimeDayEnabled(childId: string, day: number, enable: boolean): Promise<void> {
		const { info } = await this.timeLimit(childId);
		const rows = info.schoolTime.filter(s => s.day === day);
		if (!rows.length) {
			throw new ActionError(
				`No weekly school time slot for ${DAY_NAMES[day]}: create one in the Family Link app first`,
			);
		}
		for (const row of rows) {
			await this.api.updateTimeLimit(
				childId,
				payloads.weeklyWindowStateUpdate(childId, row.slotId, enable),
				false,
			);
		}
	}

	/**
	 * Switch the weekly bedtime of a day on or off, keeping its hours. HA has no such call: this sends the state
	 * row HA uses for school time days to the bedtime slot (both live in the same window block).
	 *
	 * @param childId - child
	 * @param day - ISO weekday
	 * @param enable - on
	 */
	async setBedtimeDayEnabled(childId: string, day: number, enable: boolean): Promise<void> {
		const { info } = await this.timeLimit(childId);
		const slot = info.bedtime.find(s => s.day === day);
		if (!slot) {
			throw new ActionError(`No weekly bedtime slot for ${DAY_NAMES[day]}`);
		}
		await this.api.updateTimeLimit(childId, payloads.weeklyWindowStateUpdate(childId, slot.slotId, enable), false);
	}

	/**
	 * School time for today only (HA set_school_time scope today): today's school overrides are deleted, then one
	 * window is posted.
	 *
	 * @param childId - child
	 * @param start - start
	 * @param end - end, after the start
	 */
	async setSchoolTimeToday(childId: string, start: Hm, end: Hm): Promise<void> {
		if (minutesOf(end) <= minutesOf(start)) {
			throw new ActionError('School time must end after it starts (it cannot run past midnight)');
		}
		const { raw, info } = await this.timeLimit(childId);
		if (!info.schoolRuleId) {
			throw new ActionError('Could not find the school time rule of this account');
		}
		const today = isoWeekday(this.now());
		for (const o of ruleOverridesToday(raw, info.schoolRuleId, today, Number.NEGATIVE_INFINITY)) {
			await this.api.deleteOverride(childId, o.id);
		}
		await this.api.createOverrides(childId, [
			payloads.schoolTimeTodayOverride(true, start, end, today, info.schoolRuleId),
		]);
	}

	/**
	 * Lock or unlock a device. A lock cancels a running bonus first (HA switch.py async_turn_off).
	 *
	 * @param childId - child
	 * @param deviceId - device
	 * @param lock - lock
	 * @param bonusOverrideId - running bonus of the device, if any
	 */
	async setLocked(childId: string, deviceId: string, lock: boolean, bonusOverrideId?: string): Promise<void> {
		if (lock && bonusOverrideId) {
			try {
				await this.api.deleteOverride(childId, bonusOverrideId);
				await this.sleep(1000);
			} catch {
				// HA locks anyway when the bonus could not be cancelled
			}
		}
		await this.api.createOverrides(childId, [payloads.lockOverride(deviceId, lock, this.lockKeepsAllowedApps)]);
	}

	private async bonusVisible(childId: string, deviceId: string): Promise<boolean> {
		try {
			for (const delay of [3000, 5000]) {
				await this.sleep(delay);
				const applied = parseAppliedLimits(await this.api.getAppliedTimeLimits(childId), this.now());
				if (applied.find(a => a.deviceId === deviceId)?.bonusOverrideId) {
					return true;
				}
			}
			return false;
		} catch {
			// as HA: an unknown state is not acted on
			return true;
		}
	}

	/**
	 * Grant a time bonus (HA async_add_time_bonus): post it, read it back; a ChromeOS-shape bonus Google did not
	 * apply is deleted and posted again in the Android shape.
	 *
	 * @param childId - child
	 * @param deviceId - device
	 * @param minutes - 1 ... 1440
	 * @returns whether the bonus was seen in the applied limits
	 */
	async addBonus(childId: string, deviceId: string, minutes: number): Promise<boolean> {
		checkMinutes(minutes);
		const shape = payloads.bonusShape(deviceId);
		const answer = await this.api.createOverrides(childId, [payloads.bonusOverride(deviceId, minutes, shape)]);
		if (await this.bonusVisible(childId, deviceId)) {
			return true;
		}
		if (shape !== 'chromeos') {
			return false;
		}
		const created = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(
			JSON.stringify(answer ?? ''),
		);
		if (created) {
			await this.api.deleteOverride(childId, created[0]).catch(() => undefined);
		}
		await this.api.createOverrides(childId, [payloads.bonusOverride(deviceId, minutes, 'android')]);
		return this.bonusVisible(childId, deviceId);
	}

	/**
	 * Cancel every time bonus of a device granted today.
	 *
	 * @param childId - child
	 * @param deviceId - device
	 * @returns number of cancelled bonuses
	 */
	async cancelBonus(childId: string, deviceId: string): Promise<number> {
		const overrides = [
			...findOverrides(await this.api.getTimeLimit(childId)),
			...findOverrides(await this.api.getAppliedTimeLimits(childId)),
		];
		const ids = [...new Set(bonusOverrideIds(overrides, deviceId, this.startOfToday()))];
		for (const id of ids) {
			await this.api.deleteOverride(childId, id);
		}
		return ids.length;
	}

	/**
	 * Block or unblock an app.
	 *
	 * @param childId - child
	 * @param packageName - app
	 * @param blocked - block
	 */
	async setAppBlocked(childId: string, packageName: string, blocked: boolean): Promise<void> {
		await this.api.updateAppRestrictions(childId, payloads.appBlockUpdate(childId, packageName, blocked));
	}

	/**
	 * Own daily limit of an app: minutes, -1 no own limit, -2 always allowed.
	 *
	 * @param childId - child
	 * @param packageName - app
	 * @param minutes - minutes, -1 or -2
	 */
	async setAppLimit(childId: string, packageName: string, minutes: number): Promise<void> {
		if (minutes >= 0) {
			checkMinutes(minutes);
		}
		await this.api.updateAppRestrictions(
			childId,
			payloads.appLimitUpdate(
				childId,
				packageName,
				minutes >= 0 ? minutes : minutes === UNLIMITED ? UNLIMITED : NO_LIMIT,
			),
		);
	}

	/**
	 * Make an app always allowed, or remove that (removes an own limit too, as in the app).
	 *
	 * @param childId - child
	 * @param packageName - app
	 * @param allowed - always allowed
	 */
	async setAppAlwaysAllowed(childId: string, packageName: string, allowed: boolean): Promise<void> {
		await this.api.updateAppRestrictions(
			childId,
			payloads.appLimitUpdate(childId, packageName, allowed ? UNLIMITED : NO_LIMIT),
		);
	}

	/**
	 * Pause apps with a 1-minute limit (HA pause_app); the setting before the first pause is saved in `saved`.
	 *
	 * @param childId - child
	 * @param packages - package names
	 * @param saved - saved settings of this child, changed in place
	 * @returns paused and skipped (blocked) apps
	 */
	async pauseApps(
		childId: string,
		packages: string[],
		saved: Record<string, number>,
	): Promise<{ paused: string[]; skipped: string[] }> {
		const apps = appsOf(await this.api.getAppsAndUsage(childId));
		const paused: string[] = [];
		const skipped: string[] = [];
		for (const pkg of [...new Set(packages)]) {
			const app = apps.get(pkg);
			const current = app ? appLimitSetting(app) : NO_LIMIT;
			if (current === undefined) {
				skipped.push(pkg);
				continue;
			}
			if (!(pkg in saved) || (app && current !== PAUSE_MINUTES && current !== saved[pkg])) {
				saved[pkg] = current;
			}
			await this.api.updateAppRestrictions(childId, payloads.appLimitUpdate(childId, pkg, PAUSE_MINUTES));
			paused.push(pkg);
		}
		return { paused, skipped };
	}

	/**
	 * Put the saved setting of paused apps back (HA resume_app): only while an app is still at the pause; a setting
	 * changed since is kept, a blocked app stays paused for later.
	 *
	 * @param childId - child
	 * @param packages - package names, empty = all saved
	 * @param saved - saved settings of this child, changed in place
	 * @returns resumed, kept and skipped apps
	 */
	async resumeApps(
		childId: string,
		packages: string[],
		saved: Record<string, number>,
	): Promise<{ resumed: string[]; kept: string[]; skipped: string[]; notPaused: string[] }> {
		const wanted = [...new Set(packages.length ? packages : Object.keys(saved))];
		let apps: Map<string, JsonObject> | undefined;
		if (wanted.some(p => p in saved)) {
			try {
				apps = appsOf(await this.api.getAppsAndUsage(childId));
			} catch {
				apps = undefined;
			}
		}
		const result = {
			resumed: [] as string[],
			kept: [] as string[],
			skipped: [] as string[],
			notPaused: [] as string[],
		};
		for (const pkg of wanted) {
			if (!(pkg in saved)) {
				result.notPaused.push(pkg);
				continue;
			}
			const app = apps?.get(pkg);
			const current = app ? appLimitSetting(app) : undefined;
			if (app && current === undefined) {
				result.skipped.push(pkg);
				continue;
			}
			if (apps && app && current !== PAUSE_MINUTES && current !== saved[pkg]) {
				result.kept.push(pkg);
			} else {
				await this.api.updateAppRestrictions(childId, payloads.appLimitUpdate(childId, pkg, saved[pkg]));
				result.resumed.push(pkg);
			}
			delete saved[pkg];
		}
		return result;
	}

	/**
	 * Block every app except a whitelist (HA block_device_for_school); blocked whitelisted apps are unblocked.
	 *
	 * @param childId - child
	 * @param extraWhitelist - more package names to keep allowed
	 * @returns counts
	 */
	async blockDeviceForSchool(
		childId: string,
		extraWhitelist: string[] = [],
	): Promise<{ blocked: number; unblocked: number; failed: string[] }> {
		const whitelist = new Set([...SCHOOL_WHITELIST, ...extraWhitelist]);
		const apps = appsOf(await this.api.getAppsAndUsage(childId));
		const result = { blocked: 0, unblocked: 0, failed: [] as string[] };
		for (const [pkg, app] of apps) {
			const isBlocked = isObject(app.supervisionSetting) && !!app.supervisionSetting.hidden;
			if (whitelist.has(pkg) ? !isBlocked : isBlocked) {
				continue;
			}
			try {
				await this.setAppBlocked(childId, pkg, !whitelist.has(pkg));
				if (whitelist.has(pkg)) {
					result.unblocked++;
				} else {
					result.blocked++;
				}
			} catch {
				result.failed.push(pkg);
			}
			await this.sleep(100);
		}
		return result;
	}

	/**
	 * Unblock every blocked app (HA unblock_all_apps).
	 *
	 * @param childId - child
	 * @returns counts
	 */
	async unblockAllApps(childId: string): Promise<{ unblocked: number; failed: string[] }> {
		const apps = appsOf(await this.api.getAppsAndUsage(childId));
		const result = { unblocked: 0, failed: [] as string[] };
		for (const [pkg, app] of apps) {
			if (!(isObject(app.supervisionSetting) && app.supervisionSetting.hidden)) {
				continue;
			}
			try {
				await this.setAppBlocked(childId, pkg, false);
				result.unblocked++;
			} catch {
				result.failed.push(pkg);
			}
			await this.sleep(100);
		}
		return result;
	}

	/**
	 * Let a device ring.
	 *
	 * @param childId - child
	 * @param deviceId - device
	 */
	async ring(childId: string, deviceId: string): Promise<void> {
		await this.api.ringDevice(childId, deviceId);
	}

	/**
	 * Who may call and text the child.
	 *
	 * @param childId - child
	 * @param level - 1, 3 or 4
	 */
	async setContactRestriction(childId: string, level: number): Promise<void> {
		if (![1, 3, 4].includes(level)) {
			throw new ActionError('Use 1 (anyone), 3 (only contacts I add) or 4 (contacts I add and limited groups)');
		}
		await this.api.setContactRestriction(childId, level);
	}

	/**
	 * Chrome web filter (HA sends it without Accept-Language).
	 *
	 * @param childId - child
	 * @param level - approved_only or filtered
	 */
	async setWebFilter(childId: string, level: string): Promise<void> {
		if (!Object.hasOwn(payloads.WEB_FILTER_VALUES, level)) {
			throw new ActionError('Use approved_only or filtered');
		}
		await this.api.performSettingAction(payloads.webFilterAction(childId, level), false);
	}

	/**
	 * Allow or block sites (HA allow_site / block_site): inserts only, an entry in the other list stays.
	 *
	 * @param childId - child
	 * @param action - allow or block
	 * @param sites - sites
	 */
	async addSites(childId: string, action: 'allow' | 'block', sites: string[]): Promise<void> {
		const patterns = normalizeAll(sites);
		const kind = action === 'allow' ? 'ALLOW' : 'BLOCK';
		await this.api.updateWebsites(
			childId,
			payloads.websiteUpdate(
				patterns.map(p => [p, kind]),
				[],
			),
		);
	}

	/**
	 * Remove sites from both lists, read fresh from Google (HA remove_site).
	 *
	 * @param childId - child
	 * @param sites - sites
	 * @returns removed and not listed patterns
	 */
	async removeSites(childId: string, sites: string[]): Promise<{ removed: string[]; notListed: string[] }> {
		const patterns = normalizeAll(sites);
		const current = websiteLists(await this.api.getWebsites(childId));
		const remove: [string, string][] = [
			...patterns.filter(p => current.blocked.includes(p)).map((p): [string, string] => [p, 'BLOCK']),
			...patterns.filter(p => current.approved.includes(p)).map((p): [string, string] => [p, 'ALLOW']),
		];
		const notListed = patterns.filter(p => !current.blocked.includes(p) && !current.approved.includes(p));
		if (remove.length) {
			await this.api.updateWebsites(childId, payloads.websiteUpdate([], remove));
		}
		return { removed: remove.map(([p]) => p), notListed };
	}

	/**
	 * Keep the blocked list in step with a published list (HA sync_site_list): adds what the list gained, removes
	 * only what the list added before and has dropped since; domains an approval covers are skipped.
	 *
	 * @param childId - child
	 * @param text - the list (one domain per line, # comments)
	 * @param pushed - patterns this list added before, changed in place
	 * @param maxDomains - refuse longer lists
	 * @returns counts
	 */
	async syncSiteList(
		childId: string,
		text: string,
		pushed: Set<string>,
		maxDomains = MAX_SYNC_DOMAINS,
	): Promise<{ domains: number; added: number; removed: number; skipped: number; ignored: number }> {
		const ignored: string[] = [];
		const domains = parseSiteList(text, ignored);
		if (!domains.length) {
			throw new ActionError(
				`The site list has no usable domains (${ignored.length} entries ignored), nothing was changed`,
			);
		}
		if (domains.length > maxDomains) {
			throw new ActionError(`The site list has ${domains.length} domains, more than ${maxDomains}`);
		}
		const current = websiteLists(await this.api.getWebsites(childId));
		const blocked = new Set(current.blocked);
		const wanted: string[] = [];
		let skipped = 0;
		for (const domain of domains) {
			if (current.approved.some(p => approvalOverlaps(p, domain))) {
				skipped++;
				continue;
			}
			for (const p of domainPatterns(domain)) {
				if (!wanted.includes(p)) {
					wanted.push(p);
				}
			}
		}
		const wantedSet = new Set(wanted);
		const insert = wanted.filter(p => !blocked.has(p)).map((p): [string, string] => [p, 'BLOCK']);
		const remove = [...pushed]
			.filter(p => !wantedSet.has(p) && blocked.has(p))
			.sort()
			.map((p): [string, string] => [p, 'BLOCK']);
		if (remove.length > Math.max(SYNC_REMOVE_FLOOR, Math.floor(pushed.size / 2))) {
			throw new ActionError(
				`Refusing to remove ${remove.length} of the ${pushed.size} entries the list added: it looks cut short. Nothing was changed`,
			);
		}
		let covered = new Set<string>();
		for (const [batchInsert, batchRemove] of batches(insert, remove)) {
			const answer = await this.api.updateWebsites(childId, payloads.websiteUpdate(batchInsert, batchRemove));
			covered = new Set([...covered, ...coveredOf(answer)]);
			for (const [p] of batchInsert) {
				if (!covered.has(p)) {
					pushed.add(p);
				}
			}
			for (const [p] of batchRemove) {
				pushed.delete(p);
			}
		}
		return {
			domains: domains.length,
			added: insert.filter(([p]) => !covered.has(p)).length,
			removed: remove.length,
			skipped,
			ignored: ignored.length,
		};
	}

	/**
	 * Stop a site list sync: remove everything it added (HA sync_site_list stop).
	 *
	 * @param childId - child
	 * @param pushed - patterns the list added, emptied
	 * @returns number removed
	 */
	async stopSiteListSync(childId: string, pushed: Set<string>): Promise<number> {
		const current = websiteLists(await this.api.getWebsites(childId));
		const remove = [...pushed]
			.sort()
			.filter(p => current.blocked.includes(p))
			.map((p): [string, string] => [p, 'BLOCK']);
		for (const [, batchRemove] of batches([], remove)) {
			await this.api.updateWebsites(childId, payloads.websiteUpdate([], batchRemove));
		}
		pushed.clear();
		return remove.length;
	}

	/**
	 * A Google Play setting: approval (resource 7) or the apps & games rating (13, under its category).
	 *
	 * @param childId - child
	 * @param kind - approval or appsRating
	 * @param value - option value
	 * @param category - category subkey (rating)
	 */
	async setPlaySetting(
		childId: string,
		kind: 'approval' | 'appsRating',
		value: string,
		category?: string,
	): Promise<unknown> {
		if (kind === 'appsRating' && !category) {
			throw new ActionError('The rating category is not known yet, wait for the next poll');
		}
		return this.api.performSettingAction(
			payloads.playSettingAction(
				childId,
				kind === 'approval' ? '7' : '13',
				kind === 'approval' ? null : (category ?? null),
				value,
			),
		);
	}
}

function normalizeAll(sites: string[]): string[] {
	const patterns: string[] = [];
	for (const site of sites) {
		let pattern: string;
		try {
			pattern = normalizeSite(site);
		} catch (e) {
			throw new ActionError((e as Error).message);
		}
		if (!patterns.includes(pattern)) {
			patterns.push(pattern);
		}
	}
	if (!patterns.length) {
		throw new ActionError('No site given');
	}
	return patterns;
}

/**
 * Minutes of a limit command. An empty value is rejected instead of being read as 0 minutes,
 * so clearing a field cannot lock the child out.
 *
 * @param val - value of the state
 */
export function minutesFrom(val: ioBroker.StateValue): number {
	if (val === null || typeof val === 'boolean' || String(val).trim() === '') {
		throw new ActionError('enter the limit in minutes (0 to 1440)');
	}
	return Math.round(Number(val));
}

function checkMinutes(minutes: number): void {
	if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) {
		throw new ActionError(`Invalid minutes "${minutes}", use 0 to 1440`);
	}
}
