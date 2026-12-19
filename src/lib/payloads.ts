/**
 * Request bodies of the write commands, copied from HAFamilyLink (MIT, https://github.com/noiwid/HAFamilyLink,
 * custom_components/familylink/client/api.py). Pure functions, so they can be tested without Google.
 */
import type { Hm } from './schedule';

/**
 * null padding for positional bodies.
 *
 * @param count - number of nulls
 */
function nulls(count: number): null[] {
	return new Array<null>(count).fill(null);
}

/**
 * Wrap overrides for timeLimitOverrides:batchCreate.
 *
 * @param childId - user id of the child
 * @param overrides - override rows
 */
export function batchCreate(childId: string, overrides: unknown[][]): unknown[] {
	return [null, childId, overrides, [1]];
}

/**
 * Override: lock (7 = keep the always allowed apps, as the app does) or unlock (4).
 *
 * @param deviceId - device id
 * @param lock - true to lock
 */
export function lockOverride(deviceId: string, lock: boolean): unknown[] {
	return [null, null, lock ? 7 : 4, deviceId];
}

/**
 * Override: time bonus. Android type 10 with [[seconds, 0]] at [13], ChromeOS (long ids) type 6 with [ms] at [10].
 *
 * @param deviceId - device id
 * @param minutes - bonus in minutes
 */
export function bonusOverride(deviceId: string, minutes: number): unknown[] {
	const seconds = Math.round(minutes * 60);
	if (deviceId.length > 60) {
		return [null, null, 6, deviceId, ...nulls(6), [String(seconds * 1000)]];
	}
	return [null, null, 10, deviceId, ...nulls(9), [[String(seconds), 0]]];
}

/**
 * Override: daily limit of today for one device (type 8, [2, minutes, slotId] at [11]).
 *
 * @param deviceId - device id
 * @param minutes - minutes
 * @param slotId - daily limit slot id of today
 */
export function dailyLimitTodayOverride(deviceId: string, minutes: number, slotId: string): unknown[] {
	return [null, null, 8, deviceId, ...nulls(7), [2, minutes, slotId]];
}

/**
 * Override: bedtime of today on (action 2) or off (1), type 9 with [action, start, end, slotId] at [12].
 *
 * @param enable - true = on
 * @param start - start
 * @param end - end
 * @param slotId - bedtime slot id of today
 */
export function bedtimeTodayOverride(enable: boolean, start: Hm, end: Hm, slotId: string): unknown[] {
	return [null, null, 9, ...nulls(9), [enable ? 2 : 1, start, end, slotId]];
}

/**
 * Override: school time from now to 23:59 on (action 2) or off (1), type 9 with [weekday, rule] at [12][4].
 *
 * @param enable - true = on
 * @param start - now
 * @param end - end of the window
 * @param weekday - ISO weekday of today
 * @param ruleId - school time policy id
 */
export function schoolTimeTodayOverride(
	enable: boolean,
	start: Hm,
	end: Hm,
	weekday: number,
	ruleId: string,
): unknown[] {
	return [null, null, 9, ...nulls(9), [enable ? 2 : 1, start, end, null, [weekday, ruleId]]];
}

/**
 * timeLimit:update body.
 *
 * @param childId - user id of the child
 * @param timeLimit - the changed part of the timeLimit object
 */
function timeLimitUpdate(childId: string, timeLimit: unknown[]): unknown[] {
	return [null, childId, timeLimit, null, [1]];
}

/**
 * Weekly switch of bedtime or school time (policy state 2 = on, 1 = off).
 *
 * @param childId - user id of the child
 * @param ruleId - policy id
 * @param enable - true = on
 */
export function weeklyPolicyUpdate(childId: string, ruleId: string, enable: boolean): unknown[] {
	return timeLimitUpdate(childId, [[null, null, null, null], null, null, null, [null, [[ruleId, enable ? 2 : 1]]]]);
}

/**
 * Global daily limit switch.
 *
 * @param childId - user id of the child
 * @param enable - true = on
 */
export function dailyLimitSwitchUpdate(childId: string, enable: boolean): unknown[] {
	return timeLimitUpdate(childId, [null, [[enable ? 2 : 1, null, null, null]]]);
}

/**
 * Weekly daily limit of one day. limitOn carries the global switch, so writing a day does not switch it on.
 *
 * @param childId - user id of the child
 * @param slotId - daily limit slot id of the day
 * @param minutes - minutes
 * @param limitOn - current global daily limit switch
 */
export function weeklyDailyLimitUpdate(childId: string, slotId: string, minutes: number, limitOn: boolean): unknown[] {
	return timeLimitUpdate(childId, [null, [[limitOn ? 2 : 1, null, null, [[slotId, minutes]]]]]);
}

