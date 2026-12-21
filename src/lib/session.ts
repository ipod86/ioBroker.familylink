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
import { access, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { arch } from 'node:os';
import * as path from 'node:path';
import type { SessionCookie } from './api';

/** File name of the login screenshot inside the instance file storage. */
export const LOGIN_SCREENSHOT_FILE = 'login/current.png';
/** Name of the encrypted cookie file inside the instance data directory. */
const SESSION_FILE = 'session.enc';
/** keys that can be pressed in the login browser by hand */
const INPUT_KEYS = ['Enter', 'Tab', 'Backspace', 'Escape', 'ArrowLeft', 'ArrowRight'] as const;
/** texts of info.loginStatus */
const LOGIN_STATUS = {
	running: { en: 'Login running …', de: 'Anmeldung läuft …' },
	phone: {
		en: 'Confirm the login on your phone {0}',
		de: 'Bitte die Anmeldung am Handy bestätigen {0}',
	},
	code: {
		en: 'Google wants a security code (g.co/sc, SMS or authenticator app): enter it in the field below and press "Send"',
		de: 'Google will einen Sicherheitscode (g.co/sc, SMS oder Authenticator-App): unten im Feld eingeben und „Senden“ drücken',
	},
	unknownPage: {
		en: 'Google shows an unexpected page (e.g. unknown e-mail). Look at the picture below and operate it by hand, or correct the settings.',
		de: 'Google zeigt eine unerwartete Seite (z. B. E-Mail unbekannt). Bild unten ansehen und selbst bedienen oder die Einstellungen korrigieren.',
	},
	noLoginRunning: {
		en: 'No login is running, the code was not sent. Press "Log in now" first.',
		de: 'Keine Anmeldung aktiv, der Code wurde nicht gesendet. Zuerst „Jetzt anmelden“ drücken.',
	},
	pressButton: {
		en: 'Not logged in yet. Press "Log in now" and confirm the login on your phone.',
		de: 'Noch nicht angemeldet. „Jetzt anmelden“ drücken und die Anmeldung am Handy bestätigen.',
	},
	codeSent: { en: 'Code sent, waiting for Google …', de: 'Code gesendet, warte auf Google …' },
	ok: { en: 'Logged in ✓', de: 'Angemeldet ✓' },
	timeout: {
		en: 'Not confirmed in time. Press "Log in" again.',
		de: 'Nicht rechtzeitig bestätigt. Bitte erneut „Anmelden“ drücken.',
	},
	noCredentials: {
		en: 'Enter e-mail and password, save, then press "Log in".',
		de: 'E-Mail und Passwort eintragen, speichern, dann „Anmelden“ drücken.',
	},
	notParent: {
		en: 'Logged in, but Family Link refuses the account. Is it a parent account?',
		de: 'Angemeldet, aber Family Link lehnt das Konto ab. Ist es ein Eltern-Konto?',
	},
	failed: { en: 'Login failed (step: {0}). See the log.', de: 'Anmeldung fehlgeschlagen (Schritt: {0}). Siehe Log.' },
};
/** input fields of Google challenges that need a code */
const CODE_INPUT =
	'input[type="tel"], input[autocomplete="one-time-code"], input[name="Pin"], input[name="totpPin"], #totpPin, #idvPin';
/** "Try another way" in the languages of ioBroker users */
const ANOTHER_WAY =
	/try another way|andere (option|methode)|anderen weg|weitere optionen|essayer une autre|prova un altro|probeer het op een andere|prueba otra|wypróbuj inny|другой способ|інший спосіб|其他方式/i;
/** the option "Tap Yes on your phone or tablet" */
const PHONE_PROMPT =
	/tap yes|auf „?ja“? tippen|auf "?ja"? tippen|„ja“|smartphone oder tablet|phone or tablet|google prompt/i;
const LOGIN_URL = 'https://accounts.google.com/ServiceLogin?hl=en&continue=https://familylink.google.com/';
/** Cookies a logged in Google session always has. */
const REQUIRED_COOKIE_NAMES = ['SID', 'SAPISID'];
/** Chromium of the system, tried on 32-bit ARM, where Google offers no Chrome build. */
const SYSTEM_CHROMIUM = ['/usr/bin/chromium', '/usr/bin/chromium-browser'];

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
	/** Library of the system that Chrome could not load, empty = none (for the system health). */
	browserLibrary = '';
	private stopped = false;
	/** the login page is not the expected one (no password field) */
	private unknownPage = false;
	/** page of the login while Google waits for a confirmation (for input by hand) */
	private challengePage: Page | null = null;
	/** end of the waiting time, moved by every input by hand */
	private deadline = 0;
	private challengeTimeoutMs = 0;
	/** full link to the login screenshot (web or admin), empty if unknown */
	screenshotUrl = '';
	/** language of the system for info.loginStatus (en or de) */
	language = 'en';
	/** security code written by the user into info.loginCode, used once during a challenge */
	private pendingCode = '';
	/** the challenge page was already switched to the phone prompt during this login */
	private triedPhonePrompt = false;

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
			try {
				await access(configured);
			} catch {
				this.log.error(
					`The Chrome "${configured}" from the instance settings does not exist. Check the path; the Chrome that comes with the adapter is used instead.`,
				);
				return undefined;
			}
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
			this.browserLibrary = '';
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
			this.browserMissing = missing;
			// Chrome is there but cannot start: a library of the system is missing (typical for Docker)
			this.browserLibrary = /error while loading shared libraries: ([^\s:]+)/.exec(message)?.[1] ?? '';
			if (this.browserLibrary) {
				this.log.error(
					`Chrome cannot start because the library ${this.browserLibrary} of the system is missing (typical for Docker containers and minimal systems). Install the libraries Chrome needs with the package manager of the system, see the section Docker in the README.`,
				);
			} else if (missing) {
				this.log.error(
					executablePath
						? `The configured Chrome "${executablePath}" could not be started. Check the path in the instance settings.`
						: arch() === 'arm'
							? 'Google offers no Chrome for 32-bit ARM. Install Chromium with the package manager of the system and, if it is not found automatically, enter its path in the instance settings.'
							: 'Chrome for the Google login is missing. It is installed together with the adapter: install the adapter again, or enter the path of a Chrome or Chromium of the system in the instance settings.',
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
			if (this.challengePage) {
				// the settings show a small page that follows info.loginScreenshot and takes clicks
				const instance = this.host.namespace.split('.').pop() ?? '0';
				await this.host.setState(
					'info.loginScreen',
					`<div class="fl-remote" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start"><div style="flex:1 1 200px;max-width:260px">${this.language === 'de' ? 'Anmelde-Browser: nur verwenden, falls die automatische Anmeldung nicht klappt. Solange Google wartet, kann man ins Bild klicken und den Browser selbst bedienen (z. B. „Andere Option wählen“).' : 'Login browser: use it only if the automatic login does not work. While Google waits, click into the picture to operate the browser by hand (e.g. "Try another way").'}</div><iframe src="/adapter/familylink/remote.html?instance=${instance}&lang=${this.language}" style="width:300px;height:300px;max-width:100%;border:0"></iframe></div>`,
					true,
				);
			}
			if (this.screenshotUrl) {
				await this.host.setState('info.loginScreenshotUrl', `${this.screenshotUrl}?ts=${Date.now()}`, true);
			}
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

	/**
	 * Show a short, human readable status of the login in info.loginStatus (shown in the instance settings).
	 *
	 * @param key - status key
	 * @param detail - optional detail (number to choose, error)
	 */
	async setLoginStatus(key: keyof typeof LOGIN_STATUS, detail = ''): Promise<void> {
		const texts = LOGIN_STATUS[key];
		const text = (this.language === 'de' ? texts.de : texts.en).replace('{0}', detail);
		await this.host.setState('info.loginStatus', text, true);
		// highlighted version for the instance settings: green when logged in, red on errors, yellow while waiting
		const color =
			key === 'ok'
				? ['#d4edda', '#28a745']
				: ['failed', 'timeout', 'notParent', 'noLoginRunning'].includes(key)
					? ['#f8d7da', '#dc3545']
					: ['#fff3cd', '#f0ad4e'];
		const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		await this.host.setState(
			'info.loginStatusHtml',
			`<div style="padding:8px 12px;border-radius:8px;background:${color[0]};border:2px solid ${color[1]};color:#222;font-size:16px;font-weight:bold">${safe}</div>`,
			true,
		);
	}

	/**
	 * Operate the login browser by hand (state info.loginInput) while Google waits for a confirmation.
	 * Every input restarts the waiting time.
	 *
	 * @param raw - JSON: {"x":0..1,"y":0..1} click at a relative position, {"text":"..."} type, {"key":"Enter"|"Tab"|"Backspace"|"Escape"}, {"back":true}
	 */
	async input(raw: string): Promise<boolean> {
		const page = this.challengePage;
		if (!page) {
			this.log.info('Input for the login browser ignored: Google is not waiting for a confirmation.');
			return false;
		}
		let cmd: { x?: unknown; y?: unknown; text?: unknown; key?: unknown; back?: unknown };
		try {
			cmd = JSON.parse(raw) as typeof cmd;
		} catch {
			this.log.warn(`Invalid input for the login browser: ${raw.slice(0, 50)}`);
			return false;
		}
		const view = page.viewport() ?? { width: 800, height: 600 };
		if (typeof cmd.x === 'number' && typeof cmd.y === 'number') {
			const x = Math.min(Math.max(cmd.x, 0), 1) * view.width;
			const y = Math.min(Math.max(cmd.y, 0), 1) * view.height;
			await page.mouse.click(x, y);
		} else if (typeof cmd.text === 'string') {
			await page.keyboard.type(cmd.text.slice(0, 200));
		} else if (typeof cmd.key === 'string' && INPUT_KEYS.some(k => k === cmd.key)) {
			await page.keyboard.press(INPUT_KEYS.find(k => k === cmd.key) ?? 'Enter');
		} else if (cmd.back === true) {
			await page.goBack().catch(() => undefined);
		} else {
			return false;
		}
		this.deadline = Date.now() + this.challengeTimeoutMs;
		await this.wait(1500);
		await this.captureBrowserState(page, 'Operated by hand');
		return true;
	}

	/** A login with the browser is running right now. */
	get loginRunning(): boolean {
		return this.browser !== null;
	}

	/**
	 * Take a security code for the running Google challenge (state info.loginCode).
	 *
	 * @param code - the code the user got (g.co/sc, SMS, authenticator app)
	 */
	submitCode(code: string): void {
		if (!this.browser) {
			this.log.warn('A security code was entered, but no Google login is running. Start one with info.login.');
			return;
		}
		this.pendingCode = code;
		this.log.info('Security code received, entering it on the Google page.');
	}

	/**
	 * Answer what can be answered on a challenge page: switch from a code page to "tap Yes on your phone"
	 * when Google offers it, and enter a security code from info.loginCode.
	 *
	 * @param page - the login page
	 */
	private async handleChallengePage(page: Page): Promise<void> {
		const hasCodeInput = await page.evaluate(() => {
			const doc = (
				globalThis as unknown as {
					document: { querySelectorAll: (s: string) => ArrayLike<{ offsetParent: unknown }> };
				}
			).document;
			return Array.from(doc.querySelectorAll(CODE_INPUT)).some(e => e.offsetParent !== null);
		});
		if (!hasCodeInput) {
			return;
		}
		if (this.pendingCode) {
			const code = this.pendingCode;
			this.pendingCode = '';
			await page.locator(CODE_INPUT).fill(code);
			await page.keyboard.press('Enter');
			this.log.info('Security code entered, waiting for Google.');
			await this.setLoginStatus('codeSent');
			await this.wait(4000);
			return;
		}
		if (this.triedPhonePrompt) {
			return;
		}
		this.triedPhonePrompt = true;
		// "Try another way" -> "Tap Yes on your phone": no code needed
		if (await this.clickByText(page, ANOTHER_WAY)) {
			await this.wait(3000);
			if (await this.clickByText(page, PHONE_PROMPT)) {
				this.log.info('Google asked for a security code; switched to the confirmation on the phone instead.');
				await this.setLoginStatus('phone', '');
				await this.wait(3000);
				return;
			}
			await page.goBack().catch(() => undefined);
			await this.wait(3000);
		}
		await this.setLoginStatus('code');
		this.log.warn(
			'Google asks for a security code (for example from g.co/sc on a device where you are signed in, an SMS or an authenticator app). Write it into the state info.loginCode.',
		);
	}

	/**
	 * Click the first visible button or list entry whose text matches.
	 *
	 * @param page - the page
	 * @param pattern - text to look for
	 */
	private async clickByText(page: Page, pattern: RegExp): Promise<boolean> {
		return page.evaluate(
			(source: string, flags: string) => {
				const re = new RegExp(source, flags);
				const doc = (
					globalThis as unknown as {
						document: {
							querySelectorAll: (
								s: string,
							) => ArrayLike<{ innerText?: string; offsetParent: unknown; click: () => void }>;
						};
					}
				).document;
				const el = Array.from(
					doc.querySelectorAll('button, [role="button"], [role="link"], li, [data-challengetype]'),
				).find(e => e.offsetParent !== null && re.test(e.innerText || ''));
				if (!el) {
					return false;
				}
				el.click();
				return true;
			},
			pattern.source,
			pattern.flags,
		);
	}

	private async clearBrowserState(): Promise<void> {
		await this.host.setState('info.loginPageText', '', true);
		await this.host.setState('info.loginScreenshot', '', true);
		await this.host.setState('info.loginScreenshotUrl', '', true);
		await this.host.setState('info.loginScreen', '', true);
	}

	private wait(ms: number): Promise<void> {
		return new Promise(resolve => this.host.setTimeout(() => resolve(), ms));
	}

	private async waitForLoginChallenge(page: Page, timeoutSeconds: number): Promise<boolean> {
		this.log.warn(
			`Google wants an additional confirmation. See state info.loginPageText (for example the number to choose ` +
				`on your phone) and the screenshot in info.loginScreenshot. Waiting up to ${timeoutSeconds}s.`,
		);
		this.challengePage = page;
		this.challengeTimeoutMs = timeoutSeconds * 1000;
		this.deadline = Date.now() + this.challengeTimeoutMs;
		this.pendingCode = '';
		this.triedPhonePrompt = false;
		let poll = 0;
		while (Date.now() < this.deadline && !this.stopped) {
			if (!isLoginPage(page.url())) {
				this.log.info('Confirmation accepted, continuing the login.');
				await this.setLoginStatus('running');
				return true;
			}
			await this.handleChallengePage(page).catch(e =>
				this.log.debug(`Could not handle the challenge page: ${(e as Error).message}`),
			);
			await this.captureBrowserState(page, 'Google wants an additional confirmation');
			if (poll === 0 && this.unknownPage) {
				await this.setLoginStatus('unknownPage');
			} else if (poll === 0 && !this.triedPhonePrompt) {
				const number = await page
					.evaluate(
						() =>
							(globalThis as { document?: { body?: { innerText?: string } } }).document?.body
								?.innerText || '',
					)
					.then(t => /^\s*(\d{1,3})\s*$/m.exec(t)?.[1] ?? '')
					.catch(() => '');
				await this.setLoginStatus(
					'phone',
					number ? (this.language === 'de' ? `(Zahl ${number} wählen)` : `(choose ${number})`) : '',
				);
			}
			poll++;
			await this.wait(5000);
		}
		this.challengePage = null;
		if (!isLoginPage(page.url())) {
			return true;
		}
		this.log.warn('The Google confirmation was not answered in time.');
		await this.clearBrowserState();
		await this.setLoginStatus('timeout');
		return false;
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
				await this.setLoginStatus('ok');
				return true;
			}
			if (this.isValid() && (await this.refreshWithBrowser(true))) {
				this.log.info('Google session refreshed with the stored cookies.');
				await this.setLoginStatus('ok');
				return true;
			}
		}
		if (!this.canLogin()) {
			await this.setLoginStatus('noCredentials');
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
			await this.setLoginStatus('running');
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
				const password = await page
					.waitForSelector('input[type="password"]', { visible: true, timeout: 15000 })
					.catch(() => null);
				this.unknownPage = !password;
				if (password) {
					await password.type(this.host.config.googlePassword);
					await page.locator('#passwordNext').click();
					await this.wait(4000);
				} else {
					// e.g. unknown e-mail or a page the adapter does not know: hand over to the user
					this.log.warn(
						'Google shows a page the adapter does not know. Operate the login browser in the instance settings.',
					);
				}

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
				await this.setLoginStatus('ok');
				return true;
			}
			await this.captureBrowserState(page, 'Logged in, but Family Link does not answer');
			await this.setLoginStatus('notParent');
			this.log.error(
				'Logged in to Google, but Family Link does not accept the session. Is this account a parent in Family Link? See info.loginPageText.',
			);
		} catch (e) {
			if (isNetworkError(e)) {
				this.log.info(`Could not reach Google (${(e as Error).message}), trying the login again later.`);
				return false;
			}
			this.log.error(`Google login failed at step "${step}": ${(e as Error).message}`);
			await this.setLoginStatus('failed', step);
			await this.captureBrowserState(page, `Login failed at step: ${step}`).catch(() => undefined);
		} finally {
			this.challengePage = null;
			await this.host.setState('info.loginScreen', '', true);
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
