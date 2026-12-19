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
  FamilyLinkActions: () => FamilyLinkActions
});
module.exports = __toCommonJS(actions_exports);
var payloads = __toESM(require("./payloads"));
var import_schedule = require("./schedule");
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
class FamilyLinkActions {
  /**
   * Create the actions.
   *
   * @param api - API client
   * @param now - clock (tests)
   */
  constructor(api, now = () => /* @__PURE__ */ new Date()) {
    this.api = api;
    this.now = now;
  }
  api;
  now;
  async timeLimit(childId) {
    const raw = await this.api.getTimeLimit(childId);
    return { raw, info: (0, import_schedule.parseTimeLimit)(raw) };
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
   * Switch bedtime on or off: the weekly switch, plus an override so it applies today as well.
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
      for (const id of (0, import_schedule.schoolTimeOverrideIds)((0, import_schedule.findOverrides)(raw), info.schoolRuleId, weekday)) {
        await this.api.deleteOverride(childId, id);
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
   * Weekly daily limit of one weekday. Keeps the global switch as it is.
   *
   * @param childId - child
   * @param day - ISO weekday
   * @param minutes - 0 ... 1440
   */
  async setWeeklyDailyLimit(childId, day, minutes) {
    checkMinutes(minutes);
    const { info } = await this.timeLimit(childId);
    await this.api.updateTimeLimit(
      childId,
      payloads.weeklyDailyLimitUpdate(
        childId,
        (0, import_schedule.dailyLimitSlotId)(info, day),
        Math.round(minutes),
        info.dailyLimitEnabled !== false
      )
    );
  }
  /**
   * Daily limit of today for one device.
   *
   * @param childId - child
   * @param deviceId - device
   * @param minutes - 0 ... 1440
   */
  async setTodayDailyLimit(childId, deviceId, minutes) {
    checkMinutes(minutes);
    const { info } = await this.timeLimit(childId);
    const slot = (0, import_schedule.dailyLimitSlotId)(info, (0, import_schedule.isoWeekday)(this.now()));
    await this.api.createOverrides(childId, [
      payloads.dailyLimitTodayOverride(deviceId, Math.round(minutes), slot)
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
  async setWeeklyBedtime(childId, day, start, end) {
    const { info } = await this.timeLimit(childId);
    const slot = info.bedtime.find((s) => s.day === day);
    const newStart = start ?? slot?.start ?? DEFAULT_BEDTIME[0];
    const newEnd = end ?? slot?.end ?? DEFAULT_BEDTIME[1];
    await this.api.updateTimeLimit(
      childId,
      payloads.weeklyWindowUpdate(childId, (0, import_schedule.bedtimeSlotId)(info, day), newStart, newEnd),
      false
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
  async setWeeklySchoolTime(childId, day, start, end) {
    const { info } = await this.timeLimit(childId);
    const slot = info.schoolTime.find((s) => s.day === day);
    if (!slot) {
      throw new ActionError("This day has no school time in Family Link, add it in the app first");
    }
    const newStart = start ?? slot.start;
    const newEnd = end ?? slot.end;
    if (newEnd[0] * 60 + newEnd[1] <= newStart[0] * 60 + newStart[1]) {
      throw new ActionError("School time must end after it starts");
    }
    await this.api.updateTimeLimit(
      childId,
      payloads.weeklyWindowUpdate(childId, slot.slotId, newStart, newEnd),
      false
    );
  }
  /**
   * Cancel every time bonus of a device granted today.
   *
   * @param childId - child
   * @param deviceId - device
   * @returns number of cancelled bonuses
   */
  async cancelBonus(childId, deviceId) {
    const startOfDay = new Date(this.now());
    startOfDay.setHours(0, 0, 0, 0);
    const overrides = [
      ...(0, import_schedule.findOverrides)(await this.api.getTimeLimit(childId)),
      ...(0, import_schedule.findOverrides)(await this.api.getAppliedTimeLimits(childId))
    ];
    const ids = [...new Set((0, import_schedule.bonusOverrideIds)(overrides, deviceId, startOfDay.getTime()))];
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
   * Own daily limit of an app: minutes, or a negative value to remove it.
   *
   * @param childId - child
   * @param packageName - app
   * @param minutes - minutes, < 0 = no own limit
   */
  async setAppLimit(childId, packageName, minutes) {
    if (minutes >= 0) {
      checkMinutes(minutes);
    }
    await this.api.updateAppRestrictions(
      childId,
      payloads.appLimitUpdate(childId, packageName, minutes >= 0 ? minutes : -1)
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
    await this.api.updateAppRestrictions(childId, payloads.appLimitUpdate(childId, packageName, allowed ? -2 : -1));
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
   * Chrome web filter.
   *
   * @param childId - child
   * @param level - approved_only or filtered
   */
  async setWebFilter(childId, level) {
    if (!(level in payloads.WEB_FILTER_VALUES)) {
      throw new ActionError("Use approved_only or filtered");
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
  async changeSite(childId, action, site, current) {
    const pattern = site.trim();
    if (!pattern || /\s/.test(pattern)) {
      throw new ActionError(`Invalid site "${site}"`);
    }
    const insert = [];
    const remove = [];
    if (action === "allow") {
      insert.push([pattern, "ALLOW"]);
      if (current.blocked.includes(pattern)) {
        remove.push([pattern, "BLOCK"]);
      }
    } else if (action === "block") {
      insert.push([pattern, "BLOCK"]);
      if (current.approved.includes(pattern)) {
        remove.push([pattern, "ALLOW"]);
      }
    } else {
      if (current.approved.includes(pattern)) {
        remove.push([pattern, "ALLOW"]);
      }
      if (current.blocked.includes(pattern)) {
        remove.push([pattern, "BLOCK"]);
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
function checkMinutes(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) {
    throw new ActionError(`Invalid minutes "${minutes}", use 0 to 1440`);
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ActionError,
  FamilyLinkActions
});
//# sourceMappingURL=actions.js.map
