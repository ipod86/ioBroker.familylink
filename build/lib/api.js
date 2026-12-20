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
var api_exports = {};
__export(api_exports, {
  ApiError: () => ApiError,
  FamilyLinkApi: () => FamilyLinkApi,
  SessionExpiredError: () => SessionExpiredError
});
module.exports = __toCommonJS(api_exports);
var import_node_crypto = require("node:crypto");
var payloads = __toESM(require("./payloads"));
const BASE_URL = "https://kidsmanagement-pa.clients6.google.com/kidsmanagement/v1";
const ORIGIN = "https://familylink.google.com";
const API_KEY = "AIzaSyAQb1gupaJhY3CXQy2xmTwJMcjmot3M2hw";
const REQUEST_TIMEOUT_MS = 2e4;
class SessionExpiredError extends Error {
  /**
   * Create the error.
   *
   * @param message - what went wrong
   */
  constructor(message) {
    super(message);
    this.name = "SessionExpiredError";
  }
}
class ApiError extends Error {
  /**
   * Create the error.
   *
   * @param message - what went wrong
   * @param status - HTTP status, 0 if Google was not reachable
   */
  constructor(message, status) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
  status;
}
class FamilyLinkApi {
  /**
   * Create the client.
   *
   * @param onRaw - called with every answer (raw data debug option)
   */
  constructor(onRaw) {
    this.onRaw = onRaw;
  }
  onRaw;
  cookies = [];
  /**
   * Use a new set of cookies.
   *
   * @param cookies - cookies of the Google session
   */
  setCookies(cookies) {
    this.cookies = cookies.filter((c) => c.domain.replace(/^\./, "").endsWith("google.com"));
  }
  /** true if the cookies contain what an authenticated request needs. */
  hasSession() {
    return this.sapisid() !== void 0;
  }
  /** The SAPISID cookie of .google.com (regional duplicates like .google.de must not be used). */
  sapisid() {
    const candidates = this.cookies.filter((c) => c.name === "SAPISID");
    const main = candidates.find((c) => c.domain.replace(/^\./, "") === "google.com");
    return (main ?? candidates[0])?.value;
  }
  headers() {
    const sapisid = this.sapisid();
    if (!sapisid) {
      throw new SessionExpiredError("No Google session (SAPISID cookie missing)");
    }
    const timestamp = Math.floor(Date.now() / 1e3);
    const hash = (0, import_node_crypto.createHash)("sha1").update(`${timestamp} ${sapisid} ${ORIGIN}`).digest("hex");
    const byName = /* @__PURE__ */ new Map();
    for (const cookie of this.cookies) {
      if (cookie.domain.replace(/^\./, "") === "google.com" || !byName.has(cookie.name)) {
        byName.set(cookie.name, cookie.value);
      }
    }
    return {
      Authorization: `SAPISIDHASH ${timestamp}_${hash}`,
      "X-Goog-Api-Key": API_KEY,
      Origin: ORIGIN,
      "Content-Type": "application/json+protobuf",
      Cookie: [...byName].map(([name, value]) => `${name}=${value}`).join("; "),
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
    };
  }
  async request(method, path, options = {}) {
    const url = new URL(`${BASE_URL}/${path}`);
    for (const [key, value] of options.params ?? []) {
      url.searchParams.append(key, value);
    }
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          ...this.headers(),
          ...options.plainJson ? { "Content-Type": "application/json" } : {},
          ...options.headers
        },
        body: options.body === void 0 ? void 0 : JSON.stringify(options.body),
        redirect: "manual",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
    } catch (e) {
      throw new ApiError(`Google not reachable: ${e.message}`, 0);
    }
    const text = await response.text();
    if (response.status === 401) {
      throw new SessionExpiredError(`Google rejected the session (HTTP ${response.status})`);
    }
    if (!response.ok) {
      throw new ApiError(
        `HTTP ${response.status} for ${method} ${path.split("/").pop()}: ${text.slice(0, 200)}`,
        response.status
      );
    }
    let data = null;
    if (text.trim()) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new ApiError(`Answer of ${path} is no JSON: ${text.slice(0, 100)}`, response.status);
      }
    }
    if (options.raw && this.onRaw) {
      this.onRaw(options.raw.endpoint, options.raw.childId, data);
    }
    return data;
  }
  people(childId, suffix) {
    return `people/${encodeURIComponent(childId)}/${suffix}`;
  }
  /** Members of the family (parents and supervised children). */
  getMembers() {
    return this.request("GET", "families/mine/members", {
      raw: { endpoint: "members", childId: "" },
      plainJson: true
    });
  }
  /**
   * Apps, devices and usage sessions of a child.
   *
   * @param childId - user id of the child
   */
  getAppsAndUsage(childId) {
    return this.request("GET", this.people(childId, "appsandusage"), {
      params: [
        ["capabilities", "CAPABILITY_APP_USAGE_SESSION"],
        ["capabilities", "CAPABILITY_SUPERVISION_CAPABILITIES"]
      ],
      raw: { endpoint: "appsAndUsage", childId },
      plainJson: true
    });
  }
  /**
   * Applied time limits of today per device (lock state, bonus, daily limit, used time, windows).
   *
   * @param childId - user id of the child
   */
  getAppliedTimeLimits(childId) {
    return this.request("GET", this.people(childId, "appliedTimeLimits"), {
      params: [["capabilities", "TIME_LIMIT_CLIENT_CAPABILITY_SCHOOLTIME"]],
      raw: { endpoint: "appliedTimeLimits", childId }
    });
  }
  /**
   * Weekly schedule (bedtime, school time, daily limit), switches and stored overrides.
   *
   * @param childId - user id of the child
   */
  getTimeLimit(childId) {
    return this.request("GET", this.people(childId, "timeLimit"), {
      params: [
        ["capabilities", "TIME_LIMIT_CLIENT_CAPABILITY_SCHOOLTIME"],
        ["timeLimitKey.type", "SUPERVISED_DEVICES"]
      ],
      raw: { endpoint: "timeLimit", childId }
    });
  }
  /**
   * Devices of a child (battery, Android version, time zone, restrictions).
   *
   * @param childId - user id of the child
   */
  getDevices(childId) {
    return this.request("GET", this.people(childId, "devices"), { raw: { endpoint: "devices", childId } });
  }
  /**
   * Restriction of calls and texts.
   *
   * @param childId - user id of the child
   */
  getTrustedContacts(childId) {
    return this.request("GET", this.people(childId, "trustedcontacts"), {
      raw: { endpoint: "trustedContacts", childId }
    });
  }
  /**
   * Chrome web filter and the allowed and blocked sites (named JSON).
   *
   * @param childId - user id of the child
   */
  getWebsites(childId) {
    return this.request("GET", this.people(childId, "websites:listRestrictions"), {
      raw: { endpoint: "websites", childId },
      plainJson: true
    });
  }
  /**
   * Read setting resources (Google Play settings).
   *
   * @param childId - user id of the child
   * @param resources - [resource, subkey] pairs
   * @param endpoint - name for the raw data
   */
  getSettingResources(childId, resources, endpoint) {
    return this.request("POST", "people/settingResources", {
      body: payloads.settingResourcesRead(childId, resources),
      headers: { "Accept-Language": "en" },
      raw: { endpoint, childId }
    });
  }
  /**
   * TEMPORARY diagnostic call (local probe branch only, never released): any kidsmanagement request.
   *
   * @param method - HTTP method
   * @param path - path below kidsmanagement/v1
   * @param body - JSON body (positional arrays)
   * @param params - query parameters
   */
  debugRequest(method, path, body, params) {
    return this.request(method, path, { body, params, raw: { endpoint: "debug", childId: "" } });
  }
  /**
   * Approve or deny a request of a child (e.g. an app it wants to install).
   *
   * @param elementId - id of the notification element of the request
   * @param approvalId - id of the Play approval
   * @param childId - child that asked
   * @param approve - true to approve, false to deny
   */
  answerRequest(elementId, approvalId, childId, approve) {
    return this.request("PUT", `people/me/notificationElements/${encodeURIComponent(elementId)}`, {
      body: payloads.answerRequest(elementId, approvalId, childId, approve)
    });
  }
  /**
   * Notifications of the parent account (e.g. new app installed).
   *
   * @param timeZone - IANA time zone for the timestamps
   */
  getNotifications(timeZone) {
    return this.request("GET", "people/me/notificationElements", {
      params: [
        ["clientCapabilities", "CAPABILITY_TIMEZONE"],
        ["userTimeZone", timeZone]
      ],
      raw: { endpoint: "notifications", childId: "" }
    });
  }
  /**
   * Location of a child. Returns null if there is no position: 404 and every other lasting 4xx
   * (sharing off, access refused), like HA. 429 and 5xx are thrown (transient, keep the last position).
   *
   * @param childId - user id of the child
   * @param refresh - ask the device for a fresh fix (costs battery on the child's device)
   */
  async getLocation(childId, refresh) {
    try {
      return await this.request("GET", `families/mine/location/${encodeURIComponent(childId)}`, {
        params: [
          // Google only accepts the numeric enum: 1 = do not refresh, 2 = refresh
          ["locationRefreshMode", refresh ? "2" : "1"],
          ["supportedConsents", "SUPERVISED_LOCATION_SHARING"]
        ],
        raw: { endpoint: "location", childId }
      });
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
        return null;
      }
      throw e;
    }
  }
  /**
   * Post overrides (lock, bonus, today's limits and windows).
   *
   * @param childId - user id of the child
   * @param overrides - override rows
   */
  createOverrides(childId, overrides) {
    return this.request("POST", this.people(childId, "timeLimitOverrides:batchCreate"), {
      body: payloads.batchCreate(childId, overrides),
      raw: { endpoint: "overrideResult", childId }
    });
  }
  /**
   * Delete an override (cancel a bonus, remove today's limit or window).
   *
   * @param childId - user id of the child
   * @param overrideId - override id
   */
  async deleteOverride(childId, overrideId) {
    await this.request("DELETE", this.people(childId, `timeLimitOverride/${encodeURIComponent(overrideId)}`));
  }
  /**
   * Change the weekly schedule or a switch (timeLimit:update).
   *
   * @param childId - user id of the child
   * @param body - request body from payloads
   * @param methodParam - send ?$httpMethod=PUT as the web app does for the switches
   */
  async updateTimeLimit(childId, body, methodParam = true) {
    await this.request("PUT", this.people(childId, "timeLimit:update"), {
      params: methodParam ? [["$httpMethod", "PUT"]] : [],
      body
    });
  }
  /**
   * Change the restrictions of an app (block, limit, always allowed).
   *
   * @param childId - user id of the child
   * @param body - request body from payloads
   */
  async updateAppRestrictions(childId, body) {
    await this.request("POST", this.people(childId, "apps:updateRestrictions"), { body });
  }
  /**
   * Let a device ring.
   *
   * @param childId - user id of the child
   * @param deviceId - device id
   */
  async ringDevice(childId, deviceId) {
    await this.request(
      "POST",
      this.people(childId, `devices/${encodeURIComponent(deviceId)}:executeRemoteAction`),
      {
        body: payloads.ringDevice(childId, deviceId)
      }
    );
  }
  /**
   * Set who may call and text the child.
   *
   * @param childId - user id of the child
   * @param level - 1 anyone, 3 only contacts I add, 4 contacts I add and limited groups
   */
  async setContactRestriction(childId, level) {
    await this.request("POST", this.people(childId, "trustedcontacts:update"), {
      body: payloads.contactRestrictionUpdate(childId, level)
    });
  }
  /**
   * Run a setting action (web filter, Google Play settings).
   *
   * @param body - request body from payloads
   * @param english - ask for English labels (HA does so for the Google Play settings, not for the web filter)
   */
  performSettingAction(body, english = true) {
    return this.request("POST", "people/settingResources:performAction", {
      body,
      headers: english ? { "Accept-Language": "en" } : {}
    });
  }
  /**
   * Add or remove allowed and blocked sites (named JSON).
   *
   * @param childId - user id of the child
   * @param body - request body from payloads.websiteUpdate
   */
  updateWebsites(childId, body) {
    return this.request("POST", this.people(childId, "websites:updateRestrictions"), { body, plainJson: true });
  }
  /**
   * Lock or unlock a device.
   *
   * @param childId - user id of the child
   * @param deviceId - device id
   * @param lock - true to lock, false to unlock
   */
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ApiError,
  FamilyLinkApi,
  SessionExpiredError
});
//# sourceMappingURL=api.js.map
