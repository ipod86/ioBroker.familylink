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
var session_exports = {};
__export(session_exports, {
  GoogleSession: () => GoogleSession,
  LOGIN_SCREENSHOT_FILE: () => LOGIN_SCREENSHOT_FILE,
  isNetworkError: () => isNetworkError
});
module.exports = __toCommonJS(session_exports);
var import_puppeteer = __toESM(require("puppeteer"));
var import_promises = require("node:fs/promises");
var import_node_os = require("node:os");
var path = __toESM(require("node:path"));
const LOGIN_SCREENSHOT_FILE = "login/current.png";
const SESSION_FILE = "session.enc";
const LOGIN_URL = "https://accounts.google.com/ServiceLogin?hl=en&continue=https://familylink.google.com/";
const REQUIRED_COOKIE_NAMES = ["SID", "SAPISID"];
const SYSTEM_CHROMIUM = ["/usr/bin/chromium", "/usr/bin/chromium-browser"];
function isLoginPage(url) {
  try {
    return new URL(url).hostname === "accounts.google.com";
  } catch {
    return false;
  }
}
function isNetworkError(e) {
  let text = "";
  let current = e;
  for (let depth = 0; current instanceof Error && depth < 5; depth++) {
    text += ` ${current.message} ${current.code ?? ""}`;
    current = current.cause;
  }
  return /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ERR_CONNECTION_|ERR_ADDRESS_UNREACHABLE|ERR_TIMED_OUT|fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH/i.test(
    text
  );
}
class GoogleSession {
  /**
   * @param host - the adapter
   * @param dataDir - instance data directory (browser profile and cookie file)
   * @param isSessionWorking - checks the current cookies against the Family Link API
   */
  constructor(host, dataDir, isSessionWorking) {
    this.host = host;
    this.dataDir = dataDir;
    this.isSessionWorking = isSessionWorking;
  }
  host;
  dataDir;
  isSessionWorking;
  cookies = [];
  browser = null;
  /** Chrome for the login could not be found (for the system health). */
  browserMissing = false;
  /** Library of the system that Chrome could not load, empty = none (for the system health). */
  browserLibrary = "";
  stopped = false;
  get log() {
    return this.host.log;
  }
  /** true if user name and password are configured. */
  canLogin() {
    return !!this.host.config.googleUsername && !!this.host.config.googlePassword;
  }
  /** true if the cookies look like a logged in session. */
  isValid() {
    return REQUIRED_COOKIE_NAMES.every((name) => this.cookies.some((c) => c.name === name && c.value));
  }
  /** Load the stored cookies. */
  async load() {
    await (0, import_promises.mkdir)(this.browserDir(), { recursive: true });
    try {
      const encrypted = await (0, import_promises.readFile)(path.join(this.dataDir, SESSION_FILE), "utf8");
      const parsed = JSON.parse(this.host.decrypt(encrypted));
      if (Array.isArray(parsed)) {
        this.cookies = parsed;
        this.log.debug(`Loaded ${this.cookies.length} stored cookies.`);
      }
    } catch (e) {
      if (e.code !== "ENOENT") {
        this.log.warn(
          `Could not read the stored Google session, a new login is needed: ${e.message}`
        );
      }
      this.cookies = [];
    }
  }
  async store() {
    const plain = JSON.stringify(this.cookies.map((c) => ({ name: c.name, value: c.value, domain: c.domain })));
    await (0, import_promises.writeFile)(path.join(this.dataDir, SESSION_FILE), this.host.encrypt(plain), { mode: 384 });
  }
  /** Forget the session completely (cookies and browser profile). */
  async forget() {
    this.cookies = [];
    await this.cleanUp();
    await (0, import_promises.rm)(path.join(this.dataDir, SESSION_FILE), { force: true });
    await (0, import_promises.rm)(this.browserDir(), { recursive: true, force: true });
    await (0, import_promises.mkdir)(this.browserDir(), { recursive: true });
  }
  browserDir() {
    return path.join(this.dataDir, "browser");
  }
  /**
   * The Chrome to start: the path from the settings, on 32-bit ARM a Chromium of the system,
   * otherwise undefined (the Chrome that comes with puppeteer).
   */
  async chromePath() {
    const configured = (this.host.config.chromePath || "").trim();
    if (configured) {
      try {
        await (0, import_promises.access)(configured);
      } catch {
        this.log.error(
          `The Chrome "${configured}" from the instance settings does not exist. Check the path; the Chrome that comes with the adapter is used instead.`
        );
        return void 0;
      }
      return configured;
    }
    if ((0, import_node_os.arch)() === "arm") {
      for (const candidate of SYSTEM_CHROMIUM) {
        try {
          await (0, import_promises.access)(candidate);
          return candidate;
        } catch {
        }
      }
    }
    return void 0;
  }
  async startBrowser() {
    if (this.browser) {
      this.log.info("A login is already running.");
      return void 0;
    }
    const executablePath = await this.chromePath();
    try {
      this.browser = await import_puppeteer.default.launch({
        executablePath,
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-blink-features=AutomationControlled"],
        ignoreDefaultArgs: ["--enable-automation"],
        userDataDir: this.browserDir()
      });
      this.browserMissing = false;
      this.browserLibrary = "";
      const page = await this.browser.newPage();
      await page.evaluateOnNewDocument(() => {
        Object.defineProperty(navigator, "webdriver", { get: () => false });
      });
      const majorVersion = (await this.browser.version()).match(/Chrome\/(\d+)/)?.[1];
      if (majorVersion) {
        await page.setUserAgent({
          userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${majorVersion}.0.0.0 Safari/537.36`
        });
      }
      return page;
    } catch (e) {
      const message = e.message;
      this.log.error(`Could not start the browser for the Google login: ${message}`);
      await this.cleanUp();
      const missing = /Could not find Chrome|Browser was not found|ENOENT|Exec format error|Syntax error/i.test(
        message
      );
      this.browserMissing = missing;
      this.browserLibrary = /error while loading shared libraries: ([^\s:]+)/.exec(message)?.[1] ?? "";
      if (this.browserLibrary) {
        this.log.error(
          `Chrome cannot start because the library ${this.browserLibrary} of the system is missing (typical for Docker containers and minimal systems). Install the libraries Chrome needs with the package manager of the system, see the section Docker in the README.`
        );
      } else if (missing) {
        this.log.error(
          executablePath ? `The configured Chrome "${executablePath}" could not be started. Check the path in the instance settings.` : (0, import_node_os.arch)() === "arm" ? "Google offers no Chrome for 32-bit ARM. Install Chromium with the package manager of the system and, if it is not found automatically, enter its path in the instance settings." : "Chrome for the Google login is missing. It is installed together with the adapter: install the adapter again, or enter the path of a Chrome or Chromium of the system in the instance settings."
        );
      }
      return void 0;
    }
  }
  /**
   * Publish what the invisible browser shows (screenshot + text), so the user can answer a Google challenge
   * like "choose the number shown" on the phone.
   *
   * @param page - page to capture
   * @param reason - why the capture was made
   */
  async captureBrowserState(page, reason) {
    try {
      const screenshot = Buffer.from(await page.screenshot({ type: "png" }));
      await this.host.writeFileAsync(this.host.namespace, LOGIN_SCREENSHOT_FILE, screenshot);
      await this.host.setState(
        "info.loginScreenshot",
        `/files/${this.host.namespace}/${LOGIN_SCREENSHOT_FILE}?ts=${Date.now()}`,
        true
      );
    } catch (e) {
      this.log.warn(`Could not store the login screenshot: ${e.message}`);
    }
    try {
      const text = await page.evaluate(
        () => globalThis.document?.body?.innerText || ""
      );
      await this.host.setState(
        "info.loginPageText",
        `${reason}
${page.url()}

${text.trim().slice(0, 2e3)}`,
        true
      );
    } catch (e) {
      this.log.warn(`Could not read the login page text: ${e.message}`);
    }
  }
  async clearBrowserState() {
    await this.host.setState("info.loginPageText", "", true);
    await this.host.setState("info.loginScreenshot", "", true);
  }
  wait(ms) {
    return new Promise((resolve) => this.host.setTimeout(() => resolve(), ms));
  }
  async waitForLoginChallenge(page, timeoutSeconds) {
    this.log.warn(
      `Google wants an additional confirmation. See state info.loginPageText (for example the number to choose on your phone) and the screenshot in info.loginScreenshot. Waiting up to ${timeoutSeconds}s.`
    );
    const deadline = Date.now() + timeoutSeconds * 1e3;
    let poll = 0;
    while (Date.now() < deadline && !this.stopped) {
      if (!isLoginPage(page.url())) {
        this.log.info("Confirmation accepted, continuing the login.");
        return true;
      }
      if (poll % 3 === 0) {
        await this.captureBrowserState(page, "Google wants an additional confirmation");
      }
      poll++;
      await this.wait(5e3);
    }
    this.log.warn("The Google confirmation was not answered in time.");
    return !isLoginPage(page.url());
  }
  /**
   * Take the cookies from the browser and keep them if the Family Link API accepts them.
   *
   * @param page - page of the logged in browser
   */
  async takeCookiesFromPage(page) {
    const cookies = (await page.cookies("https://familylink.google.com", "https://www.google.com", "https://accounts.google.com")).filter((c) => c.domain.includes("google")).map((c) => ({ name: c.name, value: c.value, domain: c.domain }));
    const previous = this.cookies;
    this.cookies = cookies;
    if (!this.isValid() || !await this.isSessionWorking(cookies)) {
      this.log.debug(
        `The browser cookies (${cookies.length}) do not open Family Link, keeping the previous ones.`
      );
      this.cookies = previous;
      return false;
    }
    this.log.debug(`Got ${cookies.length} working cookies from the browser.`);
    await this.store();
    await this.clearBrowserState();
    return true;
  }
  /**
   * Refresh the cookies with the browser profile (no password needed while Google still knows the browser).
   *
   * @param withCookies - put the stored cookies into the browser first
   */
  async refreshWithBrowser(withCookies = false) {
    const page = await this.startBrowser();
    if (!page) {
      return false;
    }
    try {
      if (withCookies && this.cookies.length) {
        await this.browser.setCookie(
          ...this.cookies.map((c) => ({
            name: c.name,
            value: c.value,
            domain: c.domain,
            path: "/",
            secure: true
          }))
        );
      }
      await page.goto(LOGIN_URL, { waitUntil: "networkidle2", timeout: 6e4 });
      await this.wait(3e3);
      if (!isLoginPage(page.url())) {
        return await this.takeCookiesFromPage(page);
      }
      this.log.debug("The browser profile is not logged in.");
    } catch (e) {
      if (isNetworkError(e)) {
        this.log.info(`Could not reach Google (${e.message}), skipping the session refresh.`);
      } else {
        this.log.warn(`Session refresh with the browser failed: ${e.message}`);
      }
    } finally {
      await this.cleanUp();
    }
    return false;
  }
  /**
   * Get working cookies: browser refresh first, then a login with user name and password.
   *
   * @param forceLogin - skip the refresh and log in from scratch
   */
  async login(forceLogin = false) {
    if (!forceLogin) {
      if (await this.refreshWithBrowser()) {
        this.log.info("Google session refreshed with the browser.");
        return true;
      }
      if (this.isValid() && await this.refreshWithBrowser(true)) {
        this.log.info("Google session refreshed with the stored cookies.");
        return true;
      }
    }
    if (!this.canLogin()) {
      this.log.warn(
        "No working Google session and no user name/password configured. Please enter them in the instance settings."
      );
      return false;
    }
    const page = await this.startBrowser();
    if (!page) {
      return false;
    }
    const username = this.host.config.googleUsername;
    let step = "start";
    try {
      if (forceLogin) {
        step = "clear browser cookies";
        const cookies = await this.browser.cookies();
        if (cookies.length) {
          await this.browser.deleteCookie(...cookies);
        }
      }
      step = "open login page";
      this.log.info("Logging in to Google.");
      await page.goto(LOGIN_URL, { waitUntil: "networkidle2", timeout: 6e4 });
      await this.wait(3e3);
      if (isLoginPage(page.url())) {
        step = "enter user name";
        const userElement = await page.$(`[data-email="${username.replace(/"/g, "")}"]`);
        if (userElement) {
          await userElement.click();
        } else {
          await page.locator("#identifierId").fill(username);
          await page.locator("#identifierNext").click();
        }
        await page.waitForNetworkIdle({ idleTime: 2e3 }).catch(() => void 0);
        step = "enter password";
        await page.locator('input[type="password"]').fill(this.host.config.googlePassword);
        await page.locator("#passwordNext").click();
        await this.wait(4e3);
        if (isLoginPage(page.url())) {
          step = "confirmation";
          const timeout = Math.min(Math.max(Number(this.host.config.challengeTimeout ?? 120) || 0, 0), 900);
          let confirmed = false;
          if (timeout > 0) {
            confirmed = await this.waitForLoginChallenge(page, timeout);
          } else {
            await this.captureBrowserState(page, "Google wants an additional confirmation");
          }
          if (!confirmed) {
            this.log.error("The Google login was not confirmed, the previous session is kept.");
            return false;
          }
        }
      }
      step = "open Family Link";
      if (!page.url().startsWith("https://familylink.google.com")) {
        await page.goto("https://familylink.google.com/", { waitUntil: "networkidle2", timeout: 6e4 });
      }
      step = "read cookies";
      if (await this.takeCookiesFromPage(page)) {
        this.log.info("Google login successful.");
        return true;
      }
      await this.captureBrowserState(page, "Logged in, but Family Link does not answer");
      this.log.error(
        "Logged in to Google, but Family Link does not accept the session. Is this account a parent in Family Link? See info.loginPageText."
      );
    } catch (e) {
      if (isNetworkError(e)) {
        this.log.info(`Could not reach Google (${e.message}), trying the login again later.`);
        return false;
      }
      this.log.error(`Google login failed at step "${step}": ${e.message}`);
      await this.captureBrowserState(page, `Login failed at step: ${step}`).catch(() => void 0);
    } finally {
      await this.cleanUp();
    }
    if (!forceLogin) {
      this.log.info("Retrying the login from scratch.");
      return this.login(true);
    }
    return false;
  }
  /** Close the browser. */
  async cleanUp() {
    const browser = this.browser;
    this.browser = null;
    try {
      await browser?.close();
    } catch (e) {
      this.log.debug(`Error closing the browser: ${e.message}`);
    }
  }
  /** Stop waiting for confirmations and close the browser (unload). */
  async stop() {
    this.stopped = true;
    await this.cleanUp();
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GoogleSession,
  LOGIN_SCREENSHOT_FILE,
  isNetworkError
});
//# sourceMappingURL=session.js.map