/**
 * Change the hours of a weekly bedtime or school time slot (both live in the window block at [0][3]).
 *
 * @param childId - user id of the child
 * @param slotId - slot id
 * @param start - start
 * @param end - end
 */
export function weeklyWindowUpdate(childId: string, slotId: string, start: Hm, end: Hm): unknown[] {
	return timeLimitUpdate(childId, [[null, null, null, [[slotId, start, end]]], null, null, null, []]);
}

/**
 * "Allow apps with unlimited time during downtime" (flag 1 = allowed, 0 = blocked; setting 1).
 *
 * @param childId - user id of the child
 * @param allow - true = allowed
 */
export function downtimeUnlimitedAppsUpdate(childId: string, allow: boolean): unknown[] {
	return timeLimitUpdate(childId, [null, null, null, null, [null, null, [[allow ? 1 : 0, 1]]]]);
}

/**
 * apps:updateRestrictions body: block ([1]), unblock ([]).
 *
 * @param childId - user id of the child
 * @param packageName - package name
 * @param blocked - true = block
 */
export function appBlockUpdate(childId: string, packageName: string, blocked: boolean): unknown[] {
	return [childId, [[[packageName], blocked ? [1] : []]]];
}

/**
 * apps:updateRestrictions body for the time of an app: minutes >= 0 = limit, -1 = no own limit,
 * -2 = always allowed (unlimited, ignores the device limits).
 *
 * @param childId - user id of the child
 * @param packageName - package name
 * @param minutes - minutes, -1 or -2
 */
export function appLimitUpdate(childId: string, packageName: string, minutes: number): unknown[] {
	if (minutes === -2) {
		return [childId, [[[packageName], null, null, [1]]]];
	}
	if (minutes >= 0) {
		return [childId, [[[packageName], null, [Math.round(minutes), 1]]]];
	}
	return [childId, [[[packageName]]]];
}

/**
 * devices/{id}:executeRemoteAction body: ring (action 2).
 *
 * @param childId - user id of the child
 * @param deviceId - device id
 */
export function ringDevice(childId: string, deviceId: string): unknown[] {
	return [null, childId, deviceId, [2, null, deviceId, 0]];
}

/**
 * trustedcontacts:update body (1 = anyone, 3 = only contacts I add, 4 = contacts I add and limited groups).
 *
 * @param childId - user id of the child
 * @param level - restriction level
 */
export function contactRestrictionUpdate(childId: string, level: number): unknown[] {
	return [null, childId, null, null, level];
}

/** Web filter levels and the values settingResources:performAction expects. */
export const WEB_FILTER_VALUES: Record<string, string> = { approved_only: '2', filtered: '3' };
/** Web filter levels as Google reports them. */
export const WEB_FILTER_READ_NAMES: Record<string, string> = { safeSites: 'filtered', blockByDefault: 'approved_only' };
const SETTINGS_TAIL = [[1, 3, 4, 5, 6], 1];

/**
 * settingResources:performAction body for the Chrome web filter (resource 124).
 *
 * @param childId - user id of the child
 * @param level - approved_only or filtered
 */
export function webFilterAction(childId: string, level: string): unknown[] {
	return [null, [[1, ['124', null, [childId]], WEB_FILTER_VALUES[level]]], SETTINGS_TAIL];
}

/**
 * settingResources read body.
 *
 * @param childId - user id of the child
 * @param resources - [resource, subkey] pairs
 */
export function settingResourcesRead(childId: string, resources: [string, string | null][]): unknown[] {
	return [null, resources.map(([resource, subkey]) => [resource, subkey, [childId]]), SETTINGS_TAIL];
}

/**
 * settingResources:performAction body for a Google Play setting (approval 7, rating 13 under its category).
 *
 * @param childId - user id of the child
 * @param resource - resource key
 * @param category - category subkey (rating only)
 * @param value - option value
 */
export function playSettingAction(
	childId: string,
	resource: string,
	category: string | null,
	value: string,
): unknown[] {
	return [null, [[1, [resource, category, [childId]], value]], SETTINGS_TAIL];
}

/**
 * websites:updateRestrictions body (named JSON).
 *
 * @param insert - [pattern, ALLOW | BLOCK] to add
 * @param remove - [pattern, ALLOW | BLOCK] to remove
 */
export function websiteUpdate(insert: [string, string][], remove: [string, string][]): Record<string, unknown> {
	return {
		insertedWebsiteExceptions: insert.map(([pattern, exceptionType]) => ({ pattern, exceptionType })),
		removedWebsiteExceptions: remove.map(([pattern, exceptionType]) => ({ pattern, exceptionType })),
	};
}
