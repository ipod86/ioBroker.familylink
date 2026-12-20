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
var parse_exports = {};
__export(parse_exports, {
  CAP: () => CAP,
  CAPS_BONUS: () => CAPS_BONUS,
  CAPS_TIME_LIMIT: () => CAPS_TIME_LIMIT,
  appsPerDevice: () => appsPerDevice,
  dailyLimitRemaining: () => dailyLimitRemaining,
  deviceSupports: () => deviceSupports,
  formatDuration: () => formatDuration,
  parseAppNames: () => parseAppNames,
  parseAppliedLimits: () => parseAppliedLimits,
  parseApps: () => parseApps,
  parseChildren: () => parseChildren,
  parseContactRestriction: () => parseContactRestriction,
  parseDeviceDetails: () => parseDeviceDetails,
  parseDevices: () => parseDevices,
  parseLocation: () => parseLocation,
  parseNotifications: () => parseNotifications,
  parsePlayCategories: () => parsePlayCategories,
  parsePlayCategory: () => parsePlayCategory,
  parseRequests: () => parseRequests,
  parseScreenTime: () => parseScreenTime,
  parseSettingChoice: () => parseSettingChoice,
  parseWebsites: () => parseWebsites,
  remainingMinutes: () => remainingMinutes,
  screenTimeHistory: () => screenTimeHistory
});
module.exports = __toCommonJS(parse_exports);
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function str(value) {
  return typeof value === "string" ? value : "";
}
function at(value, ...path) {
  let current = value;
  for (const index of path) {
    if (!Array.isArray(current) || current.length <= index) {
      return void 0;
    }
    current = current[index];
  }
  return current;
}
function numberFrom(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return void 0;
}
function parseChildren(data) {
  if (Array.isArray(data)) {
    const list = at(data, 0);
    const result = [];
    for (const member of Array.isArray(list) ? list : []) {
      const id = str(at(member, 0));
      if (id && at(member, 2) === 4) {
        result.push({ id, name: str(at(member, 3, 0)) || id, email: str(at(member, 3, 3)), role: "child" });
      }
    }
    return result;
  }
  const members = isObject(data) && Array.isArray(data.members) ? data.members : [];
  const children = [];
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
      birthday: year && month && day ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : "",
      role: str(member.role),
      ageBand: str(member.ageBandLabel),
      givenName: str(profile.givenName),
      familyName: str(profile.familyName)
    });
  }
  return children;
}
function parseDevices(data) {
  const list = isObject(data) && Array.isArray(data.deviceInfo) ? data.deviceInfo : [];
  const devices = [];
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
      capabilities: isObject(entry.capabilityInfo) && Array.isArray(entry.capabilityInfo.capabilities) ? entry.capabilityInfo.capabilities.filter((c) => typeof c === "string") : []
    });
  }
  return devices;
}
function parseAppNames(data) {
  const list = isObject(data) && Array.isArray(data.apps) ? data.apps : [];
  const names = {};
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
function parseScreenTime(data, day) {
  const sessions = isObject(data) && Array.isArray(data.appUsageSessions) ? data.appUsageSessions : [];
  const result = { perDevice: {}, perApp: {}, perDeviceApp: {}, total: 0 };
  for (const session of sessions) {
    if (!isObject(session) || !isObject(session.date)) {
      continue;
    }
    const date = session.date;
    if (date.year !== day.getFullYear() || date.month !== day.getMonth() + 1 || date.day !== day.getDate()) {
      continue;
    }
    const seconds = numberFrom(str(session.usage).replace(/s$/, ""));
    if (seconds === void 0 || seconds <= 0) {
      continue;
    }
    const device = str(session.deviceMudId);
    const appId = isObject(session.appId) ? session.appId : {};
    const pkg = str(appId.androidAppPackageName) || str(appId.chromeAppId) || "unknown";
    result.total += seconds;
    if (device) {
      result.perDevice[device] = (result.perDevice[device] ?? 0) + seconds;
      const apps = result.perDeviceApp[device] ??= {};
      apps[pkg] = (apps[pkg] ?? 0) + seconds;
    }
    result.perApp[pkg] = (result.perApp[pkg] ?? 0) + seconds;
  }
  return result;
}
function screenTimeHistory(data, today, days) {
  const result = [];
  for (let back = days - 1; back >= 0; back--) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
    const screen = parseScreenTime(data, day);
    const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    result.push({ date, total: screen.total, perDevice: screen.perDevice, perApp: screen.perApp });
  }
  return result;
}
function parseAppliedLimits(data, now) {
  const rows = at(data, 1);
  if (!Array.isArray(rows)) {
    return [];
  }
  const weekday = (now.getDay() + 6) % 7 + 1;
  const result = [];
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
    const limits = {
      deviceId,
      locked: action === 1 || action === 7,
      dailyLimitMinutes: 0,
      bonusMinutes: 0
    };
    let bonusSeconds;
    if (action === 10) {
      bonusSeconds = numberFrom(at(override, 13, 0, 0));
    } else if (action === 6) {
      const ms = numberFrom(at(override, 10, 0));
      bonusSeconds = ms === void 0 ? void 0 : ms / 1e3;
    }
    if (action === 10 || action === 6) {
      limits.bonusOverrideId = str(at(override, 0)) || void 0;
    }
    if (bonusSeconds !== void 0) {
      const created = numberFrom(at(override, 1));
      const left = created === void 0 ? bonusSeconds : bonusSeconds - (now.getTime() - created) / 1e3;
      limits.bonusMinutes = Math.max(0, Math.ceil(left / 60));
    }
    limits.usageDayStart = numberFrom(row[13]);
    limits.usageDayEnd = numberFrom(row[9]);
    const usedMs = numberFrom(row[20]);
    if (usedMs !== void 0) {
      limits.usedMinutes = Math.floor(usedMs / 6e4);
    }
    let priority = -1;
    row.forEach((item, index) => {
      if (!Array.isArray(item) || item.length !== 6 || typeof item[0] !== "string") {
        return;
      }
      const [, day, flag, minutes] = item;
      if (day !== weekday || typeof flag !== "number" || typeof minutes !== "number") {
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
function remainingMinutes(limits) {
  if (!limits.dailyLimitEnabled) {
    return null;
  }
  if (limits.bonusMinutes > 0) {
    return limits.bonusMinutes;
  }
  return Math.max(0, limits.dailyLimitMinutes - (limits.usedMinutes ?? 0));
}
function dailyLimitRemaining(limits) {
  if (!limits.dailyLimitEnabled) {
    return null;
  }
  return Math.max(0, limits.dailyLimitMinutes - (limits.usedMinutes ?? 0));
}
function parseLocation(data) {
  const location = at(data, 1, 2);
  const latitude = numberFrom(at(location, 0, 0));
  const longitude = numberFrom(at(location, 0, 1));
  if (latitude === void 0 || longitude === void 0) {
    return void 0;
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
    placeId: Array.isArray(at(location, 4)) ? str(at(location, 4, 0)) : "",
    placeName: Array.isArray(at(location, 4)) ? str(at(location, 4, 1)) : "",
    placeAddress: Array.isArray(at(location, 4)) ? str(at(location, 4, 2)) : ""
  };
}
const MIN_INSTALL_TIME = Date.UTC(2010, 0, 2);
function parseApps(data) {
  const list = isObject(data) && Array.isArray(data.apps) ? data.apps : [];
  const apps = [];
  for (const app of list) {
    if (!isObject(app)) {
      continue;
    }
    const packageName = str(app.packageName);
    if (!packageName) {
      continue;
    }
    const setting = isObject(app.supervisionSetting) ? app.supervisionSetting : {};
    const always = isObject(setting.alwaysAllowedAppInfo) ? setting.alwaysAllowedAppInfo : void 0;
    const limit = isObject(setting.usageLimit) ? setting.usageLimit : void 0;
    const limitMinutes = limit && limit.enabled !== false ? numberFrom(limit.dailyUsageLimitMins) : void 0;
    apps.push({
      packageName,
      title: str(app.title) || packageName,
      blocked: setting.hidden === true,
      alwaysAllowed: !!always && str(always.alwaysAllowedState) !== "alwaysAllowedStateDisabled",
      limitMinutes: limit ? limitMinutes ?? 0 : void 0,
      installTime: (numberFrom(app.installTimeMillis) ?? 0) >= MIN_INSTALL_TIME ? numberFrom(app.installTimeMillis) : 0,
      deviceIds: Array.isArray(app.deviceIds) ? app.deviceIds.filter((d) => typeof d === "string") : [],
      capabilities: Array.isArray(app.supervisionCapabilities) ? app.supervisionCapabilities.filter((c) => typeof c === "string") : [],
      appSource: str(app.appSource),
      iconUrl: str(app.iconUrl),
      hasUsageLimit: !!limit && Object.keys(limit).length > 0,
      hasAlwaysAllowedInfo: !!always && Object.keys(always).length > 0
    });
  }
  return apps;
}
function parseDeviceDetails(data) {
  const list = at(data, 1);
  const result = [];
  for (const device of Array.isArray(list) ? list : []) {
    const id = str(at(device, 0));
    if (!id) {
      continue;
    }
    const fingerprint = str(at(device, 9, 0, 2));
    const version = /:(\d+(?:\.\d+)*)\//.exec(fingerprint);
    const battery = numberFrom(at(device, 22, 0));
    const restrictions = [];
    const restrictionList = at(device, 11, 7);
    for (const entry of Array.isArray(restrictionList) ? restrictionList : []) {
      const name = str(at(entry, 0));
      if (name) {
        restrictions.push(name);
      }
    }
    result.push({
      id,
      battery: battery !== void 0 && battery >= 0 && battery <= 100 ? battery : void 0,
      androidVersion: version ? version[1] : "",
      build: str(at(device, 9, 0, 1)),
      timezone: str(at(device, 11, 0)),
      restrictions,
      playServices: str(at(device, 9, 2, 0)),
      batteryState: numberFrom(at(device, 22, 1)),
      lastSync: numberFrom(at(device, 11, 10, 0)),
      lastUsageUpload: numberFrom(at(device, 17, 0))
    });
  }
  return result;
}
function parseContactRestriction(data) {
  const level = at(data, 2);
  return typeof level === "number" && Number.isInteger(level) ? level : void 0;
}
function parseWebsites(data, readNames) {
  const result = { filterLevel: "", approved: [], blocked: [] };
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
    if (kind === "allow") {
      result.approved.push(str(item.pattern));
    } else if (kind === "block") {
      result.blocked.push(str(item.pattern));
    }
  }
  return result;
}
function settingRows(data, resource) {
  const rows = at(data, 0);
  return (Array.isArray(rows) ? rows : []).filter(
    (row) => Array.isArray(row) && at(row, 0, 0) === resource
  );
}
function parseSettingChoice(data, resource) {
  for (const row of settingRows(data, resource)) {
    const selected = at(row, 4, 0);
    const options = at(row, 4, 1);
    if (typeof selected !== "string") {
      continue;
    }
    const labels = {};
    for (const option of Array.isArray(options) ? options : []) {
      const value = str(at(option, 0));
      if (value) {
        labels[value] = str(at(option, 7, 5, 0, 0)) || value;
      }
    }
    return { value: selected, options: labels };
  }
  return void 0;
}
function parsePlayCategory(data) {
  const subkey = at(settingRows(data, "11")[0], 0, 1);
  return typeof subkey === "string" ? subkey : void 0;
}
function parsePlayCategories(data) {
  const result = [];
  for (const row of settingRows(data, "11")) {
    const subkey = at(row, 0, 1);
    if (typeof subkey === "string" && !result.includes(subkey)) {
      result.push(subkey);
    }
  }
  return result;
}
function formatDuration(minutes) {
  const total = Math.max(0, Math.round(minutes));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
function appsPerDevice(apps, perDeviceApp) {
  const result = /* @__PURE__ */ new Map();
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
        icon: app.iconUrl
      });
      result.set(deviceId, list);
    }
  }
  for (const list of result.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name) || a.app.localeCompare(b.app));
  }
  return result;
}
function parseNotifications(data) {
  const list = at(data, 1);
  const result = [];
  for (const item of Array.isArray(list) ? list : []) {
    const seconds = numberFrom(at(item, 1, 0));
    const title = str(at(item, 2, 0)).trim();
    if (seconds === void 0 || !title) {
      continue;
    }
    result.push({
      id: str(at(item, 0)),
      typeCode: numberFrom(at(item, 6)),
      time: seconds * 1e3 + Math.floor((numberFrom(at(item, 1, 1)) ?? 0) / 1e6),
      title,
      text: str(at(item, 3, 0)).trim(),
      childId: str(at(item, 4)),
      link: str(at(item, 7, 1, 0, 0))
    });
  }
  return result.sort((a, b) => b.time - a.time);
}
function plainText(html) {
  const label = /aria-label="([^"]*)"/.exec(html)?.[1] ?? "";
  const decode = (t) => t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return { label: decode(label).trim(), text: decode(html.replace(/<[^>]*>/g, "")).trim() };
}
function parseRequests(data) {
  const list = at(data, 0);
  const result = [];
  for (const item of Array.isArray(list) ? list : []) {
    const elementId = str(at(item, 0));
    const seconds = numberFrom(at(item, 1, 0));
    if (!elementId || seconds === void 0) {
      continue;
    }
    let approvalId = "";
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
      approvalId = /\/approval\/([^/?#]+)/.exec(link)?.[1] ?? "";
    }
    const title = plainText(str(at(item, 2, 0)));
    const detail = plainText(str(at(item, 3, 0)));
    const expires = numberFrom(at(item, 10, 0));
    result.push({
      elementId,
      approvalId: approvalId ? decodeURIComponent(approvalId) : "",
      childId: str(at(item, 4)),
      time: seconds * 1e3 + Math.floor((numberFrom(at(item, 1, 1)) ?? 0) / 1e6),
      expires: expires === void 0 ? void 0 : expires * 1e3,
      name: title.text,
      detail: detail.text,
      title: title.label || title.text,
      icon: str(at(item, 9, 0, 0)),
      link
    });
  }
  return result.sort((a, b) => b.time - a.time);
}
const CAP = {
  onDemandLock: "capabilityOnDemandLockDevice",
  ring: "capabilityRing",
  unlockFor: "capabilityUnlockFor",
  unlockUntilDeadline: "capabilityTimeLimitUnlockUntilLockDeadline",
  bedtime: "capabilityBedtime",
  schoolTime: "capabilitySchoolTimeMode",
  lockWithDeadline: "capabilityLockWithDeadline",
  appActivity: "capabilityAppActivity",
  batteryReporting: "capabilityBatteryReporting"
};
const CAPS_TIME_LIMIT = [CAP.bedtime, CAP.lockWithDeadline];
const CAPS_BONUS = [CAP.unlockFor, CAP.unlockUntilDeadline];
function deviceSupports(capabilities, ...needed) {
  if (!capabilities?.length) {
    return true;
  }
  return needed.some((c) => capabilities.includes(c));
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  CAP,
  CAPS_BONUS,
  CAPS_TIME_LIMIT,
  appsPerDevice,
  dailyLimitRemaining,
  deviceSupports,
  formatDuration,
  parseAppNames,
  parseAppliedLimits,
  parseApps,
  parseChildren,
  parseContactRestriction,
  parseDeviceDetails,
  parseDevices,
  parseLocation,
  parseNotifications,
  parsePlayCategories,
  parsePlayCategory,
  parseRequests,
  parseScreenTime,
  parseSettingChoice,
  parseWebsites,
  remainingMinutes,
  screenTimeHistory
});
//# sourceMappingURL=parse.js.map
