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
  findOverrides: () => findOverrides,
  formatHm: () => formatHm,
  isHm: () => isHm,
  isoWeekday: () => isoWeekday,
  nextRestriction: () => nextRestriction,
  parseHm: () => parseHm,
  parseTimeLimit: () => parseTimeLimit,
  parseTodayWindows: () => parseTodayWindows,
  schoolTimeOverrideIds: () => schoolTimeOverrideIds,
  slotRuleType: () => slotRuleType
});
module.exports = __toCommonJS(schedule_exports);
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
  findOverrides,
  formatHm,
  isHm,
  isoWeekday,
  nextRestriction,
  parseHm,
  parseTimeLimit,
  parseTodayWindows,
  schoolTimeOverrideIds,
  slotRuleType
});
//# sourceMappingURL=schedule.js.map
