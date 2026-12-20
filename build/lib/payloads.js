"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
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
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var payloads_exports = {};
__export(payloads_exports, {
  CHROMEOS_DEVICE_ID_MIN_LEN: () => CHROMEOS_DEVICE_ID_MIN_LEN,
  REQUEST_STATE: () => REQUEST_STATE,
  WEB_FILTER_READ_NAMES: () => WEB_FILTER_READ_NAMES,
  WEB_FILTER_VALUES: () => WEB_FILTER_VALUES,
  answerRequest: () => answerRequest,
  appBlockUpdate: () => appBlockUpdate,
  appLimitUpdate: () => appLimitUpdate,
  batchCreate: () => batchCreate,
  bedtimeTodayOverride: () => bedtimeTodayOverride,
  bonusOverride: () => bonusOverride,
  bonusShape: () => bonusShape,
  contactRestrictionUpdate: () => contactRestrictionUpdate,
  dailyLimitSwitchUpdate: () => dailyLimitSwitchUpdate,
  dailyLimitTodayOverride: () => dailyLimitTodayOverride,
  downtimeUnlimitedAppsUpdate: () => downtimeUnlimitedAppsUpdate,
  lockOverride: () => lockOverride,
  playSettingAction: () => playSettingAction,
  ringDevice: () => ringDevice,
  schoolTimeTodayOverride: () => schoolTimeTodayOverride,
  settingResourcesRead: () => settingResourcesRead,
  webFilterAction: () => webFilterAction,
  websiteUpdate: () => websiteUpdate,
  weeklyDailyLimitUpdate: () => weeklyDailyLimitUpdate,
  weeklyPolicyUpdate: () => weeklyPolicyUpdate,
  weeklySchoolSlotsUpdate: () => weeklySchoolSlotsUpdate,
  weeklyWindowStateUpdate: () => weeklyWindowStateUpdate,
  weeklyWindowUpdate: () => weeklyWindowUpdate
});
module.exports = __toCommonJS(payloads_exports);
function nulls(count) {
  return new Array(count).fill(null);
}
function batchCreate(childId, overrides) {
  return [null, childId, overrides, [1]];
}
function lockOverride(deviceId, lock, keepAllowedApps = true) {
  return [null, null, lock ? keepAllowedApps ? 7 : 1 : 4, deviceId];
}
const CHROMEOS_DEVICE_ID_MIN_LEN = 60;
function bonusShape(deviceId) {
  return deviceId.length >= CHROMEOS_DEVICE_ID_MIN_LEN ? "chromeos" : "android";
}
function bonusOverride(deviceId, minutes, shape = bonusShape(deviceId)) {
  const seconds = Math.round(minutes * 60);
  if (shape === "chromeos") {
    return [null, null, 6, deviceId, ...nulls(6), [String(seconds * 1e3)]];
  }
  return [null, null, 10, deviceId, ...nulls(9), [[String(seconds), 0]]];
}
function dailyLimitTodayOverride(deviceId, minutes, slotId) {
  return [null, null, 8, deviceId, ...nulls(7), [2, minutes, slotId]];
}
function bedtimeTodayOverride(enable, start, end, slotId) {
  return [null, null, 9, ...nulls(9), [enable ? 2 : 1, start, end, slotId]];
}
function schoolTimeTodayOverride(enable, start, end, weekday, ruleId) {
  return [null, null, 9, ...nulls(9), [enable ? 2 : 1, start, end, null, [weekday, ruleId]]];
}
function timeLimitUpdate(childId, timeLimit) {
  return [null, childId, timeLimit, null, [1]];
}
function weeklyPolicyUpdate(childId, ruleId, enable) {
  return timeLimitUpdate(childId, [[null, null, null, null], null, null, null, [null, [[ruleId, enable ? 2 : 1]]]]);
}
function dailyLimitSwitchUpdate(childId, enable) {
  return timeLimitUpdate(childId, [null, [[enable ? 2 : 1, null, null, null]]]);
}
function weeklyDailyLimitUpdate(childId, slotId, minutes, limitOn) {
  return timeLimitUpdate(childId, [null, [[limitOn ? 2 : 1, null, null, [[slotId, minutes]]]]]);
}
function weeklyWindowUpdate(childId, slotId, start, end) {
  return timeLimitUpdate(childId, [[null, null, null, [[slotId, start, end]]], null, null, null, []]);
}
function weeklySchoolSlotsUpdate(childId, updated, created = [], deleted = []) {
  const updateRows = updated.map(([slotId, start, end]) => [slotId, start, end]);
  const block = created.length || deleted.length ? [
    null,
    created.length ? created.map(([day, start, end, ruleId]) => [null, day, 2, start, end, null, null, ruleId]) : null,
    null,
    updateRows.length ? updateRows : null,
    null,
    deleted.length ? deleted : null
  ] : [null, null, null, updateRows];
  return timeLimitUpdate(childId, [block, null, null, null, []]);
}
function weeklyWindowStateUpdate(childId, slotId, enable) {
  return timeLimitUpdate(childId, [[null, null, [[slotId, enable ? 2 : 1]], null, null, null], null, null, null, []]);
}
function downtimeUnlimitedAppsUpdate(childId, allow) {
  return timeLimitUpdate(childId, [null, null, null, null, [null, null, [[allow ? 1 : 0, 1]]]]);
}
function appBlockUpdate(childId, packageName, blocked) {
  return [childId, [[[packageName], blocked ? [1] : []]]];
}
function appLimitUpdate(childId, packageName, minutes) {
  if (minutes === -2) {
    return [childId, [[[packageName], null, null, [1]]]];
  }
  if (minutes >= 0) {
    return [childId, [[[packageName], null, [Math.round(minutes), 1]]]];
  }
  return [childId, [[[packageName]]]];
}
function ringDevice(childId, deviceId) {
  return [null, childId, deviceId, [2, null, deviceId, 0]];
}
function contactRestrictionUpdate(childId, level) {
  return [null, childId, null, null, level];
}
const WEB_FILTER_VALUES = { approved_only: "2", filtered: "3" };
const WEB_FILTER_READ_NAMES = { safeSites: "filtered", blockByDefault: "approved_only" };
const SETTINGS_TAIL = [[1, 3, 4, 5, 6], 1];
function webFilterAction(childId, level) {
  return [null, [[1, ["124", null, [childId]], WEB_FILTER_VALUES[level]]], SETTINGS_TAIL];
}
function settingResourcesRead(childId, resources) {
  return [null, resources.map(([resource, subkey]) => [resource, subkey, [childId]]), SETTINGS_TAIL];
}
function playSettingAction(childId, resource, category, value) {
  return [null, [[1, [resource, category, [childId]], value]], SETTINGS_TAIL];
}
function websiteUpdate(insert, remove) {
  return {
    insertedWebsiteExceptions: insert.map(([pattern, exceptionType]) => ({ pattern, exceptionType })),
    removedWebsiteExceptions: remove.map(([pattern, exceptionType]) => ({ pattern, exceptionType }))
  };
}
const REQUEST_STATE = { approve: 3, deny: 4 };
function answerRequest(elementId, approvalId, childId, approve) {
  return ["me", elementId, [null, [[approvalId, childId], approve ? REQUEST_STATE.approve : REQUEST_STATE.deny]]];
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  CHROMEOS_DEVICE_ID_MIN_LEN,
  REQUEST_STATE,
  WEB_FILTER_READ_NAMES,
  WEB_FILTER_VALUES,
  answerRequest,
  appBlockUpdate,
  appLimitUpdate,
  batchCreate,
  bedtimeTodayOverride,
  bonusOverride,
  bonusShape,
  contactRestrictionUpdate,
  dailyLimitSwitchUpdate,
  dailyLimitTodayOverride,
  downtimeUnlimitedAppsUpdate,
  lockOverride,
  playSettingAction,
  ringDevice,
  schoolTimeTodayOverride,
  settingResourcesRead,
  webFilterAction,
  websiteUpdate,
  weeklyDailyLimitUpdate,
  weeklyPolicyUpdate,
  weeklySchoolSlotsUpdate,
  weeklyWindowStateUpdate,
  weeklyWindowUpdate
});
//# sourceMappingURL=payloads.js.map
