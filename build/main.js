"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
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
var utils = __toESM(require("@iobroker/adapter-core"));
var import_promises = require("node:fs/promises");
var import_node_path = require("node:path");
var import_actions = require("./lib/actions");
var import_api = require("./lib/api");
var import_ids = require("./lib/ids");
var import_widget = require("./lib/widget");
var import_help = require("./lib/help");
var import_health = require("./lib/health");
var import_parse = require("./lib/parse");
var import_payloads = require("./lib/payloads");
var import_schedule = require("./lib/schedule");
var import_session = require("./lib/session");
const LOGIN_RETRY_DELAYS_MS = [5, 15, 60, 180].map((min) => min * 6e4);
const BROWSER_REFRESH_MS = 24 * 60 * 60 * 1e3;
const SETTINGS_REFRESH_MS = 30 * 60 * 1e3;
const MAX_INTERVAL_MIN = 35791;
const DAY_MS = 24 * 60 * 60 * 1e3;
const CONTACT_LEVELS = {
  0: "Not set (anyone)",
  1: "Anyone",
  3: "Only contacts I add",
  4: "Contacts I add and limited groups"
};
const WEB_FILTER_STATES = {
  filtered: "Try to block explicit sites",
  approved_only: "Only allow approved sites"
};
const RO = { read: true, write: false };
const RW = { read: true, write: true };
const ANY_DEVICE = {
  en: "Any device",
  de: "Jedes Ger\xE4t",
  ru: "\u041B\u044E\u0431\u043E\u0435 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u043E",
  pt: "Qualquer dispositivo",
  nl: "Elk apparaat",
  fr: "N'importe quel appareil",
  it: "Qualsiasi dispositivo",
  es: "Cualquier dispositivo",
  pl: "Dowolne urz\u0105dzenie",
  uk: "\u0411\u0443\u0434\u044C-\u044F\u043A\u0438\u0439 \u043F\u0440\u0438\u0441\u0442\u0440\u0456\u0439",
  "zh-cn": "\u4EFB\u4F55\u8BBE\u5907"
};
class Familylink extends utils.Adapter {
  api;
  actions;
  session;
  pollTimer;
  polling = false;
  pollAgain = false;
  /** Writable states without a value of their own (buttons, inputs): confirmed as sent. */
  commandOnly = /* @__PURE__ */ new Set();
  /** Limit of the wait in onUnload (adapter timers are already stopped there). */
  unloadTimer;
  /** Objects kept because of custom settings (warned once). */
  keptForCustom = /* @__PURE__ */ new Set();
  unloading = false;
  failedLogins = 0;
  lastLoginAttempt = 0;
  lastBrowserRefresh = 0;
  loggedIn = false;
  /** A poll went through since the start (for the system health). */
  polledOnce = false;
  /** Last known state per child|device for the events: installed apps, limit reached, offline. */
  eventMemory = /* @__PURE__ */ new Map();
  legacyCleaned = false;
  notificationsReadAt = 0;
  /** Open requests of the children (approve an app, ...), by child id. */
  requests = /* @__PURE__ */ new Map();
  /** The same in the order of the numbered channels requests.<n> (oldest first), by child id. */
  requestSlots = /* @__PURE__ */ new Map();
  systemLanguage = "en";
  stored = { paused: {}, siteSync: {} };
  /** unsupported commands already logged */
  unsupportedLogged = /* @__PURE__ */ new Set();
  children = [];
  /** per child id: what the last poll found */
  cache = /* @__PURE__ */ new Map();
  /** devices per child id, for the settings page */
  childDevices = /* @__PURE__ */ new Map();
  /** object id parts of the children, and of devices and apps per child id, read from native */
  childIds = new import_ids.IdAllocator();
  deviceIds = /* @__PURE__ */ new Map();
  appIds = /* @__PURE__ */ new Map();
  /** state ids that exist, to create objects only once */
  ensured = /* @__PURE__ */ new Set();
  /** last common.states written per state id */
  statesLists = /* @__PURE__ */ new Map();
  /** last location timestamp sent to places, per child */
  placesSent = /* @__PURE__ */ new Map();
  /** state ids written in the current poll, to delete states a feature no longer delivers */
  written = /* @__PURE__ */ new Set();
  /** objects missing in Google's answers, deleted after two successful polls */
  trackers = /* @__PURE__ */ new Map();
  /** optional reads Google refused with 403, logged once */
  forbidden = /* @__PURE__ */ new Set();
  /** last logged error, so the same error is not repeated every poll */
  lastError = "";
  /** network errors in a row, for a quick retry before the normal interval */
  networkErrors = 0;
  constructor(options = {}) {
    super({
      ...options,
      name: "familylink"
    });
    this.on("ready", this.onReady.bind(this));
    this.on("stateChange", this.onStateChange.bind(this));
    this.on("message", this.onMessage.bind(this));
    this.on("unload", this.onUnload.bind(this));
  }
  async onReady() {
    await this.setState("info.connection", false, true);
    await this.setForeignObjectNotExistsAsync(this.namespace, {
      type: "meta",
      common: { name: "Files of the instance", type: "meta.user" },
      native: {}
    });
    this.api = new import_api.FamilyLinkApi(
      (endpoint, childId, data) => void this.storeRaw(endpoint, childId, data).catch(() => void 0)
    );
    this.actions = new import_actions.FamilyLinkActions(this.api, void 0, (ms) => this.delay(ms), {
      lockKeepsAllowedApps: this.config.lockKeepsAllowedApps !== false
    });
    await this.setState(
      "widget.settings",
      JSON.stringify((0, import_widget.widgetSettings)(this.config)),
      true
    );
    await this.loadStored();
    const systemConfig = await this.getForeignObjectAsync("system.config");
    const language = systemConfig?.common?.language;
    this.systemLanguage = typeof language === "string" && language in ANY_DEVICE ? language : "en";
    this.session = new import_session.GoogleSession(
      this,
      utils.getAbsoluteInstanceDataDir(this),
      (cookies) => this.isSessionWorking(cookies)
    );
    await this.session.load();
    this.api.setCookies(this.session.cookies);
    await this.loadIdMaps();
    this.subscribeStates("info.login");
    this.subscribeStates("children.*");
    if (!this.config.rawData) {
      await this.delObjectAsync("raw", { recursive: true }).catch(() => void 0);
    }
    this.schedulePoll(Math.floor(Math.random() * 1e4) + 2e3);
  }
  storedFile() {
    return (0, import_node_path.join)(utils.getAbsoluteInstanceDataDir(this), "commands.json");
  }
  async loadStored() {
    try {
      const data = JSON.parse(await (0, import_promises.readFile)(this.storedFile(), "utf8"));
      this.stored = { paused: data.paused ?? {}, siteSync: data.siteSync ?? {} };
    } catch {
      this.stored = { paused: {}, siteSync: {} };
    }
  }
  async saveStored() {
    try {
      await (0, import_promises.writeFile)(this.storedFile(), JSON.stringify(this.stored));
    } catch (e) {
      this.log.warn(`Could not save the paused apps and site list sync: ${e.message}`);
    }
  }
  intervalMs() {
    const minutes = Math.min(Math.max(Math.round(Number(this.config.pollInterval) || 5), 1), MAX_INTERVAL_MIN);
    return minutes * 6e4;
  }
  /** Delay of the next poll: after a network error retry soon (30 s, 60 s, 120 s), then the normal interval. */
  nextDelayMs() {
    const interval = this.intervalMs();
    if (this.networkErrors > 0 && this.networkErrors <= 3) {
      return Math.min(interval, 3e4 * 2 ** (this.networkErrors - 1));
    }
    return interval;
  }
  schedulePoll(delayMs) {
    if (this.unloading) {
      return;
    }
    if (this.pollTimer) {
      this.clearTimeout(this.pollTimer);
    }
    this.pollTimer = this.setTimeout(() => {
      this.pollTimer = void 0;
      void this.poll().catch((e) => this.log.error(`Polling failed: ${e.message}`)).finally(() => this.schedulePoll(this.pollAgain ? 1e3 : this.nextDelayMs()));
    }, delayMs);
  }
  async isSessionWorking(cookies) {
    const probe = new import_api.FamilyLinkApi();
    probe.setCookies(cookies);
    if (!probe.hasSession()) {
      return false;
    }
    try {
      await probe.getMembers();
      return true;
    } catch (e) {
      this.log.debug(`Session check failed: ${e.message}`);
      return false;
    }
  }
  async ensureLogin(force = false) {
    const delay = LOGIN_RETRY_DELAYS_MS[Math.min(Math.max(this.failedLogins - 1, 0), LOGIN_RETRY_DELAYS_MS.length - 1)];
    if (!force && this.failedLogins > 0 && Date.now() - this.lastLoginAttempt < delay) {
      this.log.debug(
        `Not logged in, next login attempt in ${Math.round((delay - (Date.now() - this.lastLoginAttempt)) / 6e4)} min.`
      );
      return false;
    }
    this.lastLoginAttempt = Date.now();
    const ok = await this.session.login(force);
    this.api.setCookies(this.session.cookies);
    if (ok) {
      this.failedLogins = 0;
      this.lastBrowserRefresh = Date.now();
    } else {
      this.failedLogins++;
      const next = LOGIN_RETRY_DELAYS_MS[Math.min(this.failedLogins - 1, LOGIN_RETRY_DELAYS_MS.length - 1)];
      this.log.warn(
        `Could not log in to Google (${this.failedLogins} failed attempts), next try in ${next / 6e4} min.`
      );
    }
    return ok;
  }
  async setConnected(connected) {
    this.loggedIn = connected;
    await this.setStateChangedAsync("info.connection", connected, true);
  }
  logOnce(level, message) {
    if (message !== this.lastError) {
      this.lastError = message;
      this.log[level](message);
    } else {
      this.log.debug(message);
    }
  }
  /**
   * Read which object id belongs to which Google id (native.childId, deviceId, packageName), so an object keeps
   * its id when the name changes in Google. Objects of the old development versions (raw Google ids as object
   * ids) are left out, they get deleted.
   */
  async loadIdMaps() {
    const prefix = `${this.namespace}.children.`;
    const range = { startkey: prefix, endkey: `${prefix}\u9999` };
    const children = [];
    const devices = /* @__PURE__ */ new Map();
    const apps = /* @__PURE__ */ new Map();
    const childOfKey = /* @__PURE__ */ new Map();
    const deviceView = await this.getObjectViewAsync("system", "device", range);
    for (const row of deviceView.rows) {
      const parts = row.id.slice(prefix.length).split(".");
      const childId = row.value?.native?.childId;
      if (parts.length === 1 && childId && !(0, import_ids.isLegacyChildKey)(parts[0])) {
        children.push([childId, parts[0]]);
        childOfKey.set(parts[0], childId);
        if (!this.children.some((c) => c.id === childId)) {
          const name = row.value?.common?.name;
          this.children.push({ id: childId, name: typeof name === "string" ? name : parts[0] });
        }
      }
    }
    const channelView = await this.getObjectViewAsync("system", "channel", range);
    for (const row of channelView.rows) {
      const parts = row.id.slice(prefix.length).split(".");
      const childId = childOfKey.get(parts[0]);
      if (!childId || parts.length !== 3) {
        continue;
      }
      const native = row.value?.native ?? {};
      if (parts[1] === "devices" && native.deviceId && !(0, import_ids.isLegacyDeviceKey)(parts[2])) {
        devices.set(childId, [...devices.get(childId) ?? [], [native.deviceId, parts[2]]]);
        const list = this.childDevices.get(childId) ?? [];
        if (!list.some((d) => d.id === native.deviceId)) {
          const name = row.value?.common?.name;
          list.push({ id: native.deviceId, name: typeof name === "string" ? name : parts[2] });
          this.childDevices.set(childId, list);
        }
      } else if (parts[1] === "apps" && native.packageName) {
        apps.set(childId, [...apps.get(childId) ?? [], [native.packageName, parts[2]]]);
      }
    }
    this.childIds = new import_ids.IdAllocator(children);
    this.deviceIds = new Map([...devices].map(([childId, list]) => [childId, new import_ids.IdAllocator(list)]));
    this.appIds = new Map([...apps].map(([childId, list]) => [childId, new import_ids.IdAllocator(list)]));
  }
  allocator(map, childId) {
    let allocator = map.get(childId);
    if (!allocator) {
      allocator = new import_ids.IdAllocator();
      map.set(childId, allocator);
    }
    return allocator;
  }
  async poll() {
    if (this.polling) {
      this.pollAgain = true;
      return;
    }
    this.pollAgain = false;
    this.polling = true;
    try {
      if (!this.api.hasSession() && !await this.ensureLogin()) {
        await this.setConnected(false);
        return;
      }
      let members;
      try {
        members = await this.api.getMembers();
      } catch (e) {
        if (!(e instanceof import_api.SessionExpiredError)) {
          throw e;
        }
        this.log.info("The Google session expired, logging in again.");
        if (!await this.ensureLogin()) {
          await this.setConnected(false);
          return;
        }
        members = await this.api.getMembers();
      }
      await this.setConnected(true);
      this.lastError = "";
      this.networkErrors = 0;
      this.children = (0, import_parse.parseChildren)(members);
      this.log.debug(`Supervised children: ${this.children.map((c) => c.name).join(", ") || "none"}`);
      if (!this.children.length) {
        this.logOnce("warn", "Family Link lists no supervised child for this account. Is it a parent account?");
      }
      this.written.clear();
      const fromGoogle = this.children;
      await this.loadIdMaps();
      this.children = fromGoogle;
      await this.deleteVanishedChildren(members);
      for (const child of this.children) {
        await this.updateChild(child);
      }
      await this.updateNotifications();
      this.polledOnce = true;
      await this.setState("info.lastUpdate", Date.now(), true);
      if (!this.legacyCleaned && this.children.length) {
        this.legacyCleaned = true;
        await this.deleteLegacyObjects();
      }
      if (Date.now() - this.lastBrowserRefresh > BROWSER_REFRESH_MS) {
        this.lastBrowserRefresh = Date.now();
        if (await this.session.refreshWithBrowser(true)) {
          this.api.setCookies(this.session.cookies);
          this.log.debug("Google cookies refreshed with the browser.");
        }
      }
    } catch (e) {
      if (e instanceof import_api.SessionExpiredError) {
        await this.setConnected(false);
        this.logOnce("warn", `${e.message}, logging in again at the next poll.`);
        this.api.setCookies([]);
      } else if (e instanceof import_api.ApiError && e.status === 0 || (0, import_session.isNetworkError)(e)) {
        await this.setConnected(false);
        this.networkErrors++;
        this.logOnce("warn", `Google is not reachable: ${e.message}`);
      } else {
        this.logOnce("error", `Polling Family Link failed: ${e.message}`);
      }
    } finally {
      this.polling = false;
    }
  }
  /**
   * Delete children no longer in the family: only from a successful members answer that lists at least one
   * child, and only after two such answers in a row without the child.
   *
   * @param members - members answer (succeeded, else this is not called)
   */
  async deleteVanishedChildren(members) {
    const known = [...this.childIds.entries()].map(([childId]) => childId);
    const gone = this.missing("children").observe(
      known,
      this.children.map((c) => c.id),
      members !== null && members !== void 0 && this.children.length > 0
    );
    for (const childId of gone) {
      const key = this.childIds.get(childId);
      if (!key) {
        continue;
      }
      this.log.info(`Child ${key} is no longer in the family, deleting its states.`);
      if (!await this.deleteUnlessUsed(`children.${key}`, true)) {
        continue;
      }
      this.forget(`children.${key}`);
      const rawKey = childId.replace(this.FORBIDDEN_CHARS, "_").replace(/[.\s]/g, "_");
      await this.delObjectAsync(`raw.${rawKey}`, { recursive: true }).catch(() => void 0);
      this.forget(`raw.${rawKey}`);
      this.childIds.remove(childId);
      this.cache.delete(childId);
      this.childDevices.delete(childId);
      this.deviceIds.delete(childId);
      this.appIds.delete(childId);
    }
  }
  /**
   * The tracker of one kind of object (children, devices or apps of a child).
   *
   * @param scope - kind and child
   */
  missing(scope) {
    let tracker = this.trackers.get(scope);
    if (!tracker) {
      tracker = new import_ids.MissingTracker();
      this.trackers.set(scope, tracker);
    }
    return tracker;
  }
  /** Delete children and devices of the old development versions, which used the Google ids as object ids. */
  async deleteLegacyObjects() {
    const prefix = `${this.namespace}.children.`;
    const range = { startkey: prefix, endkey: `${prefix}\u9999` };
    const legacy = /* @__PURE__ */ new Set();
    for (const type of ["device", "channel", "folder"]) {
      const view = await this.getObjectViewAsync("system", type, range);
      for (const row of view.rows) {
        const parts = row.id.slice(prefix.length).split(".");
        if ((0, import_ids.isLegacyChildKey)(parts[0])) {
          legacy.add(`children.${parts[0]}`);
        } else if (parts.length === 3 && parts[1] === "devices" && (0, import_ids.isLegacyDeviceKey)(parts[2])) {
          legacy.add(`children.${parts.join(".")}`);
        }
      }
    }
    for (const id of legacy) {
      this.log.info(`Deleting ${id} of an older version (object ids are names now).`);
      await this.delObjectAsync(id, { recursive: true }).catch(
        (e) => this.log.warn(`Could not delete ${id}: ${e.message}`)
      );
      this.forget(id);
    }
  }
  /**
   * Forget the created objects below an id (after deleting it).
   *
   * @param id - object id without namespace
   */
  forget(id) {
    for (const known of [...this.ensured]) {
      if (known === id || known.startsWith(`${id}.`)) {
        this.ensured.delete(known);
      }
    }
  }
  childBase(child) {
    return `children.${this.childIds.allocate(child.id, (0, import_ids.firstName)(child.name), this.FORBIDDEN_CHARS)}`;
  }
  /**
   * Read something optional; a failure is only logged with debug.
   *
   * @param what - name for the log
   * @param read - the request
   */
  async optional(what, read) {
    try {
      return await read();
    } catch (e) {
      if (e instanceof import_api.SessionExpiredError) {
        throw e;
      }
      if (e instanceof import_api.ApiError && e.status === 403) {
        if (!this.forbidden.has(what)) {
          this.forbidden.add(what);
          this.log.warn(`Google refuses ${what} (HTTP 403): the account lacks the permission for it.`);
        }
        return void 0;
      }
      this.log.debug(`${what} not available: ${e.message}`);
      return void 0;
    }
  }
  async updateChild(child) {
    const base = this.childBase(child);
    const cache = this.cache.get(child.id) ?? { child, settingsReadAt: 0, devices: [], limits: [] };
    cache.child = child;
    this.cache.set(child.id, cache);
    await this.ensureObject(base, "device", child.name, { childId: child.id });
    await this.updateChildInfo(base, child);
    const usage = await this.api.getAppsAndUsage(child.id);
    const now = /* @__PURE__ */ new Date();
    const devices = (0, import_parse.parseDevices)(usage);
    const apps = (0, import_parse.parseApps)(usage);
    const screen = (0, import_parse.parseScreenTime)(usage, now);
    const appNames = Object.fromEntries(apps.map((a) => [a.packageName, a.title]));
    const appIcons = Object.fromEntries(apps.map((a) => [a.packageName, a.iconUrl]));
    const limitsRaw = await this.api.getAppliedTimeLimits(child.id);
    const applied = (0, import_parse.parseAppliedLimits)(limitsRaw, now);
    const timeLimitRaw = await this.optional("timeLimit", () => this.api.getTimeLimit(child.id));
    const timeLimit = timeLimitRaw === void 0 ? void 0 : (0, import_schedule.parseTimeLimit)(timeLimitRaw);
    const policyToday = timeLimit ? (0, import_schedule.todayPolicyStates)(timeLimitRaw, timeLimit, now) : {};
    const limitWeek = timeLimit ? (0, import_schedule.dailyLimitWeek)(timeLimitRaw, timeLimit, (0, import_schedule.isoWeekday)(now)) : void 0;
    cache.devices = devices;
    cache.limits = applied;
    const devicesRaw = await this.optional("devices", () => this.api.getDevices(child.id));
    const details = devicesRaw === void 0 ? [] : (0, import_parse.parseDeviceDetails)(devicesRaw);
    const total = Math.round(screen.total / 60);
    await this.writeState(
      `${base}.screenTimeToday`,
      { name: "Screen time today (all devices)", type: "number", role: "value", unit: "min", ...RO },
      total
    );
    await this.writeState(
      `${base}.screenTimeTodayFormatted`,
      { name: "Screen time today (h:mm)", type: "string", role: "text", ...RO },
      (0, import_parse.formatDuration)(total)
    );
    const appsToday = Object.entries(screen.perApp).sort((a, b) => b[1] - a[1]).map(([pkg, seconds]) => ({
      app: pkg,
      name: appNames[pkg] ?? pkg,
      minutes: Math.round(seconds / 60),
      icon: appIcons[pkg] ?? ""
    }));
    await this.writeState(
      `${base}.appsToday`,
      { name: "Screen time per app today", type: "string", role: "json", ...RO },
      JSON.stringify(appsToday)
    );
    await this.writeState(
      `${base}.topApp`,
      { name: "Most used app today", type: "string", role: "text", ...RO },
      appsToday[0]?.name ?? ""
    );
    await this.writeState(
      `${base}.topAppMinutes`,
      { name: "Screen time of the most used app today", type: "number", role: "value", unit: "min", ...RO },
      appsToday[0]?.minutes ?? 0
    );
    await this.ensureObject(`${base}.devices`, "folder", "Devices");
    const allocator = this.allocator(this.deviceIds, child.id);
    const seen = [.../* @__PURE__ */ new Set([...devices.map((d) => d.id), ...applied.map((a) => a.deviceId)])];
    const deviceList = [];
    const windows = [];
    const appsByDevice = (0, import_parse.appsPerDevice)(apps, screen.perDeviceApp);
    const appliedRows = Array.isArray(limitsRaw) && Array.isArray(limitsRaw[1]) ? limitsRaw[1] : [];
    for (const deviceId of seen) {
      const device = devices.find((d) => d.id === deviceId);
      const name = device?.name ?? deviceId;
      deviceList.push({ id: deviceId, name });
      const dKey = allocator.allocate(deviceId, name, this.FORBIDDEN_CHARS);
      const row = appliedRows.find(
        (r) => Array.isArray(r) && (r[25] === deviceId || Array.isArray(r[0]) && r[0][3] === deviceId)
      );
      const deviceWindows = row ? (0, import_schedule.parseTodayWindows)(row, now, timeLimit) : {
        bedtime: { enabledToday: false, active: false },
        schooltime: { enabledToday: false, active: false }
      };
      (0, import_schedule.gateWindows)(deviceWindows, policyToday.bedtimeEnabledToday, policyToday.schoolTimeEnabledToday);
      if (row) {
        windows.push(deviceWindows);
      }
      await this.updateDevice(`${base}.devices.${dKey}`, {
        childId: child.id,
        deviceId,
        name,
        device,
        limit: applied.find((a) => a.deviceId === deviceId),
        detail: details.find((d) => d.id === deviceId),
        screenMinutes: Math.round((screen.perDevice[deviceId] ?? 0) / 60),
        deviceApps: appsByDevice.get(deviceId) ?? [],
        windows: deviceWindows,
        timeLimit,
        now
      });
    }
    this.childDevices.set(child.id, deviceList);
    await this.updateHistory(base, child.id, usage, now, deviceList, appNames);
    await this.updateEvents(base, child, deviceList, {
      apps: appsByDevice,
      limits: applied,
      activity: new Map(devices.map((d) => [d.id, d.lastActivity])),
      now
    });
    const goneDevices = this.missing(`devices|${child.id}`).observe(
      [...allocator.entries()].map(([deviceId]) => deviceId),
      [...seen, ...details.map((d) => d.id)],
      devices.length > 0 && devicesRaw !== void 0
    );
    if (goneDevices.length) {
      for (const [deviceId, dKey] of allocator.entries()) {
        if (goneDevices.includes(deviceId)) {
          this.log.info(`Device ${dKey} of ${child.name} is no longer in Family Link, deleting its states.`);
          if (await this.deleteUnlessUsed(`${base}.devices.${dKey}`, true)) {
            this.forget(`${base}.devices.${dKey}`);
            allocator.remove(deviceId);
          }
        }
      }
    }
    const limitedToday = applied.filter((a) => a.dailyLimitEnabled && a.dailyLimitMinutes > 0);
    const sameLimit = limitedToday.length > 0 && limitedToday.every((a) => a.dailyLimitMinutes === limitedToday[0].dailyLimitMinutes) ? limitedToday[0].dailyLimitMinutes : null;
    await this.updateChildCommands(base, devices.length || deviceList.length, sameLimit);
    if (devicesRaw !== void 0) {
      for (const dKey of deviceList.map((d) => allocator.get(d.id)).filter(Boolean)) {
        await this.pruneStates(`${base}.devices.${dKey}`);
      }
    }
    await this.updateToday(base, now, windows, timeLimit, policyToday);
    if (timeLimit && limitWeek) {
      await this.updateSchedule(base, timeLimit, limitWeek);
      for (const channel of [
        "today",
        "schedule",
        "schedule.dailyLimit",
        "schedule.bedtime",
        "schedule.schoolTime"
      ]) {
        await this.pruneStates(`${base}.${channel}`);
      }
    }
    await this.updateSettings(base, timeLimit);
    await this.updateApps(base, child, apps, screen.perApp, now, deviceList);
    if (Date.now() - cache.settingsReadAt > SETTINGS_REFRESH_MS) {
      cache.settingsReadAt = Date.now();
      await this.updateRareSettings(base, cache);
    }
    if (this.config.location) {
      await this.optional("location", () => this.updateLocation(child, false));
    }
  }
  /**
   * Screen time of the last 7 and 30 days (Google keeps the sessions of about 30 days).
   *
   * @param base - channel of the child
   * @param childId - Google id of the child
   * @param usage - answer of appsandusage
   * @param now - now
   * @param deviceList - devices of the child
   * @param appNames - app names by package
   */
  async updateHistory(base, childId, usage, now, deviceList, appNames) {
    const allocator = this.allocator(this.deviceIds, childId);
    const days = (0, import_parse.screenTimeHistory)(usage, now, 30).map((day) => ({
      date: day.date,
      weekday: (/* @__PURE__ */ new Date(`${day.date}T12:00:00`)).getDay(),
      minutes: Math.round(day.total / 60),
      devices: Object.entries(day.perDevice).map(([id, seconds]) => ({
        device: allocator.get(id) ?? id,
        name: deviceList.find((d) => d.id === id)?.name ?? id,
        minutes: Math.round(seconds / 60)
      })).sort((a, b) => b.minutes - a.minutes),
      apps: Object.entries(day.perApp).map(([app, seconds]) => ({ app, name: appNames[app] ?? app, minutes: Math.round(seconds / 60) })).filter((a) => a.minutes > 0).sort((a, b) => b.minutes - a.minutes)
    }));
    const week = days.slice(-7);
    const before = days.slice(-8, -1);
    await this.ensureObject(`${base}.history`, "channel", "Screen time of the last days");
    await this.writeState(
      `${base}.history.week`,
      {
        name: "Screen time of the last 7 days, today included (oldest first)",
        type: "string",
        role: "json",
        ...RO
      },
      JSON.stringify(week)
    );
    await this.writeState(
      `${base}.history.month`,
      {
        name: "Screen time of the last 30 days, today included (oldest first, without apps)",
        type: "string",
        role: "json",
        ...RO
      },
      JSON.stringify(days.map(({ apps: _apps, ...day }) => day))
    );
    await this.writeState(
      `${base}.history.yesterday`,
      { name: "Screen time yesterday", type: "number", role: "value", unit: "min", ...RO },
      days[days.length - 2]?.minutes ?? 0
    );
    await this.writeState(
      `${base}.history.average7`,
      {
        name: "Average screen time of the 7 days before today",
        type: "number",
        role: "value",
        unit: "min",
        ...RO
      },
      Math.round(before.reduce((sum, d) => sum + d.minutes, 0) / Math.max(1, before.length))
    );
  }
  /**
   * Events for scripts: a new app on a device, a device that reached its daily limit, a device that has been
   * offline for the configured hours. Each event is written once, as JSON; the first poll after the start only
   * learns the current state.
   *
   * @param base - channel of the child
   * @param child - the child
   * @param deviceList - devices of the child
   * @param data - what the poll found
   * @param data.apps - apps per device
   * @param data.limits - applied limits per device
   * @param data.activity - last activity per device (ms)
   * @param data.now - now
   */
  async updateEvents(base, child, deviceList, data) {
    await this.ensureObject(`${base}.events`, "channel", "Events (written once per event)");
    const defs = {
      newApp: "New app on a device: {time, app, name, device, deviceName}",
      limitReached: "A device reached its daily limit: {time, device, deviceName, limit}",
      deviceOffline: "A device has been offline for the configured hours: {time, device, deviceName, lastActivity}"
    };
    for (const [key, name] of Object.entries(defs)) {
      await this.writeState(`${base}.events.${key}`, { name, type: "string", role: "json", ...RO }, void 0);
    }
    const allocator = this.allocator(this.deviceIds, child.id);
    const offlineMs = Math.max(0, Number(this.config.offlineHours) || 0) * 36e5;
    const time = data.now.getTime();
    for (const device of deviceList) {
      const key = `${child.id}|${device.id}`;
      const known = this.eventMemory.get(key);
      const deviceKey = allocator.get(device.id) ?? device.id;
      const apps = data.apps.get(device.id) ?? [];
      const limit = data.limits.find((l) => l.deviceId === device.id);
      const left = limit ? (0, import_parse.dailyLimitRemaining)(limit) : null;
      const reached = left !== null && left <= 0;
      const activity = data.activity.get(device.id) ?? 0;
      const offline = offlineMs > 0 && activity > 0 && time - activity > offlineMs;
      const current = { apps: new Set(apps.map((a) => a.app)), reached, offline };
      this.eventMemory.set(key, current);
      if (!known) {
        continue;
      }
      const event = { time, device: deviceKey, deviceName: device.name };
      if (known.apps.size) {
        for (const app of apps.filter((a) => !known.apps.has(a.app))) {
          this.log.info(`New app on ${device.name} of ${child.name}: ${app.name}.`);
          await this.setStateAsync(
            `${base}.events.newApp`,
            JSON.stringify({ ...event, app: app.app, name: app.name }),
            true
          );
        }
      } else if (!apps.length) {
        current.apps = known.apps;
      }
      if (reached && !known.reached) {
        await this.setStateAsync(
          `${base}.events.limitReached`,
          JSON.stringify({ ...event, limit: limit?.dailyLimitMinutes ?? null }),
          true
        );
      }
      if (offline && !known.offline) {
        await this.setStateAsync(
          `${base}.events.deviceOffline`,
          JSON.stringify({ ...event, lastActivity: activity }),
          true
        );
      }
    }
  }
  async updateChildCommands(base, deviceCount, limitToday) {
    await this.writeState(
      `${base}.deviceCount`,
      { name: "Number of devices", type: "number", role: "value", ...RO },
      deviceCount
    );
    await this.writeState(
      `${base}.dailyLimitToday`,
      {
        name: "Daily limit today on all devices (write minutes; empty if the devices differ)",
        type: "number",
        role: "level",
        unit: "min",
        min: 0,
        max: 1440,
        ...RW
      },
      limitToday
    );
    await this.writeState(
      `${base}.blockDeviceForSchool`,
      {
        name: "Block all apps except phone, messages, maps ...",
        type: "boolean",
        role: "button",
        read: false,
        write: true
      },
      void 0
    );
    await this.writeState(
      `${base}.unblockAllApps`,
      { name: "Unblock all apps", type: "boolean", role: "button", read: false, write: true },
      void 0
    );
    await this.writeState(
      `${base}.pauseApps`,
      { name: "Pause apps (package names, comma separated)", type: "string", role: "text", ...RW },
      ""
    );
    await this.writeState(
      `${base}.resumeApps`,
      {
        name: "Resume paused apps (package names, comma separated, empty = all)",
        type: "string",
        role: "text",
        ...RW
      },
      ""
    );
  }
  async updateChildInfo(base, child) {
    await this.writeState(`${base}.name`, { name: "Name", type: "string", role: "text", ...RO }, child.name);
    await this.writeState(`${base}.id`, { name: "Google user id", type: "string", role: "text", ...RO }, child.id);
    await this.writeState(
      `${base}.email`,
      { name: "E-mail address", type: "string", role: "text", ...RO },
      child.email ?? ""
    );
    await this.writeState(
      `${base}.birthday`,
      { name: "Birthday (YYYY-MM-DD)", type: "string", role: "date", ...RO },
      child.birthday ?? ""
    );
    await this.writeState(
      `${base}.role`,
      { name: "Role in the family", type: "string", role: "text", ...RO },
      child.role ?? ""
    );
    await this.writeState(
      `${base}.ageBand`,
      { name: "Age band", type: "string", role: "text", ...RO },
      child.ageBand ?? ""
    );
    await this.writeState(
      `${base}.givenName`,
      { name: "Given name", type: "string", role: "text", ...RO },
      child.givenName ?? ""
    );
    await this.writeState(
      `${base}.familyName`,
      { name: "Family name", type: "string", role: "text", ...RO },
      child.familyName ?? ""
    );
  }
  async updateDevice(dBase, d) {
    const { deviceId, name, device, limit, detail } = d;
    const caps = device?.capabilities ?? [];
    const timeLimits = (0, import_parse.deviceSupports)(caps, ...import_parse.CAPS_TIME_LIMIT);
    await this.ensureObject(dBase, "channel", name, { deviceId });
    await this.writeState(`${dBase}.name`, { name: "Device name", type: "string", role: "info.name", ...RO }, name);
    await this.writeState(
      `${dBase}.id`,
      { name: "Google device id", type: "string", role: "text", ...RO },
      deviceId
    );
    await this.writeState(
      `${dBase}.model`,
      { name: "Model", type: "string", role: "info.model", ...RO },
      device?.model ?? ""
    );
    await this.writeState(
      `${dBase}.lastActivity`,
      { name: "Last activity", type: "number", role: "value.time", ...RO },
      device?.lastActivity || null
    );
    await this.writeState(
      `${dBase}.capabilities`,
      { name: "What the device supports", type: "string", role: "json", ...RO },
      JSON.stringify(caps)
    );
    await this.writeState(
      `${dBase}.screenTimeToday`,
      { name: "Screen time today", type: "number", role: "value", unit: "min", ...RO },
      d.screenMinutes
    );
    await this.writeState(
      `${dBase}.usedToday`,
      {
        name: "Time used today (counted for the daily limit)",
        type: "number",
        role: "value",
        unit: "min",
        ...RO
      },
      limit?.usedMinutes ?? null
    );
    await this.writeState(
      `${dBase}.usageDayStart`,
      { name: "Start of the usage day", type: "number", role: "value.time", ...RO },
      limit?.usageDayStart ?? null
    );
    await this.writeState(
      `${dBase}.usageDayEnd`,
      { name: "End of the usage day", type: "number", role: "value.time", ...RO },
      limit?.usageDayEnd ?? null
    );
    await this.writeState(
      `${dBase}.dailyLimitEnabled`,
      { name: "Daily limit active today (empty = unknown)", type: "boolean", role: "indicator", ...RO },
      limit?.dailyLimitEnabled ?? null
    );
    const remaining = limit ? (0, import_parse.remainingMinutes)(limit) : null;
    const limitLeft = limit ? (0, import_parse.dailyLimitRemaining)(limit) : null;
    if (timeLimits) {
      await this.writeState(
        `${dBase}.dailyLimit`,
        {
          name: "Daily limit today (write minutes to change today on this device)",
          type: "number",
          role: "level",
          unit: "min",
          min: 0,
          max: 1440,
          ...RW
        },
        limit?.dailyLimitEnabled === void 0 ? null : limit.dailyLimitMinutes
      );
      await this.writeState(
        `${dBase}.remaining`,
        {
          name: "Time left today (bonus included, empty = daily limit off)",
          type: "number",
          role: "value",
          unit: "min",
          ...RO
        },
        remaining
      );
      await this.writeState(
        `${dBase}.dailyLimitReached`,
        { name: "Daily limit reached (bonus not counted)", type: "boolean", role: "indicator", ...RO },
        limitLeft !== null && limitLeft <= 0
      );
      const next = (0, import_schedule.deviceNextRestriction)(d.now, d.windows, d.timeLimit, {
        dailyLimitEnabled: limit?.dailyLimitEnabled,
        remaining
      });
      await this.writeState(
        `${dBase}.nextRestriction`,
        { name: "Next restriction", type: "string", role: "text", ...RO },
        next.text
      );
      await this.writeState(
        `${dBase}.nextRestrictionType`,
        {
          name: "Type of the next restriction",
          type: "string",
          role: "text",
          states: { "": "none", bedtime: "bedtime", school_time: "school time", daily_limit: "daily limit" },
          ...RO
        },
        next.kind
      );
      await this.writeState(
        `${dBase}.nextRestrictionTime`,
        { name: "When the next restriction starts or ends", type: "number", role: "value.time", ...RO },
        next.time
      );
      for (const [kind, prefix, label] of [
        ["bedtime", "bedtime", "Bedtime"],
        ["schooltime", "schoolTime", "School time"]
      ]) {
        await this.writeState(
          `${dBase}.${prefix}Active`,
          { name: `${label} running now`, type: "boolean", role: "indicator", ...RO },
          d.windows[kind].active
        );
      }
    } else {
      await this.removeStates(dBase, [
        "dailyLimit",
        "remaining",
        "dailyLimitReached",
        "nextRestriction",
        "nextRestrictionType",
        "nextRestrictionTime",
        "bedtimeActive",
        "schoolTimeActive"
      ]);
    }
    const bonus = (0, import_parse.deviceSupports)(caps, ...import_parse.CAPS_BONUS);
    if (bonus) {
      await this.writeState(
        `${dBase}.bonusRemaining`,
        { name: "Time bonus left", type: "number", role: "value", unit: "min", ...RO },
        limit?.bonusMinutes ?? 0
      );
      await this.writeState(
        `${dBase}.addBonus`,
        {
          name: "Grant time bonus (minutes, replaces the rest of today)",
          type: "number",
          role: "level",
          unit: "min",
          min: 0,
          max: 1440,
          def: 0,
          ...RW
        },
        void 0
      );
      await this.writeState(
        `${dBase}.cancelBonus`,
        { name: "Cancel the time bonuses of today", type: "boolean", role: "button", read: false, write: true },
        void 0
      );
    } else {
      await this.removeStates(dBase, ["bonusRemaining", "addBonus", "cancelBonus"]);
    }
    if ((0, import_parse.deviceSupports)(caps, import_parse.CAP.onDemandLock)) {
      await this.writeState(
        `${dBase}.locked`,
        { name: "Device locked (write true to lock, false to unlock)", type: "boolean", role: "switch", ...RW },
        limit?.locked ?? false
      );
    } else {
      await this.removeStates(dBase, ["locked"]);
    }
    if ((0, import_parse.deviceSupports)(caps, import_parse.CAP.ring)) {
      await this.writeState(
        `${dBase}.ring`,
        { name: "Let the device ring", type: "boolean", role: "button", read: false, write: true },
        void 0
      );
    } else {
      await this.removeStates(dBase, ["ring"]);
    }
    await this.writeState(
      `${dBase}.appCount`,
      { name: "Number of apps on the device", type: "number", role: "value", ...RO },
      d.deviceApps.length
    );
    await this.writeState(
      `${dBase}.apps`,
      {
        name: "Apps on the device (settings apply to the whole child)",
        type: "string",
        role: "json",
        ...RO
      },
      JSON.stringify(d.deviceApps)
    );
    if (detail) {
      await this.writeState(
        `${dBase}.battery`,
        { name: "Battery", type: "number", role: "value.battery", unit: "%", ...RO },
        detail.battery ?? null
      );
      await this.writeState(
        `${dBase}.batteryState`,
        { name: "Battery state code (raw, meaning not confirmed)", type: "number", role: "value", ...RO },
        detail.batteryState ?? null
      );
      await this.writeState(
        `${dBase}.lastSync`,
        { name: "Last sync with Google", type: "number", role: "value.time", ...RO },
        detail.lastSync ?? null
      );
      await this.writeState(
        `${dBase}.lastUsageUpload`,
        { name: "Last upload of the app usage", type: "number", role: "value.time", ...RO },
        detail.lastUsageUpload ?? null
      );
      await this.writeState(
        `${dBase}.androidVersion`,
        { name: "Android version", type: "string", role: "info.firmware", ...RO },
        detail.androidVersion
      );
      await this.writeState(
        `${dBase}.build`,
        { name: "Build", type: "string", role: "text", ...RO },
        detail.build
      );
      await this.writeState(
        `${dBase}.playServices`,
        { name: "Google Play services version", type: "string", role: "text", ...RO },
        detail.playServices
      );
      await this.writeState(
        `${dBase}.timezone`,
        { name: "Time zone", type: "string", role: "text", ...RO },
        detail.timezone
      );
      await this.writeState(
        `${dBase}.restrictions`,
        { name: "Restrictions on the device", type: "string", role: "json", ...RO },
        JSON.stringify(detail.restrictions)
      );
    }
  }
  /**
   * Delete the states directly below a channel that this poll did not write (a feature Google no longer delivers,
   * or a state of an older version). Only called after the answers that feed the channel were read.
   *
   * @param channel - channel id without namespace
   */
  async pruneStates(channel) {
    const prefix = `${this.namespace}.${channel}.`;
    const view = await this.getObjectViewAsync("system", "state", { startkey: prefix, endkey: `${prefix}\u9999` });
    for (const row of view.rows) {
      const local = row.id.slice(this.namespace.length + 1);
      if (local.slice(channel.length + 1).includes(".") || this.written.has(local)) {
        continue;
      }
      this.log.debug(`Deleting ${local}: no longer delivered.`);
      if (await this.deleteUnlessUsed(local)) {
        this.ensured.delete(local);
      }
    }
  }
  /**
   * Delete states a device does not support (once, they may exist from an older version).
   *
   * @param dBase - device channel
   * @param names - state names
   */
  async removeStates(dBase, names) {
    for (const name of names) {
      const id = `${dBase}.${name}`;
      if (this.ensured.has(`${id}#removed`)) {
        continue;
      }
      this.ensured.add(`${id}#removed`);
      if (await this.deleteUnlessUsed(id)) {
        this.ensured.delete(id);
      }
    }
  }
  async updateToday(base, now, windows, timeLimit, policy) {
    const tBase = `${base}.today`;
    await this.ensureObject(tBase, "channel", "Today");
    const pick = (kind) => windows.map((w) => w[kind]).find((w) => w.active) ?? windows.map((w) => w[kind]).find((w) => w.start !== void 0) ?? { enabledToday: false, active: false };
    const scheduled = {
      bedtime: windows.some((w) => w.bedtime.enabledToday),
      schooltime: windows.some((w) => w.schooltime.enabledToday)
    };
    const enabledToday = {
      bedtime: policy.bedtimeEnabledToday ?? scheduled.bedtime,
      schooltime: policy.schoolTimeEnabledToday ?? scheduled.schooltime
    };
    for (const [kind, prefix, label] of [
      ["bedtime", "bedtime", "Bedtime"],
      ["schooltime", "schoolTime", "School time"]
    ]) {
      const window = pick(kind);
      await this.writeState(
        `${tBase}.${prefix}EnabledToday`,
        {
          name: `${label} applies today (overrides of today included)`,
          type: "boolean",
          role: "indicator",
          ...RO
        },
        enabledToday[kind]
      );
      await this.writeState(
        `${tBase}.${prefix}Active`,
        { name: `${label} running now`, type: "boolean", role: "indicator", ...RO },
        windows.some((w) => w[kind].active)
      );
      await this.writeState(
        `${tBase}.${prefix}Start`,
        { name: `${label} start`, type: "number", role: "value.time", ...RO },
        window.start ?? null
      );
      await this.writeState(
        `${tBase}.${prefix}End`,
        { name: `${label} end`, type: "number", role: "value.time", ...RO },
        window.end ?? null
      );
    }
    await this.writeState(
      `${tBase}.schoolTimeScheduledToday`,
      {
        name: "School time window scheduled today (overrides ignored)",
        type: "boolean",
        role: "indicator",
        ...RO
      },
      scheduled.schooltime
    );
    await this.writeState(
      `${tBase}.schoolTimeTodayOverride`,
      {
        name: "School time switched for today only (empty = no override today)",
        type: "boolean",
        role: "indicator",
        ...RO
      },
      policy.schoolTimeTodayOverride ?? null
    );
    const todayWindow = (kind) => {
      const w = pick(kind);
      if (!enabledToday[kind] || w.start === void 0 || w.end === void 0) {
        return "";
      }
      const hm = (ms) => {
        const d = new Date(ms);
        return (0, import_schedule.formatHm)([d.getHours(), d.getMinutes()]);
      };
      return `${hm(w.start)}-${hm(w.end)}`;
    };
    await this.writeState(
      `${tBase}.setBedtime`,
      { name: "Bedtime for today only (write HH:MM-HH:MM)", type: "string", role: "text", ...RW },
      todayWindow("bedtime")
    );
    await this.writeState(
      `${tBase}.setSchoolTime`,
      { name: "School time for today only (write HH:MM-HH:MM)", type: "string", role: "text", ...RW },
      todayWindow("schooltime")
    );
    const next = timeLimit ? (0, import_schedule.nextRestriction)(now, { bedtime: pick("bedtime"), schooltime: pick("schooltime") }, timeLimit) : void 0;
    let text = "none";
    if (next) {
      const start = new Date(next.start);
      const days = Math.round(
        (new Date(next.start).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY_MS
      );
      const clock = (0, import_schedule.formatHm)([start.getHours(), start.getMinutes()]);
      const when = days <= 0 ? `at ${clock}` : days === 1 ? `tomorrow ${clock}` : `${import_schedule.DAY_NAMES[(0, import_schedule.isoWeekday)(start)]} ${clock}`;
      text = `${next.kind === "bedtime" ? "Bedtime" : "School time"} ${when}`;
    }
    await this.writeState(
      `${tBase}.nextRestriction`,
      { name: "Next restriction", type: "string", role: "text", ...RO },
      text
    );
    await this.writeState(
      `${tBase}.nextRestrictionStart`,
      { name: "Start of the next restriction", type: "number", role: "value.time", ...RO },
      next?.start ?? null
    );
    await this.writeState(
      `${tBase}.nextRestrictionEnd`,
      { name: "End of the next restriction", type: "number", role: "value.time", ...RO },
      next?.end ?? null
    );
  }
  async updateSchedule(base, info, week) {
    const sBase = `${base}.schedule`;
    await this.ensureObject(sBase, "channel", "Weekly schedule");
    const limitOff = info.dailyLimitEnabled === false;
    const json = import_schedule.DAY_NAMES.slice(1).map((dayName, index) => {
      const day = index + 1;
      const quota = week.find((w) => w.day === day);
      const school = (0, import_schedule.schoolDay)(info, day);
      const bedtime = info.bedtime.find((s) => s.day === day);
      return {
        day: dayName,
        dailyLimitMinutes: quota?.effectiveMinutes ?? null,
        dailyLimitWeeklyMinutes: quota?.weeklyMinutes ?? null,
        dailyLimitOverrideMinutes: quota?.overrideMinutes ?? null,
        dailyLimitOverrideApplied: quota?.appliedOverride ?? false,
        dailyLimitEnabled: limitOff ? false : quota?.enabled ?? null,
        bedtime: bedtime ? { start: (0, import_schedule.formatHm)(bedtime.start), end: (0, import_schedule.formatHm)(bedtime.end), enabled: bedtime.enabled } : null,
        bedtimeEnabled: info.bedtimeEnabled === false ? false : bedtime?.enabled ?? null,
        schoolTime: school ? {
          start: school.start ? (0, import_schedule.formatHm)(school.start) : null,
          end: school.end ? (0, import_schedule.formatHm)(school.end) : null,
          enabled: school.enabled,
          windows: school.windows
        } : null,
        schoolTimeEnabled: info.schoolTimeEnabled === false ? false : school?.enabled ?? null
      };
    });
    await this.writeState(
      `${sBase}.json`,
      { name: "Weekly schedule", type: "string", role: "json", ...RO },
      JSON.stringify(json)
    );
    await this.ensureObject(`${sBase}.dailyLimit`, "channel", "Daily limit per weekday");
    await this.ensureObject(`${sBase}.bedtime`, "channel", "Bedtime per weekday");
    await this.ensureObject(`${sBase}.schoolTime`, "channel", "School time per weekday");
    for (let day = 1; day <= 7; day++) {
      const dayName = import_schedule.DAY_NAMES[day];
      const label = dayName[0].toUpperCase() + dayName.slice(1);
      const entry = json[day - 1];
      await this.writeState(
        `${sBase}.dailyLimit.${dayName}`,
        {
          name: `Daily limit ${label} (quota in force; today also on the devices)`,
          type: "number",
          role: "level",
          unit: "min",
          min: 0,
          max: 1440,
          ...RW
        },
        entry.dailyLimitMinutes
      );
      await this.writeState(
        `${sBase}.dailyLimit.${dayName}Enabled`,
        { name: `Daily limit ${label} applies`, type: "boolean", role: "indicator", ...RO },
        entry.dailyLimitEnabled
      );
      const bedtime = info.bedtime.find((s) => s.day === day);
      await this.writeState(
        `${sBase}.bedtime.${dayName}Start`,
        { name: `Bedtime ${label} start (HH:MM)`, type: "string", role: "text", ...RW },
        bedtime ? (0, import_schedule.formatHm)(bedtime.start) : null
      );
      await this.writeState(
        `${sBase}.bedtime.${dayName}End`,
        { name: `Bedtime ${label} end (HH:MM)`, type: "string", role: "text", ...RW },
        bedtime ? (0, import_schedule.formatHm)(bedtime.end) : null
      );
      await this.writeState(
        `${sBase}.bedtime.${dayName}Enabled`,
        {
          name: `Bedtime ${label} on (write to switch the day)`,
          type: "boolean",
          role: "switch.enable",
          ...RW
        },
        bedtime ? bedtime.enabled : null
      );
      const school = (0, import_schedule.schoolDay)(info, day);
      await this.writeState(
        `${sBase}.schoolTime.${dayName}Start`,
        { name: `School time ${label} start (HH:MM, first window)`, type: "string", role: "text", ...RW },
        school?.start ? (0, import_schedule.formatHm)(school.start) : ""
      );
      await this.writeState(
        `${sBase}.schoolTime.${dayName}End`,
        { name: `School time ${label} end (HH:MM, last window)`, type: "string", role: "text", ...RW },
        school?.end ? (0, import_schedule.formatHm)(school.end) : ""
      );
      await this.writeState(
        `${sBase}.schoolTime.${dayName}Enabled`,
        {
          name: `School time ${label} on (write to switch the day)`,
          type: "boolean",
          role: "switch.enable",
          ...RW
        },
        school ? school.enabled : null
      );
      await this.writeState(
        `${sBase}.schoolTime.${dayName}Windows`,
        {
          name: `School time ${label} windows (write HH:MM-HH:MM, two windows comma separated for a break)`,
          type: "string",
          role: "text",
          ...RW
        },
        school ? school.windows.join(",") : null
      );
    }
  }
  async updateSettings(base, info) {
    const sBase = `${base}.settings`;
    await this.ensureObject(sBase, "channel", "Settings");
    await this.writeState(
      `${sBase}.dailyLimitEnabled`,
      { name: "Daily limit switched on", type: "boolean", role: "switch.enable", ...RW },
      info?.dailyLimitEnabled ?? null
    );
    await this.writeState(
      `${sBase}.bedtimeEnabled`,
      { name: "Bedtime switched on (also for today)", type: "boolean", role: "switch.enable", ...RW },
      info?.bedtimeEnabled ?? null
    );
    await this.writeState(
      `${sBase}.schoolTimeEnabled`,
      { name: "School time switched on (also for today)", type: "boolean", role: "switch.enable", ...RW },
      info?.schoolTimeEnabled ?? null
    );
    await this.writeState(
      `${sBase}.downtimeUnlimitedApps`,
      {
        name: "Allow apps with unlimited time during downtime",
        type: "boolean",
        role: "switch.enable",
        ...RW
      },
      info?.downtimeUnlimitedApps ?? null
    );
  }
  async updateRareSettings(base, cache) {
    const childId = cache.child.id;
    const contacts = await this.optional("trustedcontacts", () => this.api.getTrustedContacts(childId));
    if (contacts !== void 0) {
      await this.writeState(
        `${base}.settings.contactRestriction`,
        {
          name: "Who may call and text",
          type: "number",
          role: "level",
          states: CONTACT_LEVELS,
          ...RW
        },
        (0, import_parse.parseContactRestriction)(contacts) ?? null
      );
    }
    const websites = await this.optional("websites", () => this.api.getWebsites(childId));
    if (websites !== void 0) {
      const lists = (0, import_parse.parseWebsites)(websites, import_payloads.WEB_FILTER_READ_NAMES);
      cache.websites = lists;
      const wBase = `${base}.web`;
      await this.ensureObject(wBase, "channel", "Chrome and web");
      await this.writeState(
        `${wBase}.filter`,
        { name: "Web filter", type: "string", role: "text", states: WEB_FILTER_STATES, ...RW },
        lists.filterLevel
      );
      await this.writeState(
        `${wBase}.approved`,
        { name: "Approved sites", type: "string", role: "json", ...RO },
        JSON.stringify(lists.approved)
      );
      await this.writeState(
        `${wBase}.blocked`,
        { name: "Blocked sites", type: "string", role: "json", ...RO },
        JSON.stringify(lists.blocked)
      );
      for (const [id, what] of [
        ["allowSite", "Allow sites (write e.g. example.com, several comma separated)"],
        ["blockSite", "Block sites (write e.g. example.com, several comma separated)"],
        ["removeSite", "Remove sites from the lists (several comma separated)"],
        [
          "syncSiteList",
          "Keep the blocked list in step with a list (https URL or domains; empty = stop and remove its entries)"
        ]
      ]) {
        await this.writeState(
          `${wBase}.${id}`,
          { name: what, type: "string", role: "text", ...RW },
          id === "syncSiteList" ? this.stored.siteSync[childId]?.source ?? "" : ""
        );
      }
      await this.setStatesList(
        `${wBase}.removeSite`,
        Object.fromEntries([
          ...lists.approved.map((site) => [site, `${site} (allowed)`]),
          ...lists.blocked.map((site) => [site, `${site} (blocked)`])
        ])
      );
      const sync = this.stored.siteSync[childId];
      await this.writeState(
        `${wBase}.syncedSites`,
        { name: "Blocked sites added by the site list sync", type: "string", role: "json", ...RO },
        JSON.stringify(sync?.pushed ?? [])
      );
    }
    const play = await this.optional(
      "Google Play settings",
      () => this.api.getSettingResources(
        childId,
        [
          ["2", null],
          ["7", null]
        ],
        "playSettings"
      )
    );
    if (play !== void 0) {
      const pBase = `${base}.play`;
      await this.ensureObject(pBase, "channel", "Google Play");
      const approval = (0, import_parse.parseSettingChoice)(play, "7");
      if (approval) {
        await this.writeSelect(
          `${pBase}.approval`,
          "Purchase and download approval",
          approval.options,
          approval.value
        );
      }
      const category = (0, import_parse.parsePlayCategory)(play);
      cache.playCategory = category;
      for (const other of (0, import_parse.parsePlayCategories)(play).filter((c) => c !== category)) {
        const key = other.replace(this.FORBIDDEN_CHARS, "_").replace(/[^A-Za-z0-9]+/g, "");
        const data = await this.optional(
          `Google Play rating ${other}`,
          () => this.api.getSettingResources(childId, [["13", other]], "playRating")
        );
        const choice = data === void 0 ? void 0 : (0, import_parse.parseSettingChoice)(data, "13");
        if (choice && key) {
          await this.writeState(
            `${pBase}.rating${key}`,
            { name: `Rating ${other}`, type: "string", role: "text", states: choice.options, ...RO },
            void 0
          );
          await this.setStateChangedAsync(`${pBase}.rating${key}`, choice.value, true);
          await this.writeState(
            `${pBase}.rating${key}Label`,
            { name: `Rating ${other} (label)`, type: "string", role: "text", ...RO },
            choice.options[choice.value] ?? choice.value
          );
        }
      }
      if (category) {
        const ratingData = await this.optional(
          "Google Play rating",
          () => this.api.getSettingResources(childId, [["13", category]], "playRating")
        );
        const rating = ratingData === void 0 ? void 0 : (0, import_parse.parseSettingChoice)(ratingData, "13");
        if (rating) {
          await this.writeSelect(
            `${pBase}.appsRating`,
            "Apps and games rating",
            rating.options,
            rating.value
          );
        }
      }
    }
  }
  /**
   * A writable select whose options come from Google.
   *
   * @param id - state id
   * @param name - name
   * @param options - value to label
   * @param value - selected value
   */
  async writeSelect(id, name, options, value) {
    await this.writeState(id, { name, type: "string", role: "text", states: options, ...RW }, void 0);
    await this.setStatesList(id, options);
    await this.setStateChangedAsync(id, value, true);
  }
  async updateApps(base, child, apps, usage, now, deviceList) {
    const sBase = `${base}.appSummary`;
    await this.ensureObject(sBase, "channel", "Apps overview");
    const summary = (list) => JSON.stringify(
      list.map((a) => ({
        app: a.packageName,
        name: a.title,
        blocked: a.blocked,
        alwaysAllowed: a.alwaysAllowed,
        limitMinutes: a.limitMinutes ?? null,
        installed: a.installTime || null,
        source: a.appSource,
        icon: a.iconUrl
      }))
    );
    const groups = [
      ["count", "all", "apps", apps],
      ["blockedCount", "blocked", "blocked apps", apps.filter((a) => a.blocked)],
      ["alwaysAllowedCount", "alwaysAllowed", "always allowed apps", apps.filter((a) => a.alwaysAllowed)],
      ["limitedCount", "limited", "apps with an own limit", apps.filter((a) => a.limitMinutes !== void 0)],
      // HA apps_without_limits: not blocked, no limit and no always allowed setting
      [
        "withoutLimitsCount",
        "withoutLimits",
        "apps without limits",
        apps.filter((a) => !a.blocked && !a.hasUsageLimit && !a.hasAlwaysAllowedInfo)
      ],
      [
        "sideloadedCount",
        "sideloaded",
        "apps not from Google Play",
        apps.filter((a) => a.appSource && a.appSource !== "googlePlay")
      ]
    ];
    for (const [countId, listId, what, list] of groups) {
      await this.writeState(
        `${sBase}.${countId}`,
        { name: `Number of ${what}`, type: "number", role: "value", ...RO },
        list.length
      );
      await this.writeState(
        `${sBase}.${listId}`,
        { name: `List of ${what}`, type: "string", role: "json", ...RO },
        summary(list)
      );
    }
    const byInstall = apps.filter((a) => a.installTime > 0).sort((a, b) => b.installTime - a.installTime);
    const paused = this.stored.paused[child.id] ?? {};
    await this.setStatesList(`${base}.resumeApps`, {
      "": "All paused apps",
      ...Object.fromEntries(
        Object.keys(paused).map((pkg) => [pkg, apps.find((a) => a.packageName === pkg)?.title ?? pkg])
      )
    });
    await this.writeState(
      `${sBase}.paused`,
      { name: "Apps paused by the adapter (setting before the pause)", type: "string", role: "json", ...RO },
      JSON.stringify(paused)
    );
    await this.writeState(
      `${sBase}.lastInstalled`,
      { name: "Newest app", type: "string", role: "text", ...RO },
      byInstall[0]?.title ?? ""
    );
    await this.writeState(
      `${sBase}.lastInstalledTime`,
      { name: "Install time of the newest app", type: "number", role: "value.time", ...RO },
      byInstall[0]?.installTime ?? null
    );
    await this.writeState(
      `${sBase}.installedLast7Days`,
      { name: "Apps installed in the last 7 days", type: "string", role: "json", ...RO },
      JSON.stringify(
        byInstall.filter((a) => now.getTime() - a.installTime <= 7 * DAY_MS).map((a) => ({ app: a.packageName, name: a.title, installed: a.installTime }))
      )
    );
    await this.ensureObject(`${base}.apps`, "folder", "Apps");
    const allocator = this.allocator(this.appIds, child.id);
    const current = /* @__PURE__ */ new Set();
    for (const app of apps) {
      const aKey = allocator.allocate(app.packageName, app.packageName, this.FORBIDDEN_CHARS);
      current.add(app.packageName);
      const aBase = `${base}.apps.${aKey}`;
      await this.ensureObject(aBase, "channel", app.title, { packageName: app.packageName });
      await this.writeState(`${aBase}.name`, { name: "Name", type: "string", role: "text", ...RO }, app.title);
      await this.writeState(
        `${aBase}.blocked`,
        { name: "Blocked", type: "boolean", role: "switch", ...RW },
        app.blocked
      );
      await this.writeState(
        `${aBase}.alwaysAllowed`,
        { name: "Always allowed", type: "boolean", role: "switch", ...RW },
        app.alwaysAllowed
      );
      await this.writeState(
        `${aBase}.dailyLimit`,
        {
          name: "Own daily limit (-1 = none)",
          type: "number",
          role: "level",
          unit: "min",
          min: -1,
          max: 1440,
          ...RW
        },
        app.limitMinutes ?? -1
      );
      await this.writeState(
        `${aBase}.devices`,
        { name: "Installed on", type: "string", role: "text", ...RO },
        [...new Set(app.deviceIds)].map((id) => deviceList.find((d) => d.id === id)?.name ?? id).sort().join(", ")
      );
      await this.writeState(
        `${aBase}.source`,
        { name: "Source (googlePlay, unknownAppSource)", type: "string", role: "text", ...RO },
        app.appSource
      );
      await this.writeState(
        `${aBase}.sideloaded`,
        { name: "Not installed from Google Play", type: "boolean", role: "indicator", ...RO },
        !!app.appSource && app.appSource !== "googlePlay"
      );
      await this.writeState(
        `${aBase}.icon`,
        { name: "Icon", type: "string", role: "url.icon", ...RO },
        app.iconUrl
      );
      await this.writeState(
        `${aBase}.installTime`,
        { name: "Install time (empty = unknown)", type: "number", role: "value.time", ...RO },
        app.installTime || null
      );
      await this.writeState(
        `${aBase}.paused`,
        { name: "Paused (1-minute limit; write false to resume)", type: "boolean", role: "switch", ...RW },
        app.packageName in paused
      );
      await this.writeState(
        `${aBase}.usageToday`,
        { name: "Used today", type: "number", role: "value", unit: "min", ...RO },
        Math.round((usage[app.packageName] ?? 0) / 60)
      );
    }
    const goneApps = this.missing(`apps|${child.id}`).observe(
      [...allocator.entries()].map(([pkg]) => pkg),
      current,
      apps.length > 0
    );
    if (goneApps.length) {
      for (const [pkg, aKey] of allocator.entries()) {
        if (goneApps.includes(pkg)) {
          this.log.debug(`App ${pkg} of ${child.name} is gone, deleting its states.`);
          if (await this.deleteUnlessUsed(`${base}.apps.${aKey}`, true)) {
            this.forget(`${base}.apps.${aKey}`);
            allocator.remove(pkg);
          }
        }
      }
    }
  }
  async updateNotifications() {
    this.notificationsReadAt = Date.now();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const data = await this.optional("notificationElements", () => this.api.getNotifications(timeZone));
    if (data === void 0) {
      return;
    }
    await this.updateRequests((0, import_parse.parseRequests)(data));
    const notifications = (0, import_parse.parseNotifications)(data).map((n) => ({
      ...n,
      child: this.children.find((c) => c.id === n.childId)?.name ?? ""
    }));
    await this.ensureObject("notifications", "channel", "Notifications of the parent account");
    await this.writeState(
      "notifications.json",
      { name: "Notifications (newest first)", type: "string", role: "json", ...RO },
      JSON.stringify(notifications)
    );
    const latest = notifications[0];
    const previous = await this.getStateAsync("notifications.latestId");
    await this.writeState(
      "notifications.latestId",
      { name: "Id of the latest notification", type: "string", role: "text", ...RO },
      latest?.id ?? ""
    );
    await this.writeState(
      "notifications.latestType",
      { name: "Type code of the latest notification", type: "number", role: "value", ...RO },
      latest?.typeCode ?? null
    );
    await this.writeState(
      "notifications.newNotification",
      { name: "New notification (written once per new notification)", type: "string", role: "json", ...RO },
      void 0
    );
    if (latest?.id && previous?.val && previous.val !== latest.id) {
      const known = notifications.findIndex((n) => n.id === previous.val);
      for (const n of (known < 0 ? [latest] : notifications.slice(0, known)).reverse()) {
        await this.setStateAsync("notifications.newNotification", JSON.stringify(n), true);
      }
    }
    await this.writeState(
      "notifications.latest",
      { name: "Latest notification", type: "string", role: "text", ...RO },
      latest ? `${latest.title}${latest.text ? `: ${latest.text}` : ""}` : ""
    );
    await this.writeState(
      "notifications.latestTime",
      { name: "Time of the latest notification", type: "number", role: "value.time", ...RO },
      latest?.time ?? null
    );
  }
  /**
   * Write the open requests of every child (requests.json, requests.count) and keep them for the commands.
   *
   * @param requests - open requests of all children
   */
  async updateRequests(requests) {
    this.requests.clear();
    for (const request of requests) {
      const list = this.requests.get(request.childId) ?? [];
      list.push(request);
      this.requests.set(request.childId, list);
    }
    for (const child of this.children) {
      await this.writeRequests(child);
    }
  }
  async writeRequests(child) {
    const base = `${this.childBase(child)}.requests`;
    const list = this.requests.get(child.id) ?? [];
    await this.ensureObject(base, "folder", "Requests of the child (e.g. approve an app)");
    await this.writeState(
      `${base}.json`,
      { name: "Open requests (newest first)", type: "string", role: "json", ...RO },
      JSON.stringify(
        list.map((r) => ({
          id: r.elementId,
          approvalId: r.approvalId,
          canAnswer: !!r.approvalId,
          name: r.name,
          detail: r.detail,
          title: r.title,
          icon: r.icon,
          time: r.time,
          expires: r.expires ?? null
        }))
      )
    );
    await this.writeState(
      `${base}.count`,
      { name: "Number of open requests", type: "number", role: "value", ...RO },
      list.length
    );
    for (const [cmd, label] of [
      ["approve", "Approve a request (write its id from requests.json)"],
      ["deny", "Deny a request (write its id from requests.json)"]
    ]) {
      await this.writeState(
        `${base}.${cmd}`,
        { name: label, type: "string", role: "text", read: true, write: true, def: "" },
        ""
      );
      await this.setStatesList(
        `${base}.${cmd}`,
        Object.fromEntries(list.filter((r) => r.approvalId).map((r) => [r.elementId, r.name || r.title]))
      );
    }
    const slots = [...list].sort((a, b) => a.time - b.time);
    this.requestSlots.set(child.id, slots);
    for (const [index, r] of slots.entries()) {
      const slot = `${base}.${index + 1}`;
      await this.ensureObject(slot, "channel", `Request ${index + 1}`);
      await this.writeState(
        `${slot}.id`,
        { name: "Id of the request", type: "string", role: "text", ...RO },
        r.elementId
      );
      await this.writeState(
        `${slot}.name`,
        { name: "What the child asks for", type: "string", role: "text", ...RO },
        r.name
      );
      await this.writeState(
        `${slot}.detail`,
        { name: "Details (e.g. App \u2022 Free)", type: "string", role: "text", ...RO },
        r.detail
      );
      await this.writeState(
        `${slot}.title`,
        { name: "Text of Google", type: "string", role: "text", ...RO },
        r.title
      );
      await this.writeState(`${slot}.icon`, { name: "Icon", type: "string", role: "url.icon", ...RO }, r.icon);
      await this.writeState(
        `${slot}.time`,
        { name: "Time of the request", type: "number", role: "value.time", ...RO },
        r.time
      );
      await this.writeState(
        `${slot}.expires`,
        { name: "Google drops the request at", type: "number", role: "value.time", ...RO },
        r.expires ?? null
      );
      await this.writeState(
        `${slot}.canAnswer`,
        { name: "Can be answered here", type: "boolean", role: "indicator", ...RO },
        !!r.approvalId
      );
      for (const [cmd, label] of [
        ["approve", "Approve this request"],
        ["deny", "Deny this request"]
      ]) {
        await this.writeState(
          `${slot}.${cmd}`,
          { name: label, type: "boolean", role: "button", read: false, write: true },
          void 0
        );
      }
    }
    const view = await this.getObjectViewAsync("system", "channel", {
      startkey: `${this.namespace}.${base}.`,
      endkey: `${this.namespace}.${base}.\u9999`
    });
    for (const row of view.rows) {
      const key = row.id.slice(this.namespace.length + base.length + 2);
      if (/^\d+$/.test(key) && Number(key) > slots.length) {
        if (!await this.deleteUnlessUsed(`${base}.${key}`, true)) {
          continue;
        }
        for (const id of [...this.ensured]) {
          if (id === `${base}.${key}` || id.startsWith(`${base}.${key}.`)) {
            this.ensured.delete(id);
          }
        }
      }
    }
  }
  async updateLocation(child, refresh) {
    const base = `${this.childBase(child)}.location`;
    await this.ensureObject(base, "channel", "Location");
    await this.writeState(
      `${base}.refresh`,
      {
        name: "Request a fresh location from the device",
        type: "boolean",
        role: "button",
        read: false,
        write: true
      },
      void 0
    );
    const data = await this.api.getLocation(child.id, refresh);
    const location = data ? (0, import_parse.parseLocation)(data) : void 0;
    if (!location) {
      this.log.debug(`No location shared for ${child.name}.`);
      return;
    }
    await this.writeState(
      `${base}.latitude`,
      { name: "Latitude", type: "number", role: "value.gps.latitude", unit: "\xB0", ...RO },
      location.latitude
    );
    await this.writeState(
      `${base}.longitude`,
      { name: "Longitude", type: "number", role: "value.gps.longitude", unit: "\xB0", ...RO },
      location.longitude
    );
    await this.writeState(
      `${base}.position`,
      { name: "Position (latitude;longitude)", type: "string", role: "value.gps", ...RO },
      `${location.latitude};${location.longitude}`
    );
    await this.writeState(
      `${base}.accuracy`,
      { name: "Accuracy", type: "number", role: "value.gps.accuracy", unit: "m", ...RO },
      location.accuracy ?? null
    );
    await this.writeState(
      `${base}.timestamp`,
      { name: "Time of the location", type: "number", role: "value.time", ...RO },
      location.timestamp
    );
    await this.writeState(
      `${base}.address`,
      { name: "Address", type: "string", role: "text", ...RO },
      location.address
    );
    await this.writeState(
      `${base}.battery`,
      { name: "Battery of the locating device", type: "number", role: "value.battery", unit: "%", ...RO },
      location.battery ?? null
    );
    await this.writeState(
      `${base}.batteryState`,
      { name: "Battery state code of the locating device (raw)", type: "number", role: "value", ...RO },
      location.batteryState ?? null
    );
    await this.writeState(
      `${base}.placeName`,
      { name: "Saved place (empty = none)", type: "string", role: "text", ...RO },
      location.placeName
    );
    await this.writeState(
      `${base}.placeId`,
      { name: "Id of the saved place", type: "string", role: "text", ...RO },
      location.placeId
    );
    await this.writeState(
      `${base}.placeAddress`,
      { name: "Address of the saved place", type: "string", role: "text", ...RO },
      location.placeAddress
    );
    const sourceName = this.childDevices.get(child.id)?.find((d) => d.id === location.sourceDeviceId)?.name;
    await this.writeState(
      `${base}.sourceDevice`,
      { name: "Locating device", type: "string", role: "text", ...RO },
      sourceName ?? location.sourceDeviceId
    );
    await this.sendToPlaces(
      child,
      location.latitude,
      location.longitude,
      location.timestamp,
      location.sourceDeviceId
    );
  }
  /**
   * Send a location to places for every enabled mapping row of this child and the locating device.
   *
   * @param child - the child
   * @param latitude - latitude
   * @param longitude - longitude
   * @param timestamp - time of the fix (ms)
   * @param deviceId - device that provided the location
   */
  async sendToPlaces(child, latitude, longitude, timestamp, deviceId) {
    const instance = this.config.placesInstance;
    if (!instance) {
      return;
    }
    const rows = (Array.isArray(this.config.placesMapping) ? this.config.placesMapping : []).filter(
      (row) => row.enabled && row.child === child.id && (!row.device || row.device === deviceId)
    );
    for (const row of rows) {
      const user = (row.name || "").trim() || (0, import_ids.firstName)(child.name);
      const key = `${child.id}|${user}`;
      if (this.placesSent.get(key) === timestamp) {
        continue;
      }
      this.placesSent.set(key, timestamp);
      this.log.debug(`Sending the location of ${child.name} (device ${deviceId}) as "${user}" to ${instance}.`);
      try {
        await this.sendToAsync(instance, "send", { user, latitude, longitude, timestamp }, { timeout: 1e4 });
      } catch (e) {
        this.log.warn(`Could not send the location of ${user} to ${instance}: ${e.message}`);
      }
    }
  }
  async ensureObject(id, type, name, native = {}) {
    if (this.ensured.has(id)) {
      return;
    }
    const existing = await this.getObjectAsync(id);
    if (!existing) {
      await this.setObjectNotExistsAsync(id, { type, common: { name }, native: { ...native, sourceName: name } });
    } else if (existing.native?.sourceName !== name || Object.entries(native).some(([k, v]) => existing.native?.[k] !== v)) {
      await this.extendObjectAsync(id, {
        ...existing.native?.sourceName !== name ? { common: { name } } : {},
        native: { ...native, sourceName: name }
      });
    }
    this.ensured.add(id);
  }
  /**
   * Delete an object of the adapter (with its children), unless the user set up history or other custom settings
   * on it or below it: then it stays and a warning says so (once per object and start).
   *
   * @param id - object id without namespace
   * @param recursive - with the objects below
   * @returns true if it was deleted
   */
  async deleteUnlessUsed(id, recursive = false) {
    const own = await this.getObjectAsync(id).catch(() => null);
    const below = recursive ? Object.values(await this.getForeignObjectsAsync(`${this.namespace}.${id}.*`).catch(() => ({}))) : [];
    const used = [own, ...below].find((o) => {
      const custom = o?.common?.custom;
      return !!custom && Object.keys(custom).length > 0;
    });
    if (used) {
      if (!this.keptForCustom.has(id)) {
        this.keptForCustom.add(id);
        this.log.warn(
          `${id} is no longer sent by Google, but it is kept because ${used._id} has history or other custom settings. Delete it by hand when it is no longer needed.`
        );
      }
      return false;
    }
    await this.delObjectAsync(id, { recursive }).catch(() => void 0);
    return true;
  }
  /**
   * Bring a state that an older version created up to date: role, type, read, write, unit, min and max.
   * The name, custom settings and history of the user stay.
   *
   * @param id - state id
   * @param stored - common of the existing object
   * @param wanted - common the adapter writes now
   */
  async updateDefinition(id, stored, wanted) {
    const changes = {};
    for (const key of ["role", "type", "read", "write", "unit", "min", "max"]) {
      if (wanted[key] !== void 0 && stored[key] !== wanted[key]) {
        Object.assign(changes, { [key]: wanted[key] });
      }
    }
    if (Object.keys(changes).length) {
      this.log.debug(`Updating the definition of ${id}: ${JSON.stringify(changes)}`);
      await this.extendObjectAsync(id, { common: changes });
    }
  }
  /**
   * Replace the allowed values (common.states) of a command state, only when they changed.
   *
   * @param id - state id
   * @param states - value -> label
   */
  async setStatesList(id, states) {
    const key = JSON.stringify(states);
    if (this.statesLists.get(id) === key) {
      return;
    }
    await this.extendObjectAsync(id, { common: { states: null } });
    await this.extendObjectAsync(id, { common: { states: Object.keys(states).length ? states : { "": "-" } } });
    this.statesLists.set(id, key);
  }
  /**
   * Create the state once (or bring its definition up to date) and write the value if it changed.
   *
   * @param id - state id
   * @param common - common part of the object
   * @param value - value to write, undefined = only create the object
   */
  async writeState(id, common, value) {
    this.written.add(id);
    if (value === void 0 && common.write) {
      this.commandOnly.add(id);
    }
    if (!this.ensured.has(id)) {
      const existing = await this.getObjectAsync(id);
      if (!existing) {
        await this.setObjectNotExistsAsync(id, { type: "state", common, native: {} });
      } else {
        await this.updateDefinition(id, existing.common, common);
      }
      this.ensured.add(id);
    }
    if (value !== void 0) {
      await this.setStateChangedAsync(id, value, true);
    }
  }
  async storeRaw(endpoint, childId, data) {
    if (!this.config.rawData) {
      return;
    }
    const json = JSON.stringify(data);
    this.log.debug(`RAW ${endpoint}${childId ? ` (${childId})` : ""}: ${json}`);
    try {
      await this.ensureObject("raw", "folder", "Raw API answers (debug)");
      let id = `raw.${endpoint}`;
      if (childId) {
        const key = childId.replace(this.FORBIDDEN_CHARS, "_").replace(/[.\s]/g, "_");
        await this.ensureObject(
          `raw.${key}`,
          "channel",
          this.children.find((c) => c.id === childId)?.name ?? childId
        );
        id = `raw.${key}.${endpoint}`;
      }
      await this.writeState(id, { name: `Raw answer ${endpoint}`, type: "string", role: "json", ...RO }, json);
    } catch (e) {
      this.log.debug(`Could not store raw data: ${e.message}`);
    }
  }
  /**
   * Google id of a child, device or app, from native of its object (never from the object id).
   *
   * @param objectId - id of the device or channel (without namespace)
   * @param field - native field
   */
  async nativeId(objectId, field) {
    const obj = await this.getObjectAsync(objectId);
    const value = obj?.native?.[field];
    return typeof value === "string" ? value : "";
  }
  async onStateChange(id, state) {
    if (!state || state.ack) {
      return;
    }
    const local = id.slice(this.namespace.length + 1);
    try {
      if (local === "info.login") {
        this.log.info("New Google login requested.");
        await this.setState(local, true, true);
        if (await this.ensureLogin(true)) {
          await this.poll();
        }
        return;
      }
      if (!this.loggedIn) {
        this.log.warn(`Cannot execute ${local}: not logged in to Family Link.`);
        await this.confirmUnchanged(local, state);
        return;
      }
      const parts = local.split(".");
      if (parts[0] !== "children" || parts.length < 4) {
        return;
      }
      const childId = await this.nativeId(`children.${parts[1]}`, "childId");
      const cache = this.cache.get(childId);
      if (!childId || !cache) {
        this.log.warn(`Cannot execute ${local}: unknown child.`);
        await this.confirmUnchanged(local, state);
        return;
      }
      const confirmed = await this.runCommand(parts, childId, cache, state);
      if (confirmed === void 0) {
        await this.confirmUnchanged(local, state);
        return;
      }
      await this.setState(local, confirmed, true);
      if (parts[2] === "web" || parts[2] === "play" || parts[3] === "contactRestriction") {
        cache.settingsReadAt = 0;
      }
      this.schedulePoll(5e3);
    } catch (e) {
      if (e instanceof UnsupportedError) {
      } else if (e instanceof import_actions.ActionError) {
        this.log.warn(`${local}: ${e.message}`);
      } else {
        this.log.error(`Command ${local} failed: ${e.message}`);
      }
      await this.confirmUnchanged(local, state).catch(() => void 0);
      const parts = local.split(".");
      const childId = parts[0] === "children" ? await this.nativeId(`children.${parts[1]}`, "childId").catch(() => "") : "";
      const cache = childId ? this.cache.get(childId) : void 0;
      if (cache && (parts[2] === "web" || parts[2] === "play" || parts[3] === "contactRestriction")) {
        cache.settingsReadAt = 0;
      }
      this.schedulePoll(2e3);
    }
  }
  /**
   * Confirm a command that was not carried out. A pure command (button, write-only input) has no value to read
   * back, so it is confirmed as it is; a state with a value gets the real value at the next poll.
   *
   * @param local - state id without namespace
   * @param state - the command
   */
  async confirmUnchanged(local, state) {
    if (this.commandOnly.has(local)) {
      await this.setState(local, state.val, true);
    }
  }
  /**
   * Refuse a command the device does not support (logged once per device and command).
   *
   * @param cache - child cache
   * @param deviceId - device
   * @param what - command
   * @param caps - any of these capabilities
   */
  requireCapability(cache, deviceId, what, ...caps) {
    const device = cache.devices.find((d) => d.id === deviceId);
    if ((0, import_parse.deviceSupports)(device?.capabilities, ...caps)) {
      return;
    }
    const key = `${deviceId}|${what}`;
    if (!this.unsupportedLogged.has(key)) {
      this.unsupportedLogged.add(key);
      this.log.warn(
        `${device?.name ?? deviceId} does not support "${what}" (Google lists no ${caps.join(" or ")}).`
      );
    }
    throw new UnsupportedError();
  }
  /**
   * Devices of a child that take time limits (HA devices.time_limit_device_ids).
   *
   * @param cache - child cache
   */
  timeLimitDevices(cache) {
    return cache.devices.filter((d) => (0, import_parse.deviceSupports)(d.capabilities, ...import_parse.CAPS_TIME_LIMIT)).map((d) => d.id);
  }
  /**
   * Run a command. Returns the value to confirm with ack, undefined if the state is no command.
   *
   * @param parts - state id without namespace, split at the dots
   * @param childId - Google id of the child
   * @param cache - what the last poll found
   * @param state - the new state
   */
  async runCommand(parts, childId, cache, state) {
    const name = cache.child.name;
    const section = parts[2];
    const last = parts[parts.length - 1];
    const val = state.val;
    const bool = val === true || val === "true" || val === 1 || val === "1";
    const text = typeof val === "string" ? val : String(val ?? "");
    if (section === "requests" && (parts.length === 4 || parts.length === 5 && /^\d+$/.test(parts[3])) && (last === "approve" || last === "deny")) {
      const slot = parts.length === 5 ? Number(parts[3]) : 0;
      if (slot && !bool) {
        return void 0;
      }
      const id = text.trim();
      const request = slot ? (this.requestSlots.get(childId) ?? [])[slot - 1] : (this.requests.get(childId) ?? []).find((r) => r.elementId === id || r.approvalId === id);
      if (!request) {
        throw new import_actions.ActionError(
          slot ? `no open request number ${slot} of ${name}` : `no open request "${id}" of ${name}, see requests.json`
        );
      }
      if (!request.approvalId) {
        throw new import_actions.ActionError(`the request "${request.name}" of ${name} cannot be answered here`);
      }
      await this.api.answerRequest(request.elementId, request.approvalId, childId, last === "approve");
      this.log.info(`Request of ${name} for "${request.name}" ${last === "approve" ? "approved" : "denied"}.`);
      this.requests.set(
        childId,
        (this.requests.get(childId) ?? []).filter((r) => r !== request)
      );
      if (slot) {
        await this.setState(parts.join("."), true, true);
      }
      await this.writeRequests(cache.child);
      return slot ? void 0 : id;
    }
    if (section === "location" && last === "refresh") {
      const child = cache.child;
      await this.updateLocation(child, true);
      this.setTimeout(
        () => void this.updateLocation(child, false).catch(
          (e) => this.log.warn(`Location: ${e.message}`)
        ),
        3e4
      );
      return true;
    }
    if (parts.length === 3) {
      switch (section) {
        case "dailyLimitToday": {
          const minutes = Math.round(Number(val));
          const how = await this.actions.setTodayDailyLimit(childId, this.timeLimitDevices(cache), minutes);
          this.log.info(
            how === "override" ? `Daily limit of today set to ${minutes} min on all devices of ${name}.` : `Daily limit of ${name} is off: only today's weekly quota was set to ${minutes} min.`
          );
          return minutes;
        }
        case "blockDeviceForSchool": {
          const result = await this.actions.blockDeviceForSchool(childId);
          this.log.info(
            `School mode for ${name}: ${result.blocked} apps blocked, ${result.unblocked} unblocked, ${result.failed.length} failed.`
          );
          return val;
        }
        case "unblockAllApps": {
          const result = await this.actions.unblockAllApps(childId);
          this.log.info(`${result.unblocked} apps of ${name} unblocked, ${result.failed.length} failed.`);
          return val;
        }
        case "pauseApps":
        case "resumeApps": {
          const packages = splitList(text);
          await this.pauseOrResume(childId, name, section === "pauseApps", packages);
          return text;
        }
      }
      return void 0;
    }
    if (section === "today" && parts.length === 4 && (last === "setBedtime" || last === "setSchoolTime")) {
      const window = parseWindow(text);
      if (last === "setBedtime") {
        await this.actions.setBedtimeToday(childId, window[0], window[1]);
      } else {
        await this.actions.setSchoolTimeToday(childId, window[0], window[1]);
      }
      this.log.info(`${last === "setBedtime" ? "Bedtime" : "School time"} of ${name} for today: ${text}.`);
      return text;
    }
    if (section === "devices" && parts.length === 5) {
      const deviceId = await this.nativeId(parts.slice(0, 4).join("."), "deviceId");
      if (!deviceId) {
        throw new import_actions.ActionError("unknown device");
      }
      switch (last) {
        case "locked": {
          this.requireCapability(cache, deviceId, "lock", import_parse.CAP.onDemandLock);
          const bonusId = cache.limits.find((l) => l.deviceId === deviceId)?.bonusOverrideId;
          await this.actions.setLocked(childId, deviceId, bool, bonusId);
          this.log.info(
            `Device ${parts[3]} of ${name} ${bool ? `locked${bonusId ? " (running bonus cancelled)" : ""}` : "unlocked"}.`
          );
          return bool;
        }
        case "addBonus": {
          this.requireCapability(cache, deviceId, "time bonus", ...import_parse.CAPS_BONUS);
          const minutes = Math.round(Number(val));
          if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) {
            await this.setState(parts.join("."), 0, true);
            throw new import_actions.ActionError(`Invalid time bonus "${String(val)}", use 1 to 1440 minutes.`);
          }
          const seen = await this.actions.addBonus(childId, deviceId, minutes);
          if (seen) {
            this.log.info(`Time bonus of ${minutes} min granted to ${name} on ${parts[3]}.`);
            await this.setStateChangedAsync(`${parts.slice(0, 4).join(".")}.bonusRemaining`, minutes, true);
          } else {
            this.log.warn(
              `Google accepted the time bonus for ${parts[3]} of ${name} but does not show it applied.`
            );
          }
          return minutes;
        }
        case "cancelBonus": {
          this.requireCapability(cache, deviceId, "time bonus", ...import_parse.CAPS_BONUS);
          const count = await this.actions.cancelBonus(childId, deviceId);
          this.log.info(`${count} time bonus(es) of ${name} on ${parts[3]} cancelled.`);
          await this.setStateChangedAsync(`${parts.slice(0, 4).join(".")}.bonusRemaining`, 0, true);
          return val;
        }
        case "ring":
          this.requireCapability(cache, deviceId, "ring", import_parse.CAP.ring);
          await this.actions.ring(childId, deviceId);
          this.log.info(`Device ${parts[3]} of ${name} is ringing.`);
          return val;
        case "dailyLimit": {
          this.requireCapability(cache, deviceId, "daily limit", ...import_parse.CAPS_TIME_LIMIT);
          const minutes = Math.round(Number(val));
          const how = await this.actions.setTodayDailyLimit(childId, [deviceId], minutes);
          this.log.info(
            how === "override" ? `Daily limit of today set to ${minutes} min for ${name} on ${parts[3]}.` : `Daily limit of ${name} is off: only today's weekly quota was set to ${minutes} min.`
          );
          return minutes;
        }
      }
      return void 0;
    }
    if (section === "settings" && parts.length === 4) {
      switch (last) {
        case "dailyLimitEnabled": {
          const deleted = await this.actions.setDailyLimitEnabled(childId, bool);
          this.log.info(
            `Daily limit of ${name} switched ${bool ? "on" : `off (${deleted} limit(s) of today removed)`}.`
          );
          return bool;
        }
        case "bedtimeEnabled":
          await this.actions.setBedtimeEnabled(childId, bool);
          this.log.info(`Bedtime of ${name} switched ${bool ? "on" : "off"} (weekly and today).`);
          return bool;
        case "schoolTimeEnabled":
          await this.actions.setSchoolTimeEnabled(childId, bool);
          this.log.info(`School time of ${name} switched ${bool ? "on" : "off"} (weekly and today).`);
          return bool;
        case "downtimeUnlimitedApps":
          await this.actions.setDowntimeUnlimitedApps(childId, bool);
          this.log.info(`Apps with unlimited time ${bool ? "allowed" : "blocked"} in downtime for ${name}.`);
          return bool;
        case "contactRestriction": {
          const level = Math.round(Number(val));
          await this.actions.setContactRestriction(childId, level);
          this.log.info(`Calls and texts of ${name}: ${CONTACT_LEVELS[level]}.`);
          return level;
        }
      }
      return void 0;
    }
    if (section === "schedule" && parts.length === 5) {
      const sub = parts[3];
      if (sub === "dailyLimit") {
        const day2 = import_schedule.DAY_NAMES.indexOf(last);
        if (day2 < 1) {
          return void 0;
        }
        const minutes = Math.round(Number(val));
        await this.actions.setWeeklyDailyLimit(childId, day2, minutes, this.timeLimitDevices(cache));
        this.log.info(`Weekly daily limit of ${name} on ${last} set to ${minutes} min.`);
        return minutes;
      }
      const match = /^([a-z]+)(Start|End|Enabled|Windows)$/.exec(last);
      const day = match ? import_schedule.DAY_NAMES.indexOf(match[1]) : -1;
      if (sub !== "bedtime" && sub !== "schoolTime" || !match || day < 1) {
        return void 0;
      }
      const what = sub === "bedtime" ? "Bedtime" : "School time";
      if (match[2] === "Enabled") {
        if (sub === "bedtime") {
          await this.actions.setBedtimeDayEnabled(childId, day, bool);
        } else {
          await this.actions.setSchoolTimeDayEnabled(childId, day, bool);
        }
        this.log.info(`${what} of ${name} on ${match[1]} switched ${bool ? "on" : "off"}.`);
        return bool;
      }
      if (match[2] === "Windows") {
        if (sub !== "schoolTime") {
          return void 0;
        }
        const windows = splitList(text).map(parseWindow);
        await this.actions.setSchoolTimeWindows(childId, day, windows);
        const confirmed = windows.map(([s, e]) => `${(0, import_schedule.formatHm)(s)}-${(0, import_schedule.formatHm)(e)}`).join(",");
        this.log.info(`School time of ${name} on ${match[1]}: ${confirmed}.`);
        return confirmed;
      }
      const hm = (0, import_schedule.parseHm)(val);
      if (!hm) {
        throw new import_actions.ActionError(`Invalid time "${String(val)}", use HH:MM`);
      }
      const bound = match[2] === "Start" ? "start" : "end";
      if (sub === "bedtime") {
        await this.actions.setWeeklyBedtime(childId, day, bound, hm);
      } else {
        await this.actions.setWeeklySchoolTime(childId, day, bound, hm);
      }
      const written = sub === "bedtime" && bound === "start" && hm[0] === 0 && hm[1] === 0 ? [23, 59] : hm;
      this.log.info(`${what} of ${name}: ${last} = ${(0, import_schedule.formatHm)(written)}.`);
      return (0, import_schedule.formatHm)(written);
    }
    if (section === "apps" && parts.length === 5) {
      const packageName = await this.nativeId(parts.slice(0, 4).join("."), "packageName");
      if (!packageName) {
        throw new import_actions.ActionError("unknown app");
      }
      switch (last) {
        case "blocked":
          await this.actions.setAppBlocked(childId, packageName, bool);
          this.log.info(`App ${packageName} of ${name} ${bool ? "blocked" : "unblocked"}.`);
          return bool;
        case "alwaysAllowed":
          await this.actions.setAppAlwaysAllowed(childId, packageName, bool);
          this.log.info(
            `App ${packageName} of ${name} ${bool ? "always allowed" : "no longer always allowed"}.`
          );
          return bool;
        case "paused":
          await this.pauseOrResume(childId, name, bool, [packageName]);
          return packageName in (this.stored.paused[childId] ?? {});
        case "dailyLimit": {
          const minutes = val === null || val === "" ? -1 : Math.round(Number(val));
          await this.actions.setAppLimit(childId, packageName, minutes);
          this.log.info(
            `App ${packageName} of ${name}: ${minutes >= 0 ? `limit ${minutes} min` : "no own limit"}.`
          );
          return minutes >= 0 ? minutes : -1;
        }
      }
      return void 0;
    }
    if (section === "web" && parts.length === 4) {
      switch (last) {
        case "filter":
          await this.actions.setWebFilter(childId, text);
          this.log.info(`Web filter of ${name} set to ${text}.`);
          return text;
        case "allowSite":
        case "blockSite":
          await this.actions.addSites(childId, last === "allowSite" ? "allow" : "block", splitList(text));
          this.log.info(`Sites of ${name} ${last === "allowSite" ? "allowed" : "blocked"}: ${text}.`);
          return text;
        case "removeSite": {
          const result = await this.actions.removeSites(childId, splitList(text));
          this.log.info(
            `Sites of ${name} removed: ${result.removed.join(", ") || "none"}${result.notListed.length ? `; not listed: ${result.notListed.join(", ")}` : ""}.`
          );
          return text;
        }
        case "syncSiteList":
          await this.syncSites(childId, name, text.trim());
          return text;
      }
      return void 0;
    }
    if (section === "play" && parts.length === 4 && (last === "approval" || last === "appsRating")) {
      await this.actions.setPlaySetting(childId, last, text, cache.playCategory);
      this.log.info(`Google Play ${last} of ${name} set to ${text}.`);
      return text;
    }
    return void 0;
  }
  /**
   * Pause or resume apps (HA pause_app / resume_app) and keep the saved settings.
   *
   * @param childId - child
   * @param name - child name for the log
   * @param pause - pause, else resume
   * @param packages - package names (resume: empty = all)
   */
  async pauseOrResume(childId, name, pause, packages) {
    const saved = this.stored.paused[childId] ??= {};
    try {
      if (pause) {
        if (!packages.length) {
          throw new import_actions.ActionError("No app given");
        }
        const result = await this.actions.pauseApps(childId, packages, saved);
        this.log.info(
          `Apps of ${name} paused: ${result.paused.join(", ") || "none"}${result.skipped.length ? `; blocked, left alone: ${result.skipped.join(", ")}` : ""}.`
        );
      } else {
        const result = await this.actions.resumeApps(childId, packages, saved);
        this.log.info(
          `Apps of ${name} resumed: ${result.resumed.join(", ") || "none"}${result.kept.length ? `; changed since the pause, kept: ${result.kept.join(", ")}` : ""}${result.skipped.length ? `; blocked, still paused: ${result.skipped.join(", ")}` : ""}.`
        );
      }
    } finally {
      if (!Object.keys(saved).length) {
        delete this.stored.paused[childId];
      }
      await this.saveStored();
    }
  }
  /**
   * Site list sync (HA sync_site_list): an https URL is downloaded (no redirects, at most 1 MiB), anything else
   * is taken as the list itself; an empty value stops the sync and removes what it added.
   *
   * @param childId - child
   * @param name - child name for the log
   * @param source - URL, list or empty
   */
  async syncSites(childId, name, source) {
    const entry = this.stored.siteSync[childId] ?? { source: "", pushed: [] };
    const pushed = new Set(entry.pushed);
    try {
      if (!source) {
        const removed = await this.actions.stopSiteListSync(childId, pushed);
        delete this.stored.siteSync[childId];
        this.log.info(`Site list sync of ${name} stopped: ${removed} entries removed.`);
        return;
      }
      if (entry.source && entry.source !== source && pushed.size) {
        throw new import_actions.ActionError("Another site list is synced: write an empty value first to stop it");
      }
      let text = source;
      if (/^[a-z]+:\/\//i.test(source)) {
        text = await downloadSiteList(source);
      } else {
        text = source.replace(/[,;]/g, "\n");
      }
      const result = await this.actions.syncSiteList(childId, text, pushed);
      this.stored.siteSync[childId] = { source, pushed: [...pushed].sort() };
      this.log.info(
        `Site list sync of ${name}: ${result.domains} domains, added ${result.added}, removed ${result.removed}, skipped ${result.skipped} approved, ignored ${result.ignored}.`
      );
    } finally {
      if (this.stored.siteSync[childId]) {
        this.stored.siteSync[childId].pushed = [...pushed].sort();
      }
      await this.saveStored();
    }
  }
  /**
   * Lists for the settings page (selectSendTo) and the help for AI agents.
   *
   * @param obj - the message
   */
  onMessage(obj) {
    if (!obj?.command || !obj.callback) {
      return;
    }
    const reply = (result) => {
      this.sendTo(obj.from, obj.command, result, obj.callback);
    };
    switch (obj.command) {
      case "getChildren":
        reply(this.children.map((c) => ({ label: c.name, value: c.id })));
        break;
      case "getDevices": {
        let message = obj.message;
        if (typeof message === "string") {
          try {
            message = JSON.parse(message);
          } catch {
            message = { child: message };
          }
        }
        const requested = message?.child;
        const childFilter = typeof requested === "string" ? requested : "";
        const list = [
          { label: ANY_DEVICE[this.systemLanguage], value: "" }
        ];
        if (childFilter) {
          for (const device of this.childDevices.get(childFilter) ?? []) {
            list.push({ label: device.name, value: device.id });
          }
        } else {
          for (const child of this.children) {
            for (const device of this.childDevices.get(child.id) ?? []) {
              list.push({ label: `${child.name}: ${device.name}`, value: device.id });
            }
          }
        }
        reply(list);
        break;
      }
      case "getChildFolders":
        reply(
          [...this.childIds.entries()].map(([childId, key]) => ({
            label: this.children.find((c) => c.id === childId)?.name ?? key,
            value: `${this.namespace}.children.${key}`
          }))
        );
        break;
      case "help":
        reply({ help: import_help.HELP, commands: import_help.COMMANDS });
        break;
      case "getHealth": {
        const places = this.config.placesInstance;
        const rows = (this.config.placesMapping ?? []).filter((r) => r.enabled).length;
        const check = places ? this.getForeignObjectAsync(`system.adapter.${places}`).then((o) => !!o) : Promise.resolve(false);
        check.catch(() => true).then(
          (placesExists) => reply(
            (0, import_health.healthFindings)({
              hasAccount: !!this.config.googleUsername,
              failedLogins: this.failedLogins,
              loggedIn: this.loggedIn,
              polled: this.polledOnce,
              browserMissing: this.session.browserMissing,
              children: this.children.length,
              placesInstance: places,
              placesRows: this.config.location ? rows : 0,
              placesExists
            })
          )
        ).catch(() => reply([]));
        break;
      }
      default:
        reply({ error: `Unknown command ${obj.command}` });
    }
  }
  onUnload(callback) {
    this.unloading = true;
    if (this.pollTimer) {
      this.clearTimeout(this.pollTimer);
      this.pollTimer = void 0;
    }
    const stopped = Promise.all([
      this.setState("info.connection", false, true).catch(() => void 0),
      this.session?.stop().catch(() => void 0)
    ]);
    const limit = new Promise((resolve) => {
      this.unloadTimer = globalThis.setTimeout(resolve, 2e3);
    });
    void Promise.race([stopped, limit]).finally(() => {
      globalThis.clearTimeout(this.unloadTimer);
      callback();
    });
  }
}
class UnsupportedError extends Error {
}
function splitList(text) {
  return text.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
}
function parseWindow(text) {
  const [a, b] = text.split("-");
  const start = (0, import_schedule.parseHm)(a?.trim());
  const end = (0, import_schedule.parseHm)(b?.trim());
  if (!start || !end) {
    throw new import_actions.ActionError(`Invalid window "${text}", use HH:MM-HH:MM`);
  }
  return [start, end];
}
const MAX_LIST_BYTES = 1024 * 1024;
async function downloadSiteList(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new import_actions.ActionError(`Invalid URL "${url}"`);
  }
  if (parsed.protocol !== "https:") {
    throw new import_actions.ActionError("The site list URL must start with https://");
  }
  let response;
  try {
    response = await fetch(parsed, { redirect: "manual", signal: AbortSignal.timeout(6e4) });
  } catch (e) {
    throw new import_actions.ActionError(`Could not download the site list: ${e.message}`);
  }
  if (response.status >= 300 && response.status < 400) {
    throw new import_actions.ActionError("The site list URL redirects, use the final https:// address");
  }
  if (!response.ok) {
    throw new import_actions.ActionError(`Could not download the site list: HTTP ${response.status}`);
  }
  const declared = Number(response.headers.get("content-length"));
  if (declared > MAX_LIST_BYTES) {
    throw new import_actions.ActionError("The site list is larger than 1 MiB");
  }
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > MAX_LIST_BYTES) {
    throw new import_actions.ActionError("The site list is larger than 1 MiB");
  }
  return body.toString("utf8").replace(/^\uFEFF/, "");
}
if (require.main !== module) {
  module.exports = (options) => new Familylink(options);
} else {
  (() => new Familylink())();
}
//# sourceMappingURL=main.js.map
