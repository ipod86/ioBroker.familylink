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
var schedule_exports = {};
__export(schedule_exports, {
  BEDTIME_POLICY_ID: () => BEDTIME_POLICY_ID,
  DAY_CODES: () => DAY_CODES,
  DAY_NAMES: () => DAY_NAMES,
  SCHOOLTIME_POLICY_ID: () => SCHOOLTIME_POLICY_ID,
  bedtimeSlotId: () => bedtimeSlotId,
  bonusOverrideIds: () => bonusOverrideIds,
  classifyWindow: () => classifyWindow,
  dailyLimitOverrideIds: () => dailyLimitOverrideIds,
  dailyLimitSlotId: () => dailyLimitSlotId,
  dailyLimitWeek: () => dailyLimitWeek,
  describeTimeAt: () => describeTimeAt,
  deviceNextRestriction: () => deviceNextRestriction,
  findOverrides: () => findOverrides,
  formatHm: () => formatHm,
  gateWindows: () => gateWindows,
  isHm: () => isHm,
  isoWeekday: () => isoWeekday,
  nextRestriction: () => nextRestriction,
  parseHm: () => parseHm,
  parseTimeLimit: () => parseTimeLimit,
  parseTodayWindows: () => parseTodayWindows,
  ruleOverridesToday: () => ruleOverridesToday,
  schoolDay: () => schoolDay,
  schoolTimeOverrideIds: () => schoolTimeOverrideIds,
  slotRuleType: () => slotRuleType,
  todayPolicyStates: () => todayPolicyStates
});
module.exports = __toCommonJS(schedule_exports);
const DAY_MS = 24 * 60 * 60 * 1e3;
const BEDTIME_POLICY_ID = "487088e7-38b4-4f18-a5fb-4aab64ba9d2f";
const SCHOOLTIME_POLICY_ID = "579e5e01-8dfd-42f3-be6b-d77984842202";
const DAY_CODES = {
  1: "CAEQAQ",
  2: "CAEQAg",
  3: "CAEQAw",
  4: "CAEQBA",
  5: "CAEQBQ",
  6: "CAEQBg",
  7: "CAEQBw"
};
const DAY_NAMES = ["", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
function isInt(value) {
  return typeof value === "number" && Number.isInteger(value);
}
function isHm(value) {
  return Array.isArray(value) && value.length === 2 && isInt(value[0]) && isInt(value[1]) && value[0] >= 0 && value[0] <= 23 && value[1] >= 0 && value[1] <= 59;
}
function formatHm(hm) {
  return `${String(hm[0]).padStart(2, "0")}:${String(hm[1]).padStart(2, "0")}`;
}
function parseHm(text) {
  if (typeof text !== "string") {
    return void 0;
  }
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(text);
  if (!match) {
    return void 0;
  }
  const hm = [Number(match[1]), Number(match[2])];
  return isHm(hm) ? hm : void 0;
}
function isoWeekday(date) {
  return (date.getDay() + 6) % 7 + 1;
}
function* walkLists(value, depth = 0) {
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
function slotRuleType(slotId) {
  if (!slotId.startsWith("CA")) {
    return void 0;
  }
  const raw = Buffer.from(slotId.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (raw.length < 2 || raw[0] !== 8) {
    return void 0;
  }
  return raw[1];
}
function isWindowRow(row) {
  return Array.isArray(row) && row.length >= 5 && typeof row[0] === "string" && row[0] !== "" && isInt(row[1]) && row[1] >= 1 && row[1] <= 7 && isInt(row[2]) && isHm(row[3]) && isHm(row[4]);
}
function classifyWindow(row, bedtimeRuleId, schoolRuleId) {
  const policy = typeof row[7] === "string" ? row[7] : void 0;
  if (policy) {
    if (policy === bedtimeRuleId || policy === BEDTIME_POLICY_ID) {
      return "bedtime";
    }
    if (policy === schoolRuleId || policy === SCHOOLTIME_POLICY_ID) {
      return "schooltime";
    }
  }
  const key = typeof row[0] === "string" ? row[0] : "";
  const type = slotRuleType(key);
  if (type === 1) {
    return "bedtime";
  }
  if (type === 3) {
    return "schooltime";
  }
  if (key.startsWith("CAEQ")) {
    return "bedtime";
  }
  if (key.startsWith("CAMQ")) {
    return "schooltime";
  }
  return void 0;
}
function parseTimeLimit(response) {
  const info = { bedtime: [], schoolTime: [], dailyLimit: [] };
  const data = Array.isArray(response) && response.length > 1 ? response[1] : void 0;
  if (!Array.isArray(data)) {
    return info;
  }
  info.bedtimeEnabled = false;
  info.schoolTimeEnabled = false;
  for (let index = data.length - 1; index >= 0; index--) {
    const element = data[index];
    if (!Array.isArray(element)) {
      continue;
    }
    const revisions = element.filter(
      (item) => Array.isArray(item) && item.length === 4 && typeof item[0] === "string" && item[0].length > 30 && (item[1] === 1 || item[1] === 2) && (item[2] === 1 || item[2] === 2) && Array.isArray(item[3])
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
  for (const list of walkLists(data[0])) {
    if (!isWindowRow(list)) {
      continue;
    }
    const kind = classifyWindow(list, info.bedtimeRuleId, info.schoolRuleId);
    const slot = {
      slotId: list[0],
      day: list[1],
      enabled: list[2] === 2,
      start: [list[3][0], list[3][1]],
      end: [list[4][0], list[4][1]]
    };
    if (kind === "bedtime") {
      info.bedtime.push(slot);
    } else if (kind === "schooltime") {
      info.schoolTime.push(slot);
    }
  }
  const byStart = (a, b) => a.day - b.day || a.start[0] - b.start[0] || a.start[1] - b.start[1];
  info.bedtime.sort(byStart);
  info.schoolTime.sort(byStart);
  const limitBlock = data[1];
  const flag = Array.isArray(limitBlock) && Array.isArray(limitBlock[0]) ? limitBlock[0][0] : void 0;
  if (flag === 1 || flag === 2) {
    info.dailyLimitEnabled = flag === 2;
  }
  const byDay = /* @__PURE__ */ new Map();
  for (const list of walkLists(limitBlock)) {
    if (list.length >= 4 && typeof list[0] === "string" && list[0] !== "" && isInt(list[1]) && list[1] >= 1 && list[1] <= 7 && (list[2] === 1 || list[2] === 2) && isInt(list[3]) && list[3] >= 0) {
      byDay.set(list[1], {
        slotId: list[0],
        day: list[1],
        enabled: list[2] === 2 && list[3] > 0,
        minutes: list[3]
      });
    }
  }
  info.dailyLimit = [...byDay.values()].sort((a, b) => a.day - b.day);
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
function dailyLimitSlotId(info, day) {
  return info.dailyLimit.find((d) => d.day === day)?.slotId ?? DAY_CODES[day];
}
function bedtimeSlotId(info, day) {
  return info.bedtime.find((d) => d.day === day)?.slotId ?? DAY_CODES[day];
}
function findOverrides(response) {
  const result = [];
  const seen = /* @__PURE__ */ new Set();
  for (const list of walkLists(response)) {
    if (list.length >= 4 && typeof list[0] === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(list[0]) && // the creation time tells an override from a revision row [uuid, type, state, [sec, nanos]]
    typeof list[1] === "string" && /^\d+$/.test(list[1]) && isInt(list[2]) && [1, 3, 4, 6, 7, 8, 9, 10].includes(list[2]) && !seen.has(list[0])) {
      seen.add(list[0]);
      result.push({
        id: list[0],
        created: Number(list[1]) || 0,
        type: list[2],
        deviceId: typeof list[3] === "string" ? list[3] : "",
        row: list
      });
    }
  }
  return result;
}
function bonusOverrideIds(overrides, deviceId, sinceMs) {
  return overrides.filter((o) => (o.type === 6 || o.type === 10) && o.deviceId === deviceId && o.created >= sinceMs).sort((a, b) => b.created - a.created).map((o) => o.id);
}
function dailyLimitOverrideIds(overrides) {
  return overrides.filter((o) => o.type === 8 && o.deviceId).map((o) => o.id);
}
function schoolTimeOverrideIds(overrides, ruleId, weekday) {
  return overrides.filter((o) => {
    if (o.type !== 9) {
      return false;
    }
    const payload = o.row[12];
    const ref = Array.isArray(payload) ? payload[4] : void 0;
    return Array.isArray(ref) && ref[0] === weekday && ref[1] === ruleId && Array.isArray(payload) && (payload[0] === 1 || payload[0] === 2);
  }).map((o) => o.id);
}
function collectTyped(row) {
  const found = /* @__PURE__ */ new Map();
  for (const list of walkLists(row)) {
    if (list.length === 3 && Array.isArray(list[0]) && list[0].length >= 5 && typeof list[0][0] === "string" && (list[2] === 1 || list[2] === 2)) {
      found.set(list[0][0], list[2] === 1 ? "bedtime" : "schooltime");
    }
  }
  return found;
}
function at(date, hm, dayOffset = 0) {
  const result = new Date(date);
  result.setDate(result.getDate() + dayOffset);
  result.setHours(hm[0], hm[1], 0, 0);
  return result;
}
function parseTodayWindows(row, now, info) {
  const result = {
    bedtime: { enabledToday: false, active: false },
    schooltime: { enabledToday: false, active: false }
  };
  const typed = collectTyped(row);
  const today = isoWeekday(now);
  const yesterday = (today + 5) % 7 + 1;
  for (const item of row) {
    if (!isWindowRow(item) || item.length !== 8) {
      continue;
    }
    const kind = typed.get(item[0]) ?? classifyWindow(item, info?.bedtimeRuleId, info?.schoolRuleId) ?? fallbackKind(item);
    const target = result[kind];
    const [, day, flag, start, end] = item;
    if (flag !== 2 || day !== today && day !== yesterday) {
      continue;
    }
    const crosses = end[0] < start[0] || end[0] === start[0] && end[1] < start[1];
    let startDate = at(now, start);
    let endDate = at(now, end);
    let active;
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
function fallbackKind(row) {
  const [, , , start, end] = row;
  const crosses = end[0] < start[0] || end[0] === start[0] && end[1] < start[1];
  return crosses || start[0] >= 18 ? "bedtime" : "schooltime";
}
function nextRestriction(now, today, info) {
  const candidates = [];
  for (const kind of ["bedtime", "schooltime"]) {
    const window = today[kind];
    if (window.start !== void 0 && window.end !== void 0 && window.start > now.getTime()) {
      candidates.push({ kind, start: window.start, end: window.end });
    }
  }
  if (candidates.length) {
    return candidates.sort((a, b) => a.start - b.start)[0];
  }
  const sources = [
    ["bedtime", info.bedtime, info.bedtimeEnabled],
    ["schooltime", info.schoolTime, info.schoolTimeEnabled]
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
  return void 0;
}
function startOfDay(now) {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  return midnight.getTime();
}
function ruleOverridesToday(response, ruleId, weekday, sinceMs) {
  const result = [];
  const data = Array.isArray(response) && response.length > 1 ? response[1] : void 0;
  if (!Array.isArray(data)) {
    return result;
  }
  for (const element of data) {
    if (!Array.isArray(element)) {
      continue;
    }
    for (const item of element) {
      if (!Array.isArray(item) || item.length < 13 || typeof item[0] !== "string" || item[2] !== 9) {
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
function todayPolicyStates(response, info, now) {
  const result = {
    bedtimeEnabledToday: info.bedtimeEnabled,
    schoolTimeEnabledToday: info.schoolTimeEnabled
  };
  const weekday = isoWeekday(now);
  const since = startOfDay(now);
  const data = Array.isArray(response) && response.length > 1 ? response[1] : void 0;
  if (Array.isArray(data)) {
    const todayCodes = /* @__PURE__ */ new Set([DAY_CODES[weekday], bedtimeSlotId(info, weekday)]);
    let latestTs = -1;
    let latestAction;
    for (const element of data) {
      if (!Array.isArray(element)) {
        continue;
      }
      for (const item of element) {
        if (!Array.isArray(item) || item.length <= 2 || item[2] !== 9) {
          continue;
        }
        const payload = item.find(
          (p) => Array.isArray(p) && p.length === 4 && typeof p[3] === "string" && todayCodes.has(p[3])
        );
        if (!payload || payload[0] !== 1 && payload[0] !== 2) {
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
    if (latestAction !== void 0) {
      result.bedtimeEnabledToday = latestAction === 2;
    }
  }
  if (info.schoolRuleId) {
    const overrides = ruleOverridesToday(response, info.schoolRuleId, weekday, since);
    if (overrides.length) {
      const latest = overrides.reduce((a, b) => b.created > a.created ? b : a);
      result.schoolTimeEnabledToday = latest.action === 2;
      result.schoolTimeTodayOverride = latest.action === 2;
    }
  }
  return result;
}
function gateWindows(windows, bedtimeToday, schoolTimeToday) {
  for (const [kind, enabled] of [
    ["bedtime", bedtimeToday],
    ["schooltime", schoolTimeToday]
  ]) {
    if (enabled === false) {
      windows[kind] = { enabledToday: false, active: false };
    }
  }
}
function dailyLimitWeek(response, info, today) {
  const codeDays = new Map(Object.entries(DAY_CODES).map(([day, code]) => [code, Number(day)]));
  for (const row of info.dailyLimit) {
    codeDays.set(row.slotId, row.day);
  }
  const overrides = /* @__PURE__ */ new Map();
  const data = Array.isArray(response) && response.length > 1 ? response[1] : void 0;
  for (const item of walkLists(data ?? [])) {
    if (item.length < 5 || item[2] !== 8 || typeof item[3] !== "string" || !item[3]) {
      continue;
    }
    const payload = item.slice(4).reverse().find(
      (p) => Array.isArray(p) && p.length >= 3 && isInt(p[1]) && typeof p[2] === "string" && codeDays.has(p[2])
    );
    if (!payload) {
      continue;
    }
    const day = codeDays.get(payload[2]);
    const created = Number(item[1]);
    const createdMs = Number.isFinite(created) ? created : 0;
    const perDevice = overrides.get(day) ?? /* @__PURE__ */ new Map();
    overrides.set(day, perDevice);
    const previous = perDevice.get(item[3]);
    if (!previous || createdMs >= previous[1]) {
      perDevice.set(item[3], [payload[1], createdMs]);
    }
  }
  let latest;
  for (const [day, perDevice] of overrides) {
    for (const [minutes, created] of perDevice.values()) {
      if (!latest || created >= latest[2]) {
        latest = [day, minutes, created];
      }
    }
  }
  const week = [];
  for (let day = 1; day <= 7; day++) {
    const row = info.dailyLimit.find((d) => d.day === day);
    let override;
    for (const value of overrides.get(day)?.values() ?? []) {
      if (!override || value[1] >= override[1]) {
        override = value;
      }
    }
    const applied = day === today && latest !== void 0 && latest[0] === day && override !== void 0;
    week.push({
      day,
      weeklyMinutes: row?.minutes,
      overrideMinutes: override?.[0],
      appliedOverride: applied,
      effectiveMinutes: applied ? override[0] : row?.minutes,
      enabled: row?.enabled
    });
  }
  return week;
}
function schoolDay(info, day) {
  const all = info.schoolTime.filter((s) => s.day === day);
  if (!all.length) {
    return void 0;
  }
  const slots = all.filter((s) => s.enabled).sort((a, b) => a.start[0] - b.start[0] || a.start[1] - b.start[1]);
  if (!slots.length) {
    return { enabled: false, windows: [] };
  }
  const last = slots.reduce((a, b) => b.end[0] * 60 + b.end[1] > a.end[0] * 60 + a.end[1] ? b : a);
  return {
    enabled: true,
    start: slots[0].start,
    end: last.end,
    windows: slots.map((s) => `${formatHm(s.start)}-${formatHm(s.end)}`),
    firstSlot: slots[0],
    lastSlot: last
  };
}
function describeTimeAt(target, now) {
  const date = new Date(target);
  const dayOf = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS;
  const days = dayOf(date) - dayOf(now);
  const clock = formatHm([date.getHours(), date.getMinutes()]);
  if (days <= 0 || days === 1 && clock === "00:00") {
    return `at ${clock}`;
  }
  if (days === 1) {
    return `tomorrow ${clock}`;
  }
  return `${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][isoWeekday(date) - 1]} ${clock}`;
}
function deviceNextRestriction(now, today, info, limit) {
  const kinds = [
    ["Bedtime", "bedtime", today.bedtime],
    ["School time", "school_time", today.schooltime]
  ];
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
    return { text: "Daily limit soon reached", kind: "daily_limit", time: now.getTime() + remaining * 6e4 };
  }
  if (info) {
    const upcoming = nextRestriction(
      now,
      { bedtime: { enabledToday: false, active: false }, schooltime: { enabledToday: false, active: false } },
      info
    );
    if (upcoming) {
      const label = upcoming.kind === "bedtime" ? "Bedtime" : "School time";
      return {
        text: `${label} ${describeTimeAt(upcoming.start, now)}`,
        kind: upcoming.kind === "bedtime" ? "bedtime" : "school_time",
        time: upcoming.start
      };
    }
  }
  return { text: "No restrictions", kind: "", time: null };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  BEDTIME_POLICY_ID,
  DAY_CODES,
  DAY_NAMES,
  SCHOOLTIME_POLICY_ID,
  bedtimeSlotId,
  bonusOverrideIds,
  classifyWindow,
  dailyLimitOverrideIds,
  dailyLimitSlotId,
  dailyLimitWeek,
  describeTimeAt,
  deviceNextRestriction,
  findOverrides,
  formatHm,
  gateWindows,
  isHm,
  isoWeekday,
  nextRestriction,
  parseHm,
  parseTimeLimit,
  parseTodayWindows,
  ruleOverridesToday,
  schoolDay,
  schoolTimeOverrideIds,
  slotRuleType,
  todayPolicyStates
});
//# sourceMappingURL=schedule.js.map
