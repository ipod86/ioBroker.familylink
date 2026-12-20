"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var actions_exports = {};
__export(actions_exports, {
  ActionError: () => ActionError,
  FamilyLinkActions: () => FamilyLinkActions,
  MAX_SYNC_DOMAINS: () => MAX_SYNC_DOMAINS,
  PAUSE_MINUTES: () => PAUSE_MINUTES,
  SCHOOL_WHITELIST: () => SCHOOL_WHITELIST,
  appLimitSetting: () => appLimitSetting
});
module.exports = __toCommonJS(actions_exports);
var payloads = __toESM(require("./payloads"));
var import_parse = require("./parse");
var import_schedule = require("./schedule");
var import_websites = require("./websites");
class ActionError extends Error {
  /**
   * Create the error.
   *
   * @param message - what the user has to know
   */
  constructor(message) {
    super(message);
    this.name = "ActionError";
  }
}
const DEFAULT_BEDTIME = [
  [21, 30],
  [7, 0]
];
const SCHOOL_WHITELIST = [
  "com.android.dialer",
  "com.android.contacts",
  "com.android.mms",
  "com.google.android.apps.messaging",
  "com.android.settings",
  "com.android.deskclock",
  "com.google.android.apps.maps",
  "com.android.emergency",
  "com.android.systemui",
  "com.android.launcher3",
  "com.google.android.gms"
];
const PAUSE_MINUTES = 1;
const UNLIMITED = -2;
const NO_LIMIT = -1;
const MAX_SYNC_DOMAINS = 2e3;
const UPDATE_BATCH = 2500;
const SYNC_REMOVE_FLOOR = 20;
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function appLimitSetting(app) {
  const supervision = isObject(app.supervisionSetting) ? app.supervisionSetting : {};
  if (supervision.hidden) {
    return void 0;
  }
  const always = isObject(supervision.alwaysAllowedAppInfo) ? supervision.alwaysAllowedAppInfo : {};
  if (always.alwaysAllowedState === "alwaysAllowedStateEnabled") {
    return UNLIMITED;
  }
  const limit = isObject(supervision.usageLimit) ? supervision.usageLimit : {};
  if (limit.enabled && Number.isInteger(limit.dailyUsageLimitMins)) {
    return limit.dailyUsageLimitMins;
  }
  return NO_LIMIT;
}
function appsOf(data) {
  const result = /* @__PURE__ */ new Map();
  const list = isObject(data) && Array.isArray(data.apps) ? data.apps : [];
  for (const app of list) {
    if (isObject(app) && typeof app.packageName === "string" && app.packageName) {
      result.set(app.packageName, app);
    }
  }
  return result;
}
function websiteLists(data) {
  const lists = { approved: [], blocked: [] };
  const items = isObject(data) && Array.isArray(data.explicitWebsiteExceptions) ? data.explicitWebsiteExceptions : [];
  for (const item of items) {
    if (!isObject(item) || typeof item.pattern !== "string") {
      continue;
    }
    const kind = typeof item.exceptionType === "string" ? item.exceptionType.toLowerCase() : "";
    if (kind === "allow") {
      lists.approved.push(item.pattern);
    } else if (kind === "block") {
      lists.blocked.push(item.pattern);
    }
  }
  return lists;
}
function coveredOf(data) {
  const covered = /* @__PURE__ */ new Set();
  const items = isObject(data) && Array.isArray(data.filteredExceptions) ? data.filteredExceptions : [];
  for (const item of items) {
    if (isObject(item) && isObject(item.exception) && typeof item.exception.pattern === "string") {
      covered.add(item.exception.pattern);
    }
  }
  return covered;
}
function* batches(insert, remove) {
  const entries = [
    ...insert.map((e) => [e, true]),
    ...remove.map((e) => [e, false])
  ];
  for (let start = 0; start < entries.length; start += UPDATE_BATCH) {
    const chunk = entries.slice(start, start + UPDATE_BATCH);
    yield [chunk.filter(([, ins]) => ins).map(([e]) => e), chunk.filter(([, ins]) => !ins).map(([e]) => e)];
  }
}
function minutesOf(hm) {
  return hm[0] * 60 + hm[1];
}
class FamilyLinkActions {
  /**
   * Create the actions.
   *
   * @param api - API client
   * @param now - clock (tests)
   * @param sleep - wait; the adapter passes its own timer (cleared on unload), the default does not wait (tests)
   * @param options - options
   */
  constructor(api, now = () => /* @__PURE__ */ new Date(), sleep = () => Promise.resolve(), options = {}) {
    this.api = api;
    this.now = now;
    this.sleep = sleep;
    this.lockKeepsAllowedApps = options.lockKeepsAllowedApps ?? true;
  }
  api;
  now;
  sleep;
  /** Lock with code 7 instead of 1. */
  lockKeepsAllowedApps;
  async timeLimit(childId) {
    const raw = await this.api.getTimeLimit(childId);
    return { raw, info: (0, import_schedule.parseTimeLimit)(raw) };
  }
  startOfToday() {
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
  async setDailyLimitEnabled(childId, enable) {
    await this.api.updateTimeLimit(childId, payloads.dailyLimitSwitchUpdate(childId, enable));
    if (enable) {
      return 0;
    }
    const { raw } = await this.timeLimit(childId);
    const ids = (0, import_schedule.dailyLimitOverrideIds)((0, import_schedule.findOverrides)(raw));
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
  async setBedtimeEnabled(childId, enable) {
    const { info } = await this.timeLimit(childId);
    if (!info.bedtimeRuleId) {
      throw new ActionError("Family Link sent no bedtime rule for this child, set up bedtime in the app first");
    }
    await this.api.updateTimeLimit(childId, payloads.weeklyPolicyUpdate(childId, info.bedtimeRuleId, enable));
    const weekday = (0, import_schedule.isoWeekday)(this.now());
    const slot = info.bedtime.find((s) => s.day === weekday);
    const [start, end] = slot ? [slot.start, slot.end] : DEFAULT_BEDTIME;
    await this.api.createOverrides(childId, [
      payloads.bedtimeTodayOverride(enable, start, end, (0, import_schedule.bedtimeSlotId)(info, weekday))
    ]);
  }
  /**
   * Switch school time on or off: the weekly switch, plus an override from now to 23:59 for today.
   *
   * @param childId - child
   * @param enable - on
   */
  async setSchoolTimeEnabled(childId, enable) {
    const { raw, info } = await this.timeLimit(childId);
    if (!info.schoolRuleId) {
      throw new ActionError("Family Link sent no school time rule for this child, set it up in the app first");
    }
    const now = this.now();
    const weekday = (0, import_schedule.isoWeekday)(now);
    await this.api.updateTimeLimit(childId, payloads.weeklyPolicyUpdate(childId, info.schoolRuleId, enable));
    if (!enable) {
      for (const o of (0, import_schedule.ruleOverridesToday)(raw, info.schoolRuleId, weekday, Number.NEGATIVE_INFINITY)) {
        await this.api.deleteOverride(childId, o.id);
      }
    }
    await this.api.createOverrides(childId, [
      payloads.schoolTimeTodayOverride(
        enable,
        [now.getHours(), now.getMinutes()],
        [23, 59],
        weekday,
        info.schoolRuleId
      )
    ]);
  }
  /**
   * Allow or block the apps with unlimited time during downtime.
   *
   * @param childId - child
   * @param allow - allowed
   */
  async setDowntimeUnlimitedApps(childId, allow) {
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
  async setWeeklyDailyLimit(childId, day, minutes, deviceIds) {
    checkMinutes(minutes);
    const { info } = await this.timeLimit(childId);
    const limitOn = info.dailyLimitEnabled !== false;
    const rounded = Math.round(minutes);
    await this.api.updateTimeLimit(
      childId,
      payloads.weeklyDailyLimitUpdate(childId, (0, import_schedule.dailyLimitSlotId)(info, day), rounded, limitOn)
    );
    if (day === (0, import_schedule.isoWeekday)(this.now()) && limitOn) {
      const slot = (0, import_schedule.dailyLimitSlotId)(info, day);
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
  async setTodayDailyLimit(childId, deviceIds, minutes) {
    checkMinutes(minutes);
    const { info } = await this.timeLimit(childId);
    const today = (0, import_schedule.isoWeekday)(this.now());
    const rounded = Math.round(minutes);
    const slot = (0, import_schedule.dailyLimitSlotId)(info, today);
    if (info.dailyLimitEnabled === false) {
      await this.api.updateTimeLimit(childId, payloads.weeklyDailyLimitUpdate(childId, slot, rounded, false));
      return "weekly";
    }
    if (!deviceIds.length) {
      throw new ActionError("No device of this child takes a daily limit");
    }
    for (const deviceId of deviceIds) {
      await this.api.createOverrides(childId, [payloads.dailyLimitTodayOverride(deviceId, rounded, slot)]);
    }
    return "override";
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
  async setWeeklyBedtime(childId, day, bound, value) {
    const { info } = await this.timeLimit(childId);
    const slot = info.bedtime.find((s) => s.day === day);
    if (!slot) {
      throw new ActionError(`The ${import_schedule.DAY_NAMES[day]} bedtime is not known, the other bound is unknown`);
    }
    let start = bound === "start" ? value : slot.start;
    const end = bound === "end" ? value : slot.end;
    if (bound === "start" && start[0] === 0 && start[1] === 0) {
      start = [23, 59];
    }
    await this.api.updateTimeLimit(
      childId,
      payloads.weeklyWindowUpdate(childId, (0, import_schedule.bedtimeSlotId)(info, day), start, end),
      false
    );
  }
  /**
   * Bedtime for today only (HA set_bedtime scope today): a type-9 override, the weekly schedule stays.
   *
   * @param childId - child
   * @param start - start
   * @param end - end
   */
  async setBedtimeToday(childId, start, end) {
    const { info } = await this.timeLimit(childId);
    const day = (0, import_schedule.isoWeekday)(this.now());
    await this.api.createOverrides(childId, [
      payloads.bedtimeTodayOverride(true, start, end, (0, import_schedule.bedtimeSlotId)(info, day))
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
  async setWeeklySchoolTime(childId, day, bound, value) {
    const { info } = await this.timeLimit(childId);
    const school = (0, import_schedule.schoolDay)(info, day);
    const target = bound === "start" ? school?.firstSlot : school?.lastSlot;
    if (!target) {
      throw new ActionError(`Cannot set the ${import_schedule.DAY_NAMES[day]} school time: the other bound is unknown`);
    }
    const start = bound === "start" ? value : target.start;
    const end = bound === "end" ? value : target.end;
    if (minutesOf(end) <= minutesOf(start)) {
      throw new ActionError("School time must end after it starts (it cannot run past midnight)");
    }
    await this.api.updateTimeLimit(
      childId,
      payloads.weeklySchoolSlotsUpdate(childId, [[target.slotId, start, end]]),
      false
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
  async setSchoolTimeWindows(childId, day, windows) {
    if (!windows.length) {
      throw new ActionError("No school time window given");
    }
    for (let i = 0; i < windows.length; i++) {
      const [start, end] = windows[i];
      if (minutesOf(end) <= minutesOf(start)) {
        throw new ActionError(
          `Invalid school time window ${(0, import_schedule.formatHm)(start)}-${(0, import_schedule.formatHm)(end)}: the end must be after the start`
        );
      }
      if (i > 0 && minutesOf(start) <= minutesOf(windows[i - 1][1])) {
        throw new ActionError("School time windows go in order and must not overlap");
      }
    }
    if (windows.length > 2) {
      throw new ActionError("Family Link allows one break per day, so at most two windows");
    }
    const { info } = await this.timeLimit(childId);
    const rows = info.schoolTime.filter((s) => s.day === day).sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
    if (!rows.length) {
      throw new ActionError(
        `No weekly school time slot for ${import_schedule.DAY_NAMES[day]}: create one in the Family Link app first`
      );
    }
    const kept = Math.min(rows.length, windows.length);
    const updated = rows.slice(0, kept).map((row, i) => [row.slotId, windows[i][0], windows[i][1]]);
    const deleted = rows.slice(kept).map((row) => row.slotId);
    let created = [];
    if (windows.length > kept) {
      if (!info.schoolRuleId) {
        throw new ActionError(
          "Cannot add a school time window: the school time rule of this account is not known"
        );
      }
      created = windows.slice(kept).map(([start, end]) => [day, start, end, info.schoolRuleId]);
    }
    const anchor = updated.slice(0, 1);
    for (const row of created) {
      await this.api.updateTimeLimit(childId, payloads.weeklySchoolSlotsUpdate(childId, anchor, [row]), false);
    }
    for (const slotId of deleted) {
      await this.api.updateTimeLimit(
        childId,
        payloads.weeklySchoolSlotsUpdate(childId, anchor, [], [slotId]),
        false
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
  async setSchoolTimeDayEnabled(childId, day, enable) {
    const { info } = await this.timeLimit(childId);
    const rows = info.schoolTime.filter((s) => s.day === day);
    if (!rows.length) {
      throw new ActionError(
        `No weekly school time slot for ${import_schedule.DAY_NAMES[day]}: create one in the Family Link app first`
      );
    }
    for (const row of rows) {
      await this.api.updateTimeLimit(
        childId,
        payloads.weeklyWindowStateUpdate(childId, row.slotId, enable),
        false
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
  async setBedtimeDayEnabled(childId, day, enable) {
    const { info } = await this.timeLimit(childId);
    const slot = info.bedtime.find((s) => s.day === day);
    if (!slot) {
      throw new ActionError(`No weekly bedtime slot for ${import_schedule.DAY_NAMES[day]}`);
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
  async setSchoolTimeToday(childId, start, end) {
    if (minutesOf(end) <= minutesOf(start)) {
      throw new ActionError("School time must end after it starts (it cannot run past midnight)");
    }
    const { raw, info } = await this.timeLimit(childId);
    if (!info.schoolRuleId) {
      throw new ActionError("Could not find the school time rule of this account");
    }
    const today = (0, import_schedule.isoWeekday)(this.now());
    for (const o of (0, import_schedule.ruleOverridesToday)(raw, info.schoolRuleId, today, Number.NEGATIVE_INFINITY)) {
      await this.api.deleteOverride(childId, o.id);
    }
    await this.api.createOverrides(childId, [
      payloads.schoolTimeTodayOverride(true, start, end, today, info.schoolRuleId)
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
  async setLocked(childId, deviceId, lock, bonusOverrideId) {
    if (lock && bonusOverrideId) {
      try {
        await this.api.deleteOverride(childId, bonusOverrideId);
        await this.sleep(1e3);
      } catch {
      }
    }
    await this.api.createOverrides(childId, [payloads.lockOverride(deviceId, lock, this.lockKeepsAllowedApps)]);
  }
  async bonusVisible(childId, deviceId) {
    try {
      for (const delay of [3e3, 5e3]) {
        await this.sleep(delay);
        const applied = (0, import_parse.parseAppliedLimits)(await this.api.getAppliedTimeLimits(childId), this.now());
        if (applied.find((a) => a.deviceId === deviceId)?.bonusOverrideId) {
          return true;
        }
      }
      return false;
    } catch {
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
  async addBonus(childId, deviceId, minutes) {
    checkMinutes(minutes);
    const shape = payloads.bonusShape(deviceId);
    const answer = await this.api.createOverrides(childId, [payloads.bonusOverride(deviceId, minutes, shape)]);
    if (await this.bonusVisible(childId, deviceId)) {
      return true;
    }
    if (shape !== "chromeos") {
      return false;
    }
    const created = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(
      JSON.stringify(answer ?? "")
    );
    if (created) {
      await this.api.deleteOverride(childId, created[0]).catch(() => void 0);
    }
    await this.api.createOverrides(childId, [payloads.bonusOverride(deviceId, minutes, "android")]);
    return this.bonusVisible(childId, deviceId);
  }
  /**
   * Cancel every time bonus of a device granted today.
   *
   * @param childId - child
   * @param deviceId - device
   * @returns number of cancelled bonuses
   */
  async cancelBonus(childId, deviceId) {
    const overrides = [
      ...(0, import_schedule.findOverrides)(await this.api.getTimeLimit(childId)),
      ...(0, import_schedule.findOverrides)(await this.api.getAppliedTimeLimits(childId))
    ];
    const ids = [...new Set((0, import_schedule.bonusOverrideIds)(overrides, deviceId, this.startOfToday()))];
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
  async setAppBlocked(childId, packageName, blocked) {
    await this.api.updateAppRestrictions(childId, payloads.appBlockUpdate(childId, packageName, blocked));
  }
  /**
   * Own daily limit of an app: minutes, -1 no own limit, -2 always allowed.
   *
   * @param childId - child
   * @param packageName - app
   * @param minutes - minutes, -1 or -2
   */
  async setAppLimit(childId, packageName, minutes) {
    if (minutes >= 0) {
      checkMinutes(minutes);
    }
    await this.api.updateAppRestrictions(
      childId,
      payloads.appLimitUpdate(
        childId,
        packageName,
        minutes >= 0 ? minutes : minutes === UNLIMITED ? UNLIMITED : NO_LIMIT
      )
    );
  }
  /**
   * Make an app always allowed, or remove that (removes an own limit too, as in the app).
   *
   * @param childId - child
   * @param packageName - app
   * @param allowed - always allowed
   */
  async setAppAlwaysAllowed(childId, packageName, allowed) {
    await this.api.updateAppRestrictions(
      childId,
      payloads.appLimitUpdate(childId, packageName, allowed ? UNLIMITED : NO_LIMIT)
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
  async pauseApps(childId, packages, saved) {
    const apps = appsOf(await this.api.getAppsAndUsage(childId));
    const paused = [];
    const skipped = [];
    for (const pkg of [...new Set(packages)]) {
      const app = apps.get(pkg);
      const current = app ? appLimitSetting(app) : NO_LIMIT;
      if (current === void 0) {
        skipped.push(pkg);
        continue;
      }
      if (!(pkg in saved) || app && current !== PAUSE_MINUTES && current !== saved[pkg]) {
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
  async resumeApps(childId, packages, saved) {
    const wanted = [...new Set(packages.length ? packages : Object.keys(saved))];
    let apps;
    if (wanted.some((p) => p in saved)) {
      try {
        apps = appsOf(await this.api.getAppsAndUsage(childId));
      } catch {
        apps = void 0;
      }
    }
    const result = {
      resumed: [],
      kept: [],
      skipped: [],
      notPaused: []
    };
    for (const pkg of wanted) {
      if (!(pkg in saved)) {
        result.notPaused.push(pkg);
        continue;
      }
      const app = apps?.get(pkg);
      const current = app ? appLimitSetting(app) : void 0;
      if (app && current === void 0) {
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
  async blockDeviceForSchool(childId, extraWhitelist = []) {
    const whitelist = /* @__PURE__ */ new Set([...SCHOOL_WHITELIST, ...extraWhitelist]);
    const apps = appsOf(await this.api.getAppsAndUsage(childId));
    const result = { blocked: 0, unblocked: 0, failed: [] };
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
  async unblockAllApps(childId) {
    const apps = appsOf(await this.api.getAppsAndUsage(childId));
    const result = { unblocked: 0, failed: [] };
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
  async ring(childId, deviceId) {
    await this.api.ringDevice(childId, deviceId);
  }
  /**
   * Who may call and text the child.
   *
   * @param childId - child
   * @param level - 1, 3 or 4
   */
  async setContactRestriction(childId, level) {
    if (![1, 3, 4].includes(level)) {
      throw new ActionError("Use 1 (anyone), 3 (only contacts I add) or 4 (contacts I add and limited groups)");
    }
    await this.api.setContactRestriction(childId, level);
  }
  /**
   * Chrome web filter (HA sends it without Accept-Language).
   *
   * @param childId - child
   * @param level - approved_only or filtered
   */
  async setWebFilter(childId, level) {
    if (!(level in payloads.WEB_FILTER_VALUES)) {
      throw new ActionError("Use approved_only or filtered");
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
  async addSites(childId, action, sites) {
    const patterns = normalizeAll(sites);
    const kind = action === "allow" ? "ALLOW" : "BLOCK";
    await this.api.updateWebsites(
      childId,
      payloads.websiteUpdate(
        patterns.map((p) => [p, kind]),
        []
      )
    );
  }
  /**
   * Remove sites from both lists, read fresh from Google (HA remove_site).
   *
   * @param childId - child
   * @param sites - sites
   * @returns removed and not listed patterns
   */
  async removeSites(childId, sites) {
    const patterns = normalizeAll(sites);
    const current = websiteLists(await this.api.getWebsites(childId));
    const remove = [
      ...patterns.filter((p) => current.blocked.includes(p)).map((p) => [p, "BLOCK"]),
      ...patterns.filter((p) => current.approved.includes(p)).map((p) => [p, "ALLOW"])
    ];
    const notListed = patterns.filter((p) => !current.blocked.includes(p) && !current.approved.includes(p));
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
  async syncSiteList(childId, text, pushed, maxDomains = MAX_SYNC_DOMAINS) {
    const ignored = [];
    const domains = (0, import_websites.parseSiteList)(text, ignored);
    if (!domains.length) {
      throw new ActionError(
        `The site list has no usable domains (${ignored.length} entries ignored), nothing was changed`
      );
    }
    if (domains.length > maxDomains) {
      throw new ActionError(`The site list has ${domains.length} domains, more than ${maxDomains}`);
    }
    const current = websiteLists(await this.api.getWebsites(childId));
    const blocked = new Set(current.blocked);
    const wanted = [];
    let skipped = 0;
    for (const domain of domains) {
      if (current.approved.some((p) => (0, import_websites.approvalOverlaps)(p, domain))) {
        skipped++;
        continue;
      }
      for (const p of (0, import_websites.domainPatterns)(domain)) {
        if (!wanted.includes(p)) {
          wanted.push(p);
        }
      }
    }
    const wantedSet = new Set(wanted);
    const insert = wanted.filter((p) => !blocked.has(p)).map((p) => [p, "BLOCK"]);
    const remove = [...pushed].filter((p) => !wantedSet.has(p) && blocked.has(p)).sort().map((p) => [p, "BLOCK"]);
    if (remove.length > Math.max(SYNC_REMOVE_FLOOR, Math.floor(pushed.size / 2))) {
      throw new ActionError(
        `Refusing to remove ${remove.length} of the ${pushed.size} entries the list added: it looks cut short. Nothing was changed`
      );
    }
    let covered = /* @__PURE__ */ new Set();
    for (const [batchInsert, batchRemove] of batches(insert, remove)) {
      const answer = await this.api.updateWebsites(childId, payloads.websiteUpdate(batchInsert, batchRemove));
      covered = /* @__PURE__ */ new Set([...covered, ...coveredOf(answer)]);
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
      ignored: ignored.length
    };
  }
  /**
   * Stop a site list sync: remove everything it added (HA sync_site_list stop).
   *
   * @param childId - child
   * @param pushed - patterns the list added, emptied
   * @returns number removed
   */
  async stopSiteListSync(childId, pushed) {
    const current = websiteLists(await this.api.getWebsites(childId));
    const remove = [...pushed].sort().filter((p) => current.blocked.includes(p)).map((p) => [p, "BLOCK"]);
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
  async setPlaySetting(childId, kind, value, category) {
    if (kind === "appsRating" && !category) {
      throw new ActionError("The rating category is not known yet, wait for the next poll");
    }
    return this.api.performSettingAction(
      payloads.playSettingAction(
        childId,
        kind === "approval" ? "7" : "13",
        kind === "approval" ? null : category ?? null,
        value
      )
    );
  }
}
function normalizeAll(sites) {
  const patterns = [];
  for (const site of sites) {
    let pattern;
    try {
      pattern = (0, import_websites.normalizeSite)(site);
    } catch (e) {
      throw new ActionError(e.message);
    }
    if (!patterns.includes(pattern)) {
      patterns.push(pattern);
    }
  }
  if (!patterns.length) {
    throw new ActionError("No site given");
  }
  return patterns;
}
function checkMinutes(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) {
    throw new ActionError(`Invalid minutes "${minutes}", use 0 to 1440`);
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ActionError,
  FamilyLinkActions,
  MAX_SYNC_DOMAINS,
  PAUSE_MINUTES,
  SCHOOL_WHITELIST,
  appLimitSetting
});
//# sourceMappingURL=actions.js.map
