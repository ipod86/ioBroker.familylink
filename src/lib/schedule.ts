/**
 * Weekly schedules (bedtime, school time, daily limit) and today's windows.
 *
 * Shapes and rules follow HAFamilyLink (MIT, https://github.com/noiwid/HAFamilyLink), schedules.py and
 * client/api.py. The timeLimit answer is `[meta, data]`; in `data`:
 * - window rows `[slotId, day, stateFlag, [h, m], [h, m], createdMs, updatedMs, policyId]` (bedtime and school
 *   time share one list),
 * - daily limit rows `[slotId, day, stateFlag, minutes, createdMs, updatedMs]` in `data[1]`, the global daily
 *   limit switch at `data[1][0][0]` (1 = off, 2 = on),
 * - revisions `[policyId, type (1 = bedtime, 2 = school time), stateFlag (1 = off, 2 = on), [sec, nanos]]`,
 * - the downtime settings `[[flag, setting]]` as the last element.
 * Days are ISO weekdays, 1 = Monday ... 7 = Sunday. stateFlag 2 = on, 1 = off.
 */

/** Hour and minute. */
export type Hm = [number, number];

/** Kind of a time window. */
export type WindowKind = 'bedtime' | 'schooltime';

/** A weekly bedtime or school time slot. */
export interface WindowSlot {
	/** Slot id, needed to change the slot. */
	slotId: string;
	/** ISO weekday. */
	day: number;
	/** true if the slot is switched on. */
	enabled: boolean;
	/** Start. */
	start: Hm;
	/** End (before the start for a window over midnight). */
	end: Hm;
}

/** The weekly daily limit of one day. */
export interface DailyLimitDay {
	/** Slot id, needed to change the day. */
	slotId: string;
	/** ISO weekday. */
	day: number;
	/** true if the day has a limit (on and more than 0 minutes). */
	enabled: boolean;
	/** Minutes. */
	minutes: number;
}

