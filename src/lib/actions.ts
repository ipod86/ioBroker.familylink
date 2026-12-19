/**
 * The write commands, as sequences of API calls like HAFamilyLink sends them
 * (MIT, https://github.com/noiwid/HAFamilyLink, custom_components/familylink/client/api.py).
 */
import * as payloads from './payloads';
import {
	bedtimeSlotId,
	bonusOverrideIds,
	dailyLimitOverrideIds,
	dailyLimitSlotId,
	findOverrides,
	isoWeekday,
	parseTimeLimit,
	schoolTimeOverrideIds,
	type Hm,
	type TimeLimitInfo,
} from './schedule';

/** The part of FamilyLinkApi the actions use (an interface, so tests can record the calls). */
export interface ActionApi {
	/** GET timeLimit. */
	getTimeLimit(childId: string): Promise<unknown>;
	/** GET appliedTimeLimits. */
	getAppliedTimeLimits(childId: string): Promise<unknown>;
	/** POST timeLimitOverrides:batchCreate. */
	createOverrides(childId: string, overrides: unknown[][]): Promise<void>;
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
	performSettingAction(body: unknown[]): Promise<unknown>;
	/** POST websites:updateRestrictions. */
	updateWebsites(childId: string, body: Record<string, unknown>): Promise<void>;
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

/** Default bedtime used when today has no weekly slot (as HAFamilyLink). */
const DEFAULT_BEDTIME: [Hm, Hm] = [
	[21, 30],
	[7, 0],
];

/** The write commands. */
export class FamilyLinkActions {
	/**
	 * Create the actions.
	 *
	 * @param api - API client
	 * @param now - clock (tests)
	 */
	constructor(
		private readonly api: ActionApi,
		private readonly now: () => Date = () => new Date(),
	) {}

