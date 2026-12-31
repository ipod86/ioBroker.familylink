import assert from 'node:assert/strict';
import type { Page } from 'puppeteer';
import { GoogleSession, isAdminSender, type SessionHost } from './session';

type Call = [string, ...unknown[]];

/**
 * a page of the login browser that only records what is done with it
 *
 * @param url - address the page is on
 * @param clickMs - how long a click takes
 */
function fakePage(url = 'https://accounts.google.com/v3/signin/challenge', clickMs = 0): { page: Page; calls: Call[] } {
	const calls: Call[] = [];
	const rec = (...call: Call): Promise<void> => {
		calls.push(call);
		return Promise.resolve();
	};
	const page = {
		url: () => url,
		viewport: () => ({ width: 800, height: 600 }),
		mouse: {
			click: async (x: number, y: number) => {
				calls.push(['click-start', x, y]);
				await new Promise(r => setTimeout(r, clickMs));
				calls.push(['click-end', x, y]);
			},
			move: (x: number, y: number) => rec('move', x, y),
			wheel: (o: { deltaY: number }) => rec('wheel', o.deltaY),
		},
		keyboard: {
			type: (t: string) => rec('type', t),
			press: (k: string) => rec('press', k),
		},
		goBack: () => rec('back'),
		screenshot: () => Promise.resolve(new Uint8Array([1])),
		evaluate: () => Promise.resolve(''),
	};
	return { page: page as unknown as Page, calls };
}

function fakeHost(): SessionHost {
	const noop = (): void => undefined;
	return {
		log: {
			debug: noop,
			info: noop,
			warn: noop,
			error: noop,
			silly: noop,
			level: 'info',
		} as unknown as ioBroker.Logger,
		namespace: 'familylink.0',
		config: {} as ioBroker.AdapterConfig,
		setState: (() => Promise.resolve(undefined)) as unknown as SessionHost['setState'],
		writeFileAsync: () => Promise.resolve(),
		delFileAsync: () => Promise.resolve(),
		// no waiting in tests: the 1.5 s reaction time is skipped
		setTimeout: ((cb: () => void, ms: number) =>
			setTimeout(cb, ms >= 1500 && ms < 15000 ? 0 : ms)) as unknown as SessionHost['setTimeout'],
		clearTimeout: t => clearTimeout(t as unknown as NodeJS.Timeout),
		encrypt: v => v,
		decrypt: v => v,
	};
}

function session(page: Page): GoogleSession {
	const s = new GoogleSession(fakeHost(), '/tmp/familylink-test', () => Promise.resolve(true));
	s['challengePage'] = page;
	s['challengeTimeoutMs'] = 60000;
	return s;
}

describe('login browser operated by hand', () => {
	it('clicks at the relative position inside the viewport', async () => {
		const { page, calls } = fakePage();
		assert.equal(await session(page).input('{"x":1,"y":0.5}'), true);
		assert.deepEqual(calls[0], ['click-start', 799, 299.5]);
	});

	it('does nothing when Google does not wait for a confirmation', async () => {
		const s = new GoogleSession(fakeHost(), '/tmp/familylink-test', () => Promise.resolve(true));
		assert.equal(await s.input('{"x":0.5,"y":0.5}'), false);
	});

	it('does nothing once the browser has left the Google login', async () => {
		const { page, calls } = fakePage('https://familylink.google.com/member');
		assert.equal(await session(page).input('{"x":0.5,"y":0.5}'), false);
		assert.deepEqual(calls, []);
	});

	it('rejects a text that is too long instead of cutting it', async () => {
		const { page, calls } = fakePage();
		assert.equal(await session(page).input(JSON.stringify({ text: 'a'.repeat(501) })), false);
		assert.deepEqual(calls, []);
		assert.equal(await session(page).input(JSON.stringify({ text: 'b'.repeat(500) })), true);
		assert.equal((calls[0][1] as string).length, 500);
	});

	it('scrolls at most one screen height', async () => {
		const { page, calls } = fakePage();
		assert.equal(await session(page).input('{"scroll":5000}'), true);
		assert.deepEqual(
			calls.find(c => c[0] === 'wheel'),
			['wheel', 600],
		);
	});

	it('rejects unknown keys, invalid numbers and invalid JSON', async () => {
		const { page, calls } = fakePage();
		const s = session(page);
		assert.equal(await s.input('{"key":"F12"}'), false);
		assert.equal(await s.input('{"x":"a","y":1}'), false);
		assert.equal(await s.input('{"scroll":null}'), false);
		assert.equal(await s.input('no json'), false);
		assert.deepEqual(calls, []);
	});

	it('types text only when it is allowed (live view), never from the state', async () => {
		const { page, calls } = fakePage();
		const s = session(page);
		assert.equal(await s.input('{"text":"secret"}', false), false);
		assert.deepEqual(calls, []);
		assert.equal(await s.input({ text: 'secret' }, true), true);
		assert.deepEqual(calls[0], ['type', 'secret']);
		assert.equal(await s.input('{"key":"Enter"}', false), true);
	});

	it('accepts the message only from admin', () => {
		assert.equal(isAdminSender('system.adapter.admin.0'), true);
		assert.equal(isAdminSender('system.adapter.admin.12'), true);
		assert.equal(isAdminSender('system.adapter.javascript.0'), false);
		assert.equal(isAdminSender('system.adapter.admin.0.evil'), false);
		assert.equal(isAdminSender(undefined), false);
	});

	it('runs inputs one after the other', async () => {
		const { page, calls } = fakePage(undefined, 20);
		const s = session(page);
		await Promise.all([s.input('{"x":0,"y":0}'), s.input('{"x":1,"y":1}')]);
		assert.deepEqual(
			calls.filter(c => String(c[0]).startsWith('click')).map(c => c[0]),
			['click-start', 'click-end', 'click-start', 'click-end'],
		);
	});
});