/** Everything read from the timeLimit answer. */
export interface TimeLimitInfo {
	/** Policy id of bedtime. */
	bedtimeRuleId?: string;
	/** Policy id of school time. */
	schoolRuleId?: string;
	/** Weekly bedtime switch, undefined if unknown. */
	bedtimeEnabled?: boolean;
	/** Weekly school time switch, undefined if unknown. */
	schoolTimeEnabled?: boolean;
	/** Global daily limit switch, undefined if unknown. */
	dailyLimitEnabled?: boolean;
	/** Weekly bedtime slots, by day. */
	bedtime: WindowSlot[];
	/** Weekly school time slots, by day and start. */
	schoolTime: WindowSlot[];
	/** Weekly daily limit per day. */
	dailyLimit: DailyLimitDay[];
	/** "Allow apps with unlimited time during downtime", undefined if unknown. */
	downtimeUnlimitedApps?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Policy ids seen on every account so far, used when the revisions cannot be read. */
export const BEDTIME_POLICY_ID = '487088e7-38b4-4f18-a5fb-4aab64ba9d2f';
/** See BEDTIME_POLICY_ID. */
export const SCHOOLTIME_POLICY_ID = '579e5e01-8dfd-42f3-be6b-d77984842202';
/** Fallback slot ids per weekday (the real ones are account specific). */
export const DAY_CODES: Record<number, string> = {
	1: 'CAEQAQ',
	2: 'CAEQAg',
	3: 'CAEQAw',
	4: 'CAEQBA',
	5: 'CAEQBQ',
	6: 'CAEQBg',
	7: 'CAEQBw',
};
/** English weekday names, index = ISO weekday. */
export const DAY_NAMES = ['', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

type Json = unknown;

function isInt(value: Json): value is number {
	return typeof value === 'number' && Number.isInteger(value);
}

/**
 * true for an [hour, minute] pair.
 *
 * @param value - value to check
 */
export function isHm(value: Json): value is Hm {
	return (
		Array.isArray(value) &&
		value.length === 2 &&
		isInt(value[0]) &&
		isInt(value[1]) &&
		value[0] >= 0 &&
		value[0] <= 23 &&
		value[1] >= 0 &&
		value[1] <= 59
	);
}

/**
 * HH:MM of a pair.
 *
 * @param hm - hour and minute
 */
export function formatHm(hm: Hm): string {
	return `${String(hm[0]).padStart(2, '0')}:${String(hm[1]).padStart(2, '0')}`;
}

/**
 * Parse HH:MM (also H:MM), undefined if invalid.
 *
 * @param text - time as text
 */
export function parseHm(text: unknown): Hm | undefined {
	if (typeof text !== 'string') {
		return undefined;
	}
	const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(text);
	if (!match) {
		return undefined;
	}
	const hm: Hm = [Number(match[1]), Number(match[2])];
	return isHm(hm) ? hm : undefined;
}

/**
 * ISO weekday of a date (1 = Monday ... 7 = Sunday).
 *
 * @param date - the date
 */
export function isoWeekday(date: Date): number {
	return ((date.getDay() + 6) % 7) + 1;
}

function* walkLists(value: Json, depth = 0): Generator<Json[]> {
	if (!Array.isArray(value) || depth > 12) {
		return;
	}
	yield value;
	for (const item of value) {
		if (Array.isArray(item)) {
			yield* walkLists(item, depth + 1);
		}
	}
}

/**
 * Rule type encoded in a base64 slot id (1 = bedtime, 3 = school time), undefined if it does not decode.
 *
 * @param slotId - slot id like CAEQAQ or CAMQASIk...
 */
export function slotRuleType(slotId: string): number | undefined {
	if (!slotId.startsWith('CA')) {
		return undefined;
	}
	const raw = Buffer.from(slotId.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
	if (raw.length < 2 || raw[0] !== 0x08) {
		return undefined;
	}
	return raw[1];
}

function isWindowRow(row: Json): row is [string, number, number, Hm, Hm, ...Json[]] {
	return (
		Array.isArray(row) &&
		row.length >= 5 &&
		typeof row[0] === 'string' &&
		row[0] !== '' &&
		isInt(row[1]) &&
		row[1] >= 1 &&
		row[1] <= 7 &&
		isInt(row[2]) &&
		isHm(row[3]) &&
		isHm(row[4])
	);
}

/**
 * Bedtime or school time for a window row: policy id first, then the slot id.
 *
 * @param row - window row
 * @param bedtimeRuleId - policy id of bedtime of this account
 * @param schoolRuleId - policy id of school time of this account
 */
export function classifyWindow(row: Json[], bedtimeRuleId?: string, schoolRuleId?: string): WindowKind | undefined {
	const policy = typeof row[7] === 'string' ? row[7] : undefined;
	if (policy) {
		if (policy === bedtimeRuleId || policy === BEDTIME_POLICY_ID) {
			return 'bedtime';
		}
		if (policy === schoolRuleId || policy === SCHOOLTIME_POLICY_ID) {
			return 'schooltime';
		}
	}
	const key = typeof row[0] === 'string' ? row[0] : '';
	const type = slotRuleType(key);
	if (type === 1) {
		return 'bedtime';
	}
	if (type === 3) {
		return 'schooltime';
	}
	if (key.startsWith('CAEQ')) {
		return 'bedtime';
	}
	if (key.startsWith('CAMQ')) {
		return 'schooltime';
	}
	return undefined;
}

/**
 * Read the timeLimit answer.
 *
 * @param response - parsed answer of `people/{id}/timeLimit`
 */
export function parseTimeLimit(response: Json): TimeLimitInfo {
	const info: TimeLimitInfo = { bedtime: [], schoolTime: [], dailyLimit: [] };
	const data = Array.isArray(response) && response.length > 1 ? response[1] : undefined;
	if (!Array.isArray(data)) {
		return info;
	}
	// as HA: once the answer was read, a policy without revision is off
	info.bedtimeEnabled = false;
	info.schoolTimeEnabled = false;
	// revisions: the last element of data that holds [uuid, type, state, [..]] rows
	for (let index = data.length - 1; index >= 0; index--) {
		const element = data[index];
		if (!Array.isArray(element)) {
			continue;
		}
		const revisions = element.filter(
			(item: Json): item is [string, number, number, Json[]] =>
				Array.isArray(item) &&
				item.length === 4 &&
				typeof item[0] === 'string' &&
				item[0].length > 30 &&
				(item[1] === 1 || item[1] === 2) &&
				(item[2] === 1 || item[2] === 2) &&
				Array.isArray(item[3]),
		);
		if (revisions.length) {
			for (const [id, type, state] of revisions) {
				if (type === 1) {
					info.bedtimeRuleId = id;
					info.bedtimeEnabled = state === 2;
				} else {
					info.schoolRuleId = id;
					info.schoolTimeEnabled = state === 2;
				}
			}
			break;
		}
	}

	// window rows (bedtime and school time share one list in data[0])
	for (const list of walkLists(data[0])) {
		if (!isWindowRow(list)) {
			continue;
		}
		const kind = classifyWindow(list, info.bedtimeRuleId, info.schoolRuleId);
		const slot: WindowSlot = {
			slotId: list[0],
			day: list[1],
			enabled: list[2] === 2,
			start: [list[3][0], list[3][1]],
			end: [list[4][0], list[4][1]],
		};
		if (kind === 'bedtime') {
			info.bedtime.push(slot);
		} else if (kind === 'schooltime') {
			info.schoolTime.push(slot);
		}
	}
	const byStart = (a: WindowSlot, b: WindowSlot): number =>
		a.day - b.day || a.start[0] - b.start[0] || a.start[1] - b.start[1];
	info.bedtime.sort(byStart);
	info.schoolTime.sort(byStart);

	// daily limit block
	const limitBlock = data[1];
	const flag = Array.isArray(limitBlock) && Array.isArray(limitBlock[0]) ? limitBlock[0][0] : undefined;
	if (flag === 1 || flag === 2) {
		info.dailyLimitEnabled = flag === 2;
	}
	const byDay = new Map<number, DailyLimitDay>();
	for (const list of walkLists(limitBlock)) {
		if (
			list.length >= 4 &&
			typeof list[0] === 'string' &&
			list[0] !== '' &&
			isInt(list[1]) &&
			list[1] >= 1 &&
			list[1] <= 7 &&
			(list[2] === 1 || list[2] === 2) &&
			isInt(list[3]) &&
			list[3] >= 0
		) {
			byDay.set(list[1], {
				slotId: list[0],
				day: list[1],
				enabled: list[2] === 2 && list[3] > 0,
				minutes: list[3],
			});
		}
	}
	info.dailyLimit = [...byDay.values()].sort((a, b) => a.day - b.day);

	// downtime settings: [[flag, setting]], setting 1 = apps with unlimited time during downtime
	const last = data[data.length - 1];
	if (Array.isArray(last)) {
		for (const pair of last) {
			if (Array.isArray(pair) && pair.length >= 2 && pair[1] === 1 && (pair[0] === 0 || pair[0] === 1)) {
				info.downtimeUnlimitedApps = pair[0] === 1;
			}
		}
	}
	return info;
}

/**
 * Slot id of the weekly daily limit of a day (account specific, fallback the static codes).
 *
 * @param info - parsed timeLimit
 * @param day - ISO weekday
 */
export function dailyLimitSlotId(info: TimeLimitInfo, day: number): string {
	return info.dailyLimit.find(d => d.day === day)?.slotId ?? DAY_CODES[day];
}

/**
 * Slot id of the weekly bedtime of a day (account specific, fallback the static codes).
 *
 * @param info - parsed timeLimit
 * @param day - ISO weekday
 */
export function bedtimeSlotId(info: TimeLimitInfo, day: number): string {
	return info.bedtime.find(d => d.day === day)?.slotId ?? DAY_CODES[day];
}

/** An override stored in the timeLimit answer. */
export interface StoredOverride {
	/** Override id (for DELETE). */
	id: string;
	/** Creation time, ms. */
	created: number;
	/** Override type (6/10 bonus, 8 daily limit, 9 window). */
	type: number;
	/** Device id, empty if none. */
	deviceId: string;
	/** Raw row. */
	row: Json[];
}

/**
 * All overrides found in an answer (timeLimit or appliedTimeLimits).
 *
 * @param response - parsed answer
 */
export function findOverrides(response: Json): StoredOverride[] {
	const result: StoredOverride[] = [];
	const seen = new Set<string>();
	for (const list of walkLists(response)) {
		if (
			list.length >= 4 &&
			typeof list[0] === 'string' &&
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(list[0]) &&
			// the creation time tells an override from a revision row [uuid, type, state, [sec, nanos]]
			typeof list[1] === 'string' &&
			/^\d+$/.test(list[1]) &&
			isInt(list[2]) &&
			[1, 3, 4, 6, 7, 8, 9, 10].includes(list[2]) &&
			!seen.has(list[0])
		) {
			seen.add(list[0]);
			result.push({
				id: list[0],
				created: Number(list[1]) || 0,
				type: list[2],
				deviceId: typeof list[3] === 'string' ? list[3] : '',
				row: list,
			});
		}
	}
	return result;
}

/**
 * Ids of the bonus overrides of a device created since a moment, newest first.
 *
 * @param overrides - overrides of timeLimit and appliedTimeLimits
 * @param deviceId - device id
 * @param sinceMs - start of the day
 */
export function bonusOverrideIds(overrides: StoredOverride[], deviceId: string, sinceMs: number): string[] {
	return overrides
		.filter(o => (o.type === 6 || o.type === 10) && o.deviceId === deviceId && o.created >= sinceMs)
		.sort((a, b) => b.created - a.created)
		.map(o => o.id);
}

/**
 * Ids of all daily limit overrides (type 8) with a device.
 *
 * @param overrides - overrides of timeLimit
 */
export function dailyLimitOverrideIds(overrides: StoredOverride[]): string[] {
	return overrides.filter(o => o.type === 8 && o.deviceId).map(o => o.id);
}

/**
 * Ids of today's school time overrides (type 9 with [weekday, rule] at payload[4]).
 *
 * @param overrides - overrides of timeLimit
 * @param ruleId - school time policy id
 * @param weekday - ISO weekday of today
 */
export function schoolTimeOverrideIds(overrides: StoredOverride[], ruleId: string, weekday: number): string[] {
	return overrides
		.filter(o => {
			if (o.type !== 9) {
				return false;
			}
			const payload = o.row[12];
			const ref = Array.isArray(payload) ? payload[4] : undefined;
			return (
				Array.isArray(ref) &&
				ref[0] === weekday &&
				ref[1] === ruleId &&
				Array.isArray(payload) &&
				(payload[0] === 1 || payload[0] === 2)
			);
		})
		.map(o => o.id);
}

/** Today's window of one kind on a device. */
export interface TodayWindow {
	/** true if the window applies today (row of today switched on). */
	enabledToday: boolean;
	/** true if the window runs now. */
	active: boolean;
	/** Start (ms), undefined if none today. */
	start?: number;
	/** End (ms), undefined if none today. */
	end?: number;
}

/** Windows of a device for today, from appliedTimeLimits. */
export interface TodayWindows {
	/** Bedtime. */
	bedtime: TodayWindow;
	/** School time. */
	schooltime: TodayWindow;
}

function collectTyped(row: Json[]): Map<string, WindowKind> {
	const found = new Map<string, WindowKind>();
	for (const list of walkLists(row)) {
		if (
			list.length === 3 &&
			Array.isArray(list[0]) &&
			list[0].length >= 5 &&
			typeof list[0][0] === 'string' &&
			(list[2] === 1 || list[2] === 2)
		) {
			found.set(list[0][0], list[2] === 1 ? 'bedtime' : 'schooltime');
		}
	}
	return found;
}

function at(date: Date, hm: Hm, dayOffset = 0): Date {
	const result = new Date(date);
	result.setDate(result.getDate() + dayOffset);
	result.setHours(hm[0], hm[1], 0, 0);
	return result;
}

/**
 * Bedtime and school time of today on one device, from one device row of appliedTimeLimits.
 * Only the window rows directly in the device row count (as in HAFamilyLink), the typed section only tells
 * the kind of a row.
 *
 * @param row - device row of appliedTimeLimits
 * @param now - current time
 * @param info - parsed timeLimit (policy ids)
 */
export function parseTodayWindows(row: Json[], now: Date, info?: TimeLimitInfo): TodayWindows {
	const result: TodayWindows = {
		bedtime: { enabledToday: false, active: false },
		schooltime: { enabledToday: false, active: false },
	};
	const typed = collectTyped(row);
	const today = isoWeekday(now);
	const yesterday = ((today + 5) % 7) + 1;
	for (const item of row) {
		if (!isWindowRow(item) || item.length !== 8) {
			continue;
		}
		const kind =
			typed.get(item[0]) ?? classifyWindow(item, info?.bedtimeRuleId, info?.schoolRuleId) ?? fallbackKind(item);
		const target = result[kind];
		const [, day, flag, start, end] = item;
		if (flag !== 2 || (day !== today && day !== yesterday)) {
			continue;
		}
		const crosses = end[0] < start[0] || (end[0] === start[0] && end[1] < start[1]);
		let startDate = at(now, start);
		let endDate = at(now, end);
		let active: boolean;
		if (day === yesterday) {
			if (!crosses || now >= endDate) {
				continue;
			}
			startDate = at(now, start, -1);
			active = true;
		} else if (crosses) {
			active = now >= startDate || now < endDate;
			if (now < endDate) {
				startDate = at(now, start, -1);
			} else {
				endDate = at(now, end, 1);
			}
		} else {
			active = now >= startDate && now < endDate;
		}
		if (target.active && !active) {
			continue;
		}
		target.active = active;
		target.start = startDate.getTime();
		target.end = endDate.getTime();
		if (day === today) {
			target.enabledToday = true;
		}
	}
	return result;
}

function fallbackKind(row: [string, number, number, Hm, Hm, ...Json[]]): WindowKind {
	const [, , , start, end] = row;
	const crosses = end[0] < start[0] || (end[0] === start[0] && end[1] < start[1]);
	return crosses || start[0] >= 18 ? 'bedtime' : 'schooltime';
}

/** The next restriction that starts. */
export interface NextRestriction {
	/** Kind. */
	kind: WindowKind;
	/** Start (ms). */
	start: number;
	/** End (ms). */
	end: number;
}

/**
 * The next bedtime or school time window that starts after now: today's windows (from appliedTimeLimits,
 * overrides included) first, then the weekly schedule of the next 7 days.
 *
 * @param now - current time
 * @param today - today's windows of the device
 * @param info - parsed timeLimit
 */
export function nextRestriction(now: Date, today: TodayWindows, info: TimeLimitInfo): NextRestriction | undefined {
	const candidates: NextRestriction[] = [];
	for (const kind of ['bedtime', 'schooltime'] as const) {
		const window = today[kind];
		if (window.start !== undefined && window.end !== undefined && window.start > now.getTime()) {
			candidates.push({ kind, start: window.start, end: window.end });
		}
	}
	if (candidates.length) {
		return candidates.sort((a, b) => a.start - b.start)[0];
	}
	const sources: [WindowKind, WindowSlot[], boolean | undefined][] = [
		['bedtime', info.bedtime, info.bedtimeEnabled],
		['schooltime', info.schoolTime, info.schoolTimeEnabled],
	];
	for (let offset = 1; offset <= 7; offset++) {
		const date = new Date(now);
		date.setDate(date.getDate() + offset);
		const weekday = isoWeekday(date);
		for (const [kind, slots, enabled] of sources) {
			if (enabled === false) {
				continue;
			}
			for (const slot of slots) {
				if (slot.day !== weekday || !slot.enabled) {
					continue;
				}
				const start = at(date, slot.start);
				let end = at(date, slot.end);
				if (end <= start) {
					end = at(date, slot.end, 1);
				}
				candidates.push({ kind, start: start.getTime(), end: end.getTime() });
			}
		}
		if (candidates.length) {
			return candidates.sort((a, b) => a.start - b.start)[0];
		}
	}
	return undefined;
}

/** Today-effective state of bedtime and school time (HA api.py async_get_time_limit, issues #113/#140). */
export interface TodayPolicyStates {
	/** Bedtime applies today: the newest type-9 bedtime override posted today, else the weekly switch. */
	bedtimeEnabledToday?: boolean;
	/** School time applies today: the newest type-9 school override posted today, else the weekly switch. */
	schoolTimeEnabledToday?: boolean;
	/** Today's explicit school time override (true on, false off), undefined if none was posted today. */
	schoolTimeTodayOverride?: boolean;
}

function startOfDay(now: Date): number {
	const midnight = new Date(now);
	midnight.setHours(0, 0, 0, 0);
	return midnight.getTime();
}

/**
 * Today's overrides of a policy referenced as [weekday, rule] (school time, and bedtime on the newer downtime
 * model): HA `_parse_schooltime_overrides`.
 *
 * @param response - timeLimit answer
 * @param ruleId - policy id
 * @param weekday - ISO weekday of today
 * @param sinceMs - only overrides created since (start of today)
 */
export function ruleOverridesToday(
	response: Json,
	ruleId: string,
	weekday: number,
	sinceMs: number,
): { id: string; created: number; action: number }[] {
	const result: { id: string; created: number; action: number }[] = [];
	const data = Array.isArray(response) && response.length > 1 ? response[1] : undefined;
	if (!Array.isArray(data)) {
		return result;
	}
	for (const element of data) {
		if (!Array.isArray(element)) {
			continue;
		}
		for (const item of element) {
			if (!Array.isArray(item) || item.length < 13 || typeof item[0] !== 'string' || item[2] !== 9) {
				continue;
			}
			const payload = item[12];
			if (!Array.isArray(payload) || payload.length < 5) {
				continue;
			}
			const ref = payload[4];
			if (!Array.isArray(ref) || ref.length < 2 || ref[0] !== weekday || ref[1] !== ruleId) {
				continue;
			}
			const action = payload[0];
			if (action !== 1 && action !== 2) {
				continue;
			}
			const created = Number(item[1]);
			const ts = Number.isFinite(created) ? created : -1;
			if (ts >= sinceMs) {
				result.push({ id: item[0], created: ts, action });
			}
		}
	}
	return result;
}

/**
 * Today-effective bedtime and school time: the newest override of today wins over the weekly switch (Google
 * appends overrides, it does not replace them).
 *
 * @param response - timeLimit answer
 * @param info - parsed timeLimit
 * @param now - current time
 */
export function todayPolicyStates(response: Json, info: TimeLimitInfo, now: Date): TodayPolicyStates {
	const result: TodayPolicyStates = {
		bedtimeEnabledToday: info.bedtimeEnabled,
		schoolTimeEnabledToday: info.schoolTimeEnabled,
	};
	const weekday = isoWeekday(now);
	const since = startOfDay(now);
	const data = Array.isArray(response) && response.length > 1 ? response[1] : undefined;
	if (Array.isArray(data)) {
		const todayCodes = new Set([DAY_CODES[weekday], bedtimeSlotId(info, weekday)]);
		let latestTs = -1;
		let latestAction: number | undefined;
		for (const element of data) {
			if (!Array.isArray(element)) {
				continue;
			}
			for (const item of element) {
				if (!Array.isArray(item) || item.length <= 2 || item[2] !== 9) {
					continue;
				}
				const payload = item.find(
					(p: Json): p is Json[] =>
						Array.isArray(p) && p.length === 4 && typeof p[3] === 'string' && todayCodes.has(p[3]),
				);
				if (!payload || (payload[0] !== 1 && payload[0] !== 2)) {
					continue;
				}
				const created = Number(item[1]);
				const ts = Number.isFinite(created) ? created : -1;
				if (ts >= since && ts >= latestTs) {
					latestTs = ts;
					latestAction = payload[0];
				}
			}
		}
		if (info.bedtimeRuleId) {
			for (const o of ruleOverridesToday(response, info.bedtimeRuleId, weekday, since)) {
				if (o.created >= latestTs) {
					latestTs = o.created;
					latestAction = o.action;
				}
			}
		}
		if (latestAction !== undefined) {
			result.bedtimeEnabledToday = latestAction === 2;
		}
	}
	if (info.schoolRuleId) {
		const overrides = ruleOverridesToday(response, info.schoolRuleId, weekday, since);
		if (overrides.length) {
			const latest = overrides.reduce((a, b) => (b.created > a.created ? b : a));
			result.schoolTimeEnabledToday = latest.action === 2;
			result.schoolTimeTodayOverride = latest.action === 2;
		}
	}
	return result;
}

/**
 * Drop the windows of a policy that is off today (HA coordinator `_gate_windows_on_policy_state`, #155).
 * undefined means unknown: the parser's reading is kept.
 *
 * @param windows - today's windows of a device, changed in place
 * @param bedtimeToday - bedtime applies today
 * @param schoolTimeToday - school time applies today
 */
export function gateWindows(windows: TodayWindows, bedtimeToday?: boolean, schoolTimeToday?: boolean): void {
	for (const [kind, enabled] of [
		['bedtime', bedtimeToday],
		['schooltime', schoolTimeToday],
	] as const) {
		if (enabled === false) {
			windows[kind] = { enabledToday: false, active: false };
		}
	}
}

/** The quota of one weekday as the app shows it (HA schedules.daily_limit_week). */
export interface DailyLimitWeekDay {
	/** ISO weekday. */
	day: number;
	/** Weekly quota, undefined if the day has no row. */
	weeklyMinutes?: number;
	/** Newest type-8 override for the day, undefined if none. */
	overrideMinutes?: number;
	/** true if the override is the one Google applies today. */
	appliedOverride: boolean;
	/** Quota in force: the applied override, else the weekly quota. */
	effectiveMinutes?: number;
	/** State of the weekly row, undefined if the day has no row. */
	enabled?: boolean;
}

/**
 * The seven weekday quotas with today's type-8 override: Google applies only the most recent override, and only
 * while it carries today's code (HA schedules.parse_daily_limit_overrides and daily_limit_week).
 *
 * @param response - timeLimit answer
 * @param info - parsed timeLimit
 * @param today - ISO weekday of today
 */
export function dailyLimitWeek(response: Json, info: TimeLimitInfo, today: number): DailyLimitWeekDay[] {
	const codeDays = new Map<string, number>(Object.entries(DAY_CODES).map(([day, code]) => [code, Number(day)]));
	for (const row of info.dailyLimit) {
		codeDays.set(row.slotId, row.day);
	}
	// day -> device -> [minutes, created]
	const overrides = new Map<number, Map<string, [number, number]>>();
	const data = Array.isArray(response) && response.length > 1 ? response[1] : undefined;
	for (const item of walkLists(data ?? [])) {
		if (item.length < 5 || item[2] !== 8 || typeof item[3] !== 'string' || !item[3]) {
			continue;
		}
		const payload = item
			.slice(4)
			.reverse()
			.find(
				(p: Json): p is Json[] =>
					Array.isArray(p) && p.length >= 3 && isInt(p[1]) && typeof p[2] === 'string' && codeDays.has(p[2]),
			);
		if (!payload) {
			continue;
		}
		const day = codeDays.get(payload[2] as string)!;
		const created = Number(item[1]);
		const createdMs = Number.isFinite(created) ? created : 0;
		const perDevice = overrides.get(day) ?? new Map<string, [number, number]>();
		overrides.set(day, perDevice);
		const previous = perDevice.get(item[3]);
		if (!previous || createdMs >= previous[1]) {
			perDevice.set(item[3], [payload[1] as number, createdMs]);
		}
	}
	let latest: [number, number, number] | undefined;
	for (const [day, perDevice] of overrides) {
		for (const [minutes, created] of perDevice.values()) {
			if (!latest || created >= latest[2]) {
				latest = [day, minutes, created];
			}
		}
	}
	const week: DailyLimitWeekDay[] = [];
	for (let day = 1; day <= 7; day++) {
		const row = info.dailyLimit.find(d => d.day === day);
		let override: [number, number] | undefined;
		for (const value of overrides.get(day)?.values() ?? []) {
			if (!override || value[1] >= override[1]) {
				override = value;
			}
		}
		const applied = day === today && latest !== undefined && latest[0] === day && override !== undefined;
		week.push({
			day,
			weeklyMinutes: row?.minutes,
			overrideMinutes: override?.[0],
			appliedOverride: applied,
			effectiveMinutes: applied ? override![0] : row?.minutes,
			enabled: row?.enabled,
		});
	}
	return week;
}

/** A school day as one window (HA time.py FamilyLinkSchoolTimeTime._slot). */
export interface SchoolDay {
	/** false if the day has slots but none is switched on. */
	enabled: boolean;
	/** Earliest start of the enabled slots, undefined if none. */
	start?: Hm;
	/** Latest end of the enabled slots, undefined if none. */
	end?: Hm;
	/** The enabled windows, "HH:MM-HH:MM". */
	windows: string[];
	/** Slot that takes a new start. */
	firstSlot?: WindowSlot;
	/** Slot that takes a new end. */
	lastSlot?: WindowSlot;
}

/**
 * The school day of a weekday: earliest start to latest end of the enabled slots; undefined if the day has no slot.
 *
 * @param info - parsed timeLimit
 * @param day - ISO weekday
 */
export function schoolDay(info: TimeLimitInfo, day: number): SchoolDay | undefined {
	const all = info.schoolTime.filter(s => s.day === day);
	if (!all.length) {
		return undefined;
	}
	const slots = all.filter(s => s.enabled).sort((a, b) => a.start[0] - b.start[0] || a.start[1] - b.start[1]);
	if (!slots.length) {
		return { enabled: false, windows: [] };
	}
	const last = slots.reduce((a, b) => (b.end[0] * 60 + b.end[1] > a.end[0] * 60 + a.end[1] ? b : a));
	return {
		enabled: true,
		start: slots[0].start,
		end: last.end,
		windows: slots.map(s => `${formatHm(s.start)}-${formatHm(s.end)}`),
		firstSlot: slots[0],
		lastSlot: last,
	};
}

/**
 * Fixed wording of a moment: "at 22:00" today, "tomorrow 07:00", "Mon 22:00" later (HA describe_time_at).
 *
 * @param target - moment (ms)
 * @param now - current time
 */
export function describeTimeAt(target: number, now: Date): string {
	const date = new Date(target);
	const dayOf = (d: Date): number => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS;
	const days = dayOf(date) - dayOf(now);
	const clock = formatHm([date.getHours(), date.getMinutes()]);
	if (days <= 0 || (days === 1 && clock === '00:00')) {
		return `at ${clock}`;
	}
	if (days === 1) {
		return `tomorrow ${clock}`;
	}
	return `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][isoWeekday(date) - 1]} ${clock}`;
}

/** The next restriction of a device as HA's next restriction sensor words it. */
export interface DeviceNextRestriction {
	/** Text, e.g. "Bedtime at 20:00", "School time (ends at 13:00)", "No restrictions". */
	text: string;
	/** bedtime, school_time, daily_limit or empty. */
	kind: string;
	/** Moment it starts or ends (ms), null if none. */
	time: number | null;
}

/**
 * Next restriction of a device (HA sensor.NextRestrictionSensor): a running window and its end, then a window
 * starting later today, then a daily limit reached within 30 minutes, then the weekly schedule from tomorrow on.
 *
 * @param now - current time
 * @param today - today's windows of the device (gated by the policy state)
 * @param info - parsed timeLimit, undefined if not read
 * @param limit - daily limit state of the device
 * @param limit.dailyLimitEnabled - daily limit on
 * @param limit.remaining - minutes left (null if no limit)
 */
export function deviceNextRestriction(
	now: Date,
	today: TodayWindows,
	info: TimeLimitInfo | undefined,
	limit: { dailyLimitEnabled?: boolean; remaining: number | null },
): DeviceNextRestriction {
	const kinds = [
		['Bedtime', 'bedtime', today.bedtime],
		['School time', 'school_time', today.schooltime],
	] as const;
	for (const [label, kind, window] of kinds) {
		if (window.active && window.end) {
			return { text: `${label} (ends ${describeTimeAt(window.end, now)})`, kind, time: window.end };
		}
	}
	for (const [label, kind, window] of kinds) {
		if (window.start && window.start > now.getTime()) {
			return { text: `${label} ${describeTimeAt(window.start, now)}`, kind, time: window.start };
		}
	}
	const remaining = limit.remaining ?? 0;
	if (limit.dailyLimitEnabled && remaining > 0 && remaining <= 30) {
		return { text: 'Daily limit soon reached', kind: 'daily_limit', time: now.getTime() + remaining * 60000 };
	}
	if (info) {
		const upcoming = nextRestriction(
			now,
			{ bedtime: { enabledToday: false, active: false }, schooltime: { enabledToday: false, active: false } },
			info,
		);
		if (upcoming) {
			const label = upcoming.kind === 'bedtime' ? 'Bedtime' : 'School time';
			return {
				text: `${label} ${describeTimeAt(upcoming.start, now)}`,
				kind: upcoming.kind === 'bedtime' ? 'bedtime' : 'school_time',
				time: upcoming.start,
			};
		}
	}
	return { text: 'No restrictions', kind: '', time: null };
}
