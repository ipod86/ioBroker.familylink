/**
 * Google login and cookie handling with an invisible Chrome (puppeteer).
 *
 * Based on src/lib/Cookie.ts of ioBroker.google-sharedlocations2 by Garfonso (MIT,
 * https://github.com/Garfonso/ioBroker.google-sharedlocations2), adapted for Family Link:
 * - the cookies are kept encrypted in the instance data directory instead of in states,
 * - the session is checked against the Family Link API instead of Google Maps.
 */
import puppeteer from 'puppeteer';
import type { Browser, Page } from 'puppeteer';
import { execFile } from 'node:child_process';
import { access, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { arch } from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import type { SessionCookie } from './api';

/** File name of the login screenshot inside the instance file storage. */
export const LOGIN_SCREENSHOT_FILE = 'login/current.png';
/** Name of the encrypted cookie file inside the instance data directory. */
const SESSION_FILE = 'session.enc';
const LOGIN_URL = 'https://accounts.google.com/ServiceLogin?hl=en&continue=https://familylink.google.com/';
/** Cookies a logged in Google session always has. */
const REQUIRED_COOKIE_NAMES = ['SID', 'SAPISID'];
/** Chromium of the system, tried on 32-bit ARM, where Google offers no Chrome build. */
const SYSTEM_CHROMIUM = ['/usr/bin/chromium', '/usr/bin/chromium-browser'];
const execFileAsync = promisify(execFile);

/** What the session helper needs from the adapter. */
export interface SessionHost {
	/** Logger of the adapter. */
	log: ioBroker.Logger;
	/** Namespace of the instance. */
	namespace: string;
	/** Instance configuration. */
	config: ioBroker.AdapterConfig;
	/** Write a state of the instance. */
	setState(id: string, value: ioBroker.StateValue, ack: boolean): ioBroker.SetStatePromise;
	/** Write a file to the ioBroker file storage. */
	writeFileAsync(adapter: string, file: string, data: Buffer | string): Promise<void>;
	/** Timer that is cleared on unload. */
	setTimeout: (cb: () => void, ms: number) => ioBroker.Timeout | undefined;
	/** Encrypt with the system secret. */
	encrypt(value: string): string;
	/** Decrypt with the system secret. */
	decrypt(value: string): string;
}

/**
 * true while the browser is on the Google login itself (not on a page that only names it in a parameter).
 *
 * @param url - current page url
 */
function isLoginPage(url: string): boolean {
	try {
		return new URL(url).hostname === 'accounts.google.com';
	} catch {
		return false;
	}
}

/**
 * Tells "no internet" apart from a problem with the login: such an error must not trigger a new login.
 *
 * @param e - the error to classify
 */
export function isNetworkError(e: unknown): boolean {
	let text = '';
	let current: unknown = e;
	for (let depth = 0; current instanceof Error && depth < 5; depth++) {
		text += ` ${current.message} ${(current as { code?: string }).code ?? ''}`;
		current = (current as { cause?: unknown }).cause;
	}
	return /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ERR_CONNECTION_|ERR_ADDRESS_UNREACHABLE|ERR_TIMED_OUT|fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH/i.test(
		text,
	);
}

/**
 * Keeps a Google session alive: loads and stores the cookies, refreshes them with the browser and logs in
 * with user name and password when needed.
 */
export class GoogleSession {
	cookies: SessionCookie[] = [];
	private browser: Browser | null = null;
	/** Chrome for the login could not be found (for the system health). */
	browserMissing = false;
	private browserInstallTried = false;
	private stopped = false;

	/**
	 * @param host - the adapter
	 * @param dataDir - instance data directory (browser profile and cookie file)
	 * @param isSessionWorking - checks the current cookies against the Family Link API
	 */
	constructor(
		private readonly host: SessionHost,
		private readonly dataDir: string,
		private readonly isSessionWorking: (cookies: SessionCookie[]) => Promise<boolean>,
	) {}

	private get log(): ioBroker.Logger {
		return this.host.log;
	}

	/** true if user name and password are configured. */
	canLogin(): boolean {
		return !!this.host.config.googleUsername && !!this.host.config.googlePassword;
	}

	/** true if the cookies look like a logged in session. */
	isValid(): boolean {
		return REQUIRED_COOKIE_NAMES.every(name => this.cookies.some(c => c.name === name && c.value));
	}

	/** Load the stored cookies. */
	async load(): Promise<void> {
		await mkdir(this.browserDir(), { recursive: true });
		try {
			const encrypted = await readFile(path.join(this.dataDir, SESSION_FILE), 'utf8');
			const parsed: unknown = JSON.parse(this.host.decrypt(encrypted));
			if (Array.isArray(parsed)) {
				this.cookies = parsed as SessionCookie[];
				this.log.debug(`Loaded ${this.cookies.length} stored cookies.`);
			}
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
				this.log.warn(
					`Could not read the stored Google session, a new login is needed: ${(e as Error).message}`,
				);
			}
			this.cookies = [];
		}
	}

	private async store(): Promise<void> {
		const plain = JSON.stringify(this.cookies.map(c => ({ name: c.name, value: c.value, domain: c.domain })));
		await writeFile(path.join(this.dataDir, SESSION_FILE), this.host.encrypt(plain), { mode: 0o600 });
	}

	/** Forget the session completely (cookies and browser profile). */
	async forget(): Promise<void> {
		this.cookies = [];
		await this.cleanUp();
		await rm(path.join(this.dataDir, SESSION_FILE), { force: true });
		await rm(this.browserDir(), { recursive: true, force: true });
		await mkdir(this.browserDir(), { recursive: true });
	}

	private browserDir(): string {
		return path.join(this.dataDir, 'browser');
	}

	/**
	 * The Chrome to start: the path from the settings, on 32-bit ARM a Chromium of the system,
	 * otherwise undefined (the Chrome that comes with puppeteer).
	 */
	private async chromePath(): Promise<string | undefined> {
		const configured = (this.host.config.chromePath || '').trim();
		if (configured) {
			return configured;
		}
		if (arch() === 'arm') {
			for (const candidate of SYSTEM_CHROMIUM) {
				try {
					await access(candidate);
					return candidate;
				} catch {
					// not installed there
				}
			}
		}
		return undefined;
	}

	/**
	 * Download the Chrome that the installed puppeteer expects, with puppeteer's own command line tool, so the
	 * version always matches (taken from ioBroker.google-sharedlocations2).
	 *
	 * @returns true if the download finished without error
	 */
	private async installBrowser(): Promise<boolean> {
		try {
			this.log.info('Chrome for the Google login is missing, downloading it. This can take a while...');
			const pkgPath = require.resolve('puppeteer/package.json');
			const pkg = JSON.parse(await readFile(pkgPath, 'utf8')) as { bin?: string | Record<string, string> };
			const binRel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.puppeteer;
			if (!binRel) {
				return false;
			}
			const { stdout } = await execFileAsync(
				process.execPath,
				[path.join(path.dirname(pkgPath), binRel), 'browsers', 'install', 'chrome'],
				{ timeout: 15 * 60 * 1000 },
			);
			this.log.info(`Chrome download finished: ${stdout.trim()}`);
			return true;
		} catch (e) {
			this.log.error(`Could not download Chrome: ${(e as Error).message}`);
			return false;
		}
	}

	private async startBrowser(): Promise<Page | undefined> {
		if (this.browser) {
			this.log.info('A login is already running.');
			return undefined;
		}
		const executablePath = await this.chromePath();
		try {
			this.browser = await puppeteer.launch({
				executablePath,
				headless: true,
				args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-blink-features=AutomationControlled'],
				ignoreDefaultArgs: ['--enable-automation'],
				userDataDir: this.browserDir(),
			});
			this.browserMissing = false;
			const page = await this.browser.newPage();
			await page.evaluateOnNewDocument(() => {
				Object.defineProperty(navigator, 'webdriver', { get: () => false });
			});
			// a user agent that matches the real Chrome version, a mismatch is an obvious bot signal
			const majorVersion = (await this.browser.version()).match(/Chrome\/(\d+)/)?.[1];
			if (majorVersion) {
				await page.setUserAgent({
					userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${majorVersion}.0.0.0 Safari/537.36`,
				});
			}
			return page;
		} catch (e) {
			const message = (e as Error).message;
			this.log.error(`Could not start the browser for the Google login: ${message}`);
			await this.cleanUp();
			const missing = /Could not find Chrome|Browser was not found|ENOENT|Exec format error|Syntax error/i.test(
				message,
			);
			// the Chrome of puppeteer is missing (e.g. after an update that needs a newer Chrome): download it once
			if (missing && !executablePath && !this.browserInstallTried && arch() !== 'arm') {
				this.browserInstallTried = true;
				if (await this.installBrowser()) {
					return this.startBrowser();
				}
			}
			this.browserMissing = missing;
			if (missing) {
				this.log.error(
					executablePath
						? `The configured Chrome "${executablePath}" could not be started. Check the path in the instance settings.`
						: arch() === 'arm'
							? 'Google offers no Chrome for 32-bit ARM. Install Chromium (e.g. "sudo apt install chromium") and, if it is not found automatically, enter its path in the instance settings.'
							: 'Chrome for the Google login is missing and could not be downloaded. Install the adapter again, or enter the path of a Chrome or Chromium of the system in the instance settings.',
				);
			}
			return undefined;
		}
	}

	/**
	 * Publish what the invisible browser shows (screenshot + text), so the user can answer a Google challenge
	 * like "choose the number shown" on the phone.
	 *
	 * @param page - page to capture
	 * @param reason - why the capture was made
	 */
	private async captureBrowserState(page: Page, reason: string): Promise<void> {
		try {
			const screenshot = Buffer.from(await page.screenshot({ type: 'png' }));
			await this.host.writeFileAsync(this.host.namespace, LOGIN_SCREENSHOT_FILE, screenshot);
			await this.host.setState(
				'info.loginScreenshot',
				`/files/${this.host.namespace}/${LOGIN_SCREENSHOT_FILE}?ts=${Date.now()}`,
				true,
			);
		} catch (e) {
			this.log.warn(`Could not store the login screenshot: ${(e as Error).message}`);
		}
		try {
			const text = await page.evaluate(
				() => (globalThis as { document?: { body?: { innerText?: string } } }).document?.body?.innerText || '',
			);
			await this.host.setState(
				'info.loginPageText',
				`${reason}\n${page.url()}\n\n${text.trim().slice(0, 2000)}`,
				true,
			);
		} catch (e) {
			this.log.warn(`Could not read the login page text: ${(e as Error).message}`);
		}
	}

	private async clearBrowserState(): Promise<void> {
		await this.host.setState('info.loginPageText', '', true);
		await this.host.setState('info.loginScreenshot', '', true);
	}

	private wait(ms: number): Promise<void> {
		return new Promise(resolve => this.host.setTimeout(() => resolve(), ms));
	}

	private async waitForLoginChallenge(page: Page, timeoutSeconds: number): Promise<boolean> {
		this.log.warn(
			`Google wants an additional confirmation. See state info.loginPageText (for example the number to choose ` +
				`on your phone) and the screenshot in info.loginScreenshot. Waiting up to ${timeoutSeconds}s.`,
		);
		const deadline = Date.now() + timeoutSeconds * 1000;
		let poll = 0;
		while (Date.now() < deadline && !this.stopped) {
			if (!isLoginPage(page.url())) {
				this.log.info('Confirmation accepted, continuing the login.');
				return true;
			}
			if (poll % 3 === 0) {
				await this.captureBrowserState(page, 'Google wants an additional confirmation');
			}
			poll++;
			await this.wait(5000);
		}
		this.log.warn('The Google confirmation was not answered in time.');
		return !isLoginPage(page.url());
	}

	/**
	 * Take the cookies from the browser and keep them if the Family Link API accepts them.
	 *
	 * @param page - page of the logged in browser
	 */
	private async takeCookiesFromPage(page: Page): Promise<boolean> {
		const cookies = (
			await page.cookies('https://familylink.google.com', 'https://www.google.com', 'https://accounts.google.com')
		)
			.filter(c => c.domain.includes('google'))
			.map(c => ({ name: c.name, value: c.value, domain: c.domain }));
		const previous = this.cookies;
		this.cookies = cookies;
		if (!this.isValid() || !(await this.isSessionWorking(cookies))) {
			this.log.debug(
				`The browser cookies (${cookies.length}) do not open Family Link, keeping the previous ones.`,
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
	async refreshWithBrowser(withCookies = false): Promise<boolean> {
		const page = await this.startBrowser();
		if (!page) {
			return false;
		}
		try {
			if (withCookies && this.cookies.length) {
				await this.browser!.setCookie(
					...this.cookies.map(c => ({
						name: c.name,
						value: c.value,
						domain: c.domain,
						path: '/',
						secure: true,
					})),
				);
			}
			await page.goto(LOGIN_URL, { waitUntil: 'networkidle2', timeout: 60000 });
			await this.wait(3000);
			if (!isLoginPage(page.url())) {
				return await this.takeCookiesFromPage(page);
			}
			this.log.debug('The browser profile is not logged in.');
		} catch (e) {
			if (isNetworkError(e)) {
				this.log.info(`Could not reach Google (${(e as Error).message}), skipping the session refresh.`);
			} else {
				this.log.warn(`Session refresh with the browser failed: ${(e as Error).message}`);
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
	async login(forceLogin = false): Promise<boolean> {
		if (!forceLogin) {
			if (await this.refreshWithBrowser()) {
				this.log.info('Google session refreshed with the browser.');
				return true;
			}
			if (this.isValid() && (await this.refreshWithBrowser(true))) {
				this.log.info('Google session refreshed with the stored cookies.');
				return true;
			}
		}
		if (!this.canLogin()) {
			this.log.warn(
				'No working Google session and no user name/password configured. Please enter them in the instance settings.',
			);
			return false;
		}
		const page = await this.startBrowser();
		if (!page) {
			return false;
		}
		const username = this.host.config.googleUsername;
		let step = 'start';
		try {
			if (forceLogin) {
				step = 'clear browser cookies';
				const cookies = await this.browser!.cookies();
				if (cookies.length) {
					await this.browser!.deleteCookie(...cookies);
				}
			}
			step = 'open login page';
			this.log.info('Logging in to Google.');
			await page.goto(LOGIN_URL, { waitUntil: 'networkidle2', timeout: 60000 });
			await this.wait(3000);
			if (isLoginPage(page.url())) {
				step = 'enter user name';
				const userElement = await page.$(`[data-email="${username.replace(/"/g, '')}"]`);
				if (userElement) {
					await userElement.click();
				} else {
					await page.locator('#identifierId').fill(username);
					await page.locator('#identifierNext').click();
				}
				await page.waitForNetworkIdle({ idleTime: 2000 }).catch(() => undefined);
				step = 'enter password';
				await page.locator('input[type="password"]').fill(this.host.config.googlePassword);
				await page.locator('#passwordNext').click();
				await this.wait(4000);

				if (isLoginPage(page.url())) {
					step = 'confirmation';
					const timeout = Math.min(Math.max(Number(this.host.config.challengeTimeout ?? 120) || 0, 0), 900);
					let confirmed = false;
					if (timeout > 0) {
						confirmed = await this.waitForLoginChallenge(page, timeout);
					} else {
						await this.captureBrowserState(page, 'Google wants an additional confirmation');
					}
					if (!confirmed) {
						this.log.error('The Google login was not confirmed, the previous session is kept.');
						return false;
					}
				}
			}
			step = 'open Family Link';
			if (!page.url().startsWith('https://familylink.google.com')) {
				await page.goto('https://familylink.google.com/', { waitUntil: 'networkidle2', timeout: 60000 });
			}
			step = 'read cookies';
			if (await this.takeCookiesFromPage(page)) {
				this.log.info('Google login successful.');
				return true;
			}
			await this.captureBrowserState(page, 'Logged in, but Family Link does not answer');
			this.log.error(
				'Logged in to Google, but Family Link does not accept the session. Is this account a parent in Family Link? See info.loginPageText.',
			);
		} catch (e) {
			if (isNetworkError(e)) {
				this.log.info(`Could not reach Google (${(e as Error).message}), trying the login again later.`);
				return false;
			}
			this.log.error(`Google login failed at step "${step}": ${(e as Error).message}`);
			await this.captureBrowserState(page, `Login failed at step: ${step}`).catch(() => undefined);
		} finally {
			await this.cleanUp();
		}
		if (!forceLogin) {
			this.log.info('Retrying the login from scratch.');
			return this.login(true);
		}
		return false;
	}

	/** Close the browser. */
	async cleanUp(): Promise<void> {
		const browser = this.browser;
		this.browser = null;
		try {
			await browser?.close();
		} catch (e) {
			this.log.debug(`Error closing the browser: ${(e as Error).message}`);
		}
	}

	/** Stop waiting for confirmations and close the browser (unload). */
	async stop(): Promise<void> {
		this.stopped = true;
		await this.cleanUp();
	}
}
