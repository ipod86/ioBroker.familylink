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
var widget_exports = {};
__export(widget_exports, {
  WIDGET_DEFAULTS: () => WIDGET_DEFAULTS,
  nativeKey: () => nativeKey,
  widgetSettings: () => widgetSettings
});
module.exports = __toCommonJS(widget_exports);
const WIDGET_DEFAULTS = {
  showHeader: true,
  showRequests: true,
  showWeek: true,
  showScreenTime: true,
  showDevices: true,
  showTopApps: true,
  appIcons: true,
  topAppsCount: 5,
  showSchedule: true,
  showMap: false,
  mapHeight: 180,
  mapZoom: 15,
  showControl: false,
  showApps: false,
  appsHeight: 260,
  fontScale: 100,
  theme: "dark",
  bgColor: "#1e1e1e",
  textColor: "#ffffff",
  accentColor: "#4caf50",
  barColor: "#2196f3",
  compact: false,
  order: "screenTime,week,devices,topApps,schedule,map,apps",
  bonusSteps: "15,30,60",
  hideDevices: "",
  warnColor: "#fb8c00",
  errColor: "#e53935"
};
function nativeKey(key) {
  return `widget${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}
function widgetSettings(native) {
  const result = {};
  for (const key of Object.keys(WIDGET_DEFAULTS)) {
    const def = WIDGET_DEFAULTS[key];
    const value = native[nativeKey(key)];
    if (typeof def === "number") {
      const n = typeof value === "number" ? value : Number(value);
      result[key] = value !== "" && value !== null && Number.isFinite(n) ? n : def;
    } else if (typeof def === "boolean") {
      result[key] = typeof value === "boolean" ? value : def;
    } else {
      result[key] = typeof value === "string" && value ? value : def;
    }
  }
  return result;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  WIDGET_DEFAULTS,
  nativeKey,
  widgetSettings
});
//# sourceMappingURL=widget.js.map
