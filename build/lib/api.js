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
var api_exports = {};
__export(api_exports, {
  ApiError: () => ApiError,
  FamilyLinkApi: () => FamilyLinkApi,
  SessionExpiredError: () => SessionExpiredError
});
module.exports = __toCommonJS(api_exports);
var import_node_crypto = require("node:crypto");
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
      "X-Goog-AuthUser": "0",
      Origin: ORIGIN,
      "Content-Type": "application/json+protobuf",
      Cookie: [...byName].map(([name, value]) => `${name}=${value}`).join("; "),
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
    };
  }
  async request(method, path, params = [], body, raw, plainJson = false) {
    const url = new URL(`${BASE_URL}/${path}`);
    for (const [key, value] of params) {
      url.searchParams.append(key, value);
    }
    let response;
    try {
      response = await fetch(url, {
        method,
        // "application/json" makes Google answer with named fields, "+protobuf" with positional arrays
        headers: { ...this.headers(), ...plainJson ? { "Content-Type": "application/json" } : {} },
        body: body === void 0 ? void 0 : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
    } catch (e) {
      throw new ApiError(`Google not reachable: ${e.message}`, 0);
    }
    const text = await response.text();
    if (response.status === 401 || response.status === 403) {
      throw new SessionExpiredError(`Google rejected the session (HTTP ${response.status})`);
    }
    if (!response.ok) {
      throw new ApiError(
        `HTTP ${response.status} for ${path.split("/").pop()}: ${text.slice(0, 200)}`,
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
    if (raw && this.onRaw) {
      this.onRaw(raw.endpoint, raw.childId, data);
    }
    return data;
  }
  /** Members of the family (parents and supervised children). */
  getMembers() {
    return this.request("GET", "families/mine/members", [], void 0, { endpoint: "members", childId: "" }, true);
  }
  /**
   * Apps, devices and usage sessions of a child.
   *
   * @param childId - user id of the child
   */
  getAppsAndUsage(childId) {
    return this.request(
      "GET",
      `people/${encodeURIComponent(childId)}/appsandusage`,
      [
        ["capabilities", "CAPABILITY_APP_USAGE_SESSION"],
        ["capabilities", "CAPABILITY_SUPERVISION_CAPABILITIES"]
      ],
      void 0,
      { endpoint: "appsAndUsage", childId },
      true
    );
  }
  /**
   * Applied time limits of today per device (lock state, bonus, daily limit, used time).
   *
   * @param childId - user id of the child
   */
  getAppliedTimeLimits(childId) {
    return this.request(
      "GET",
      `people/${encodeURIComponent(childId)}/appliedTimeLimits`,
      [["capabilities", "TIME_LIMIT_CLIENT_CAPABILITY_SCHOOLTIME"]],
      void 0,
      { endpoint: "appliedTimeLimits", childId }
    );
  }
  /**
   * Weekly schedule (bedtime, school time, daily limit). Only read for the raw data debug option so far.
   *
   * @param childId - user id of the child
   */
  getTimeLimit(childId) {
    return this.request(
      "GET",
      `people/${encodeURIComponent(childId)}/timeLimit`,
      [
        ["capabilities", "TIME_LIMIT_CLIENT_CAPABILITY_SCHOOLTIME"],
        ["timeLimitKey.type", "SUPERVISED_DEVICES"]
      ],
      void 0,
      { endpoint: "timeLimit", childId }
    );
  }
  /**
   * Devices of a child (battery per device). Only read for the raw data debug option so far.
   *
   * @param childId - user id of the child
   */
  getDevices(childId) {
    return this.request("GET", `people/${encodeURIComponent(childId)}/devices`, [], void 0, {
      endpoint: "devices",
      childId
    });
  }
  /**
   * Location of a child. Returns null if the child does not share a location (HTTP 404).
   *
   * @param childId - user id of the child
   * @param refresh - ask the device for a fresh fix (costs battery on the child's device)
   */
  async getLocation(childId, refresh) {
    try {
      return await this.request(
        "GET",
        `families/mine/location/${encodeURIComponent(childId)}`,
        [
          // Google only accepts the numeric enum: 1 = do not refresh, 2 = refresh
          ["locationRefreshMode", refresh ? "2" : "1"],
          ["supportedConsents", "SUPERVISED_LOCATION_SHARING"]
        ],
        void 0,
        { endpoint: "location", childId }
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        return null;
      }
      throw e;
    }
  }
  /**
   * Lock or unlock a device.
   *
   * @param childId - user id of the child
   * @param deviceId - device id
   * @param lock - true to lock, false to unlock
   */
  async setDeviceLock(childId, deviceId, lock) {
    await this.overrides(childId, [null, null, lock ? 7 : 4, deviceId]);
  }
  /**
   * Grant a time bonus. Google replaces the rest of today's limit with it, it does not add up.
   *
   * @param childId - user id of the child
   * @param deviceId - device id
   * @param minutes - bonus in minutes
   */
  async addTimeBonus(childId, deviceId, minutes) {
    const seconds = Math.round(minutes * 60);
    if (deviceId.length > 60) {
      await this.overrides(childId, [
        null,
        null,
        6,
        deviceId,
        null,
        null,
        null,
        null,
        null,
        null,
        [String(seconds * 1e3)]
      ]);
    } else {
      await this.overrides(childId, [
        null,
        null,
        10,
        deviceId,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        [[String(seconds), 0]]
      ]);
    }
  }
  async overrides(childId, override) {
    await this.request(
      "POST",
      `people/${encodeURIComponent(childId)}/timeLimitOverrides:batchCreate`,
      [],
      [null, childId, [override], [1]],
      { endpoint: "overrideResult", childId }
    );
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ApiError,
  FamilyLinkApi,
  SessionExpiredError
});
//# sourceMappingURL=api.js.map