	private async timeLimit(childId: string): Promise<{ raw: unknown; info: TimeLimitInfo }> {
		const raw = await this.api.getTimeLimit(childId);
		return { raw, info: parseTimeLimit(raw) };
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
	 * Switch bedtime on or off: the weekly switch, plus an override so it applies today as well.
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
			for (const id of schoolTimeOverrideIds(findOverrides(raw), info.schoolRuleId, weekday)) {
				await this.api.deleteOverride(childId, id);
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
	 * Weekly daily limit of one weekday. Keeps the global switch as it is.
	 *
	 * @param childId - child
	 * @param day - ISO weekday
	 * @param minutes - 0 ... 1440
	 */
	async setWeeklyDailyLimit(childId: string, day: number, minutes: number): Promise<void> {
		checkMinutes(minutes);
		const { info } = await this.timeLimit(childId);
		await this.api.updateTimeLimit(
			childId,
			payloads.weeklyDailyLimitUpdate(
				childId,
				dailyLimitSlotId(info, day),
				Math.round(minutes),
				info.dailyLimitEnabled !== false,
			),
		);
	}

	/**
	 * Daily limit of today for one device.
	 *
	 * @param childId - child
	 * @param deviceId - device
	 * @param minutes - 0 ... 1440
	 */
	async setTodayDailyLimit(childId: string, deviceId: string, minutes: number): Promise<void> {
		checkMinutes(minutes);
		const { info } = await this.timeLimit(childId);
		const slot = dailyLimitSlotId(info, isoWeekday(this.now()));
		await this.api.createOverrides(childId, [
			payloads.dailyLimitTodayOverride(deviceId, Math.round(minutes), slot),
		]);
	}

	/**
	 * Change the weekly bedtime of a day. A missing start or end keeps the current one.
	 *
	 * @param childId - child
	 * @param day - ISO weekday
	 * @param start - new start, undefined = keep
	 * @param end - new end, undefined = keep
	 */
	async setWeeklyBedtime(childId: string, day: number, start?: Hm, end?: Hm): Promise<void> {
		const { info } = await this.timeLimit(childId);
		const slot = info.bedtime.find(s => s.day === day);
		const newStart = start ?? slot?.start ?? DEFAULT_BEDTIME[0];
		const newEnd = end ?? slot?.end ?? DEFAULT_BEDTIME[1];
		await this.api.updateTimeLimit(
			childId,
			payloads.weeklyWindowUpdate(childId, bedtimeSlotId(info, day), newStart, newEnd),
			false,
		);
	}

	/**
	 * Change the weekly school time of a day (its first slot; Google does not create a slot with this call).
	 *
	 * @param childId - child
	 * @param day - ISO weekday
	 * @param start - new start, undefined = keep
	 * @param end - new end, undefined = keep
	 */
	async setWeeklySchoolTime(childId: string, day: number, start?: Hm, end?: Hm): Promise<void> {
		const { info } = await this.timeLimit(childId);
		const slot = info.schoolTime.find(s => s.day === day);
		if (!slot) {
			throw new ActionError('This day has no school time in Family Link, add it in the app first');
		}
		const newStart = start ?? slot.start;
		const newEnd = end ?? slot.end;
		if (newEnd[0] * 60 + newEnd[1] <= newStart[0] * 60 + newStart[1]) {
			throw new ActionError('School time must end after it starts');
		}
		await this.api.updateTimeLimit(
			childId,
			payloads.weeklyWindowUpdate(childId, slot.slotId, newStart, newEnd),
			false,
		);
	}

	/**
	 * Cancel every time bonus of a device granted today.
	 *
	 * @param childId - child
	 * @param deviceId - device
	 * @returns number of cancelled bonuses
	 */
	async cancelBonus(childId: string, deviceId: string): Promise<number> {
		const startOfDay = new Date(this.now());
		startOfDay.setHours(0, 0, 0, 0);
		const overrides = [
			...findOverrides(await this.api.getTimeLimit(childId)),
			...findOverrides(await this.api.getAppliedTimeLimits(childId)),
		];
		const ids = [...new Set(bonusOverrideIds(overrides, deviceId, startOfDay.getTime()))];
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
	 * Own daily limit of an app: minutes, or a negative value to remove it.
	 *
	 * @param childId - child
	 * @param packageName - app
	 * @param minutes - minutes, < 0 = no own limit
	 */
	async setAppLimit(childId: string, packageName: string, minutes: number): Promise<void> {
		if (minutes >= 0) {
			checkMinutes(minutes);
		}
		await this.api.updateAppRestrictions(
			childId,
			payloads.appLimitUpdate(childId, packageName, minutes >= 0 ? minutes : -1),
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
		await this.api.updateAppRestrictions(childId, payloads.appLimitUpdate(childId, packageName, allowed ? -2 : -1));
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
	 * Chrome web filter.
	 *
	 * @param childId - child
	 * @param level - approved_only or filtered
	 */
	async setWebFilter(childId: string, level: string): Promise<void> {
		if (!(level in payloads.WEB_FILTER_VALUES)) {
			throw new ActionError('Use approved_only or filtered');
		}
		await this.api.performSettingAction(payloads.webFilterAction(childId, level));
	}

	/**
	 * Allow, block or remove a site.
	 *
	 * @param childId - child
	 * @param action - allow, block or remove
	 * @param site - site pattern (e.g. example.com)
	 * @param current - current lists, to know what to remove
	 * @param current.approved - allowed sites
	 * @param current.blocked - blocked sites
	 */
	async changeSite(
		childId: string,
		action: 'allow' | 'block' | 'remove',
		site: string,
		current: { approved: string[]; blocked: string[] },
	): Promise<void> {
		const pattern = site.trim();
		if (!pattern || /\s/.test(pattern)) {
			throw new ActionError(`Invalid site "${site}"`);
		}
		const insert: [string, string][] = [];
		const remove: [string, string][] = [];
		if (action === 'allow') {
			insert.push([pattern, 'ALLOW']);
			if (current.blocked.includes(pattern)) {
				remove.push([pattern, 'BLOCK']);
			}
		} else if (action === 'block') {
			insert.push([pattern, 'BLOCK']);
			if (current.approved.includes(pattern)) {
				remove.push([pattern, 'ALLOW']);
			}
		} else {
			if (current.approved.includes(pattern)) {
				remove.push([pattern, 'ALLOW']);
			}
			if (current.blocked.includes(pattern)) {
				remove.push([pattern, 'BLOCK']);
			}
			if (!remove.length) {
				throw new ActionError(`"${pattern}" is neither allowed nor blocked`);
			}
		}
		await this.api.updateWebsites(childId, payloads.websiteUpdate(insert, remove));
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

function checkMinutes(minutes: number): void {
	if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) {
		throw new ActionError(`Invalid minutes "${minutes}", use 0 to 1440`);
	}
}
