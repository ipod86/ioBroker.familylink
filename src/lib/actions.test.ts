import assert from 'node:assert/strict';
import { ActionError, FamilyLinkActions, minutesFrom, type ActionApi } from './actions';
import { appliedRow, BEDTIME_RULE, CHILD, PHONE, SCHOOL_RULE, TABLET, timeLimitAnswer } from './fixtures.test';

type Call = [string, ...unknown[]];

/**
 * Records the calls instead of sending them to Google.
 *
 * @param timeLimit - answer of getTimeLimit
 * @param applied - answer of getAppliedTimeLimits
 * @param extra - more answers
 * @param extra.apps - answer of getAppsAndUsage
 * @param extra.websites - answer of getWebsites
 * @param extra.appliedAfter - answers of getAppliedTimeLimits, one per call
 */
function fakeApi(
	timeLimit: unknown = timeLimitAnswer(),
	applied: unknown = [[null, '1'], [appliedRow(TABLET)]],
	extra: { apps?: unknown; websites?: unknown; appliedAfter?: unknown[] } = {},
): { api: ActionApi; calls: Call[] } {
	const calls: Call[] = [];
	const record =
		(name: string) =>
		(...args: unknown[]): Promise<void> => {
			calls.push([name, ...args]);
			return Promise.resolve();
		};
	const appliedAnswers = [...(extra.appliedAfter ?? [])];
	const api: ActionApi = {
		getTimeLimit: () => Promise.resolve(timeLimit),
		getAppliedTimeLimits: () => Promise.resolve(appliedAnswers.length ? appliedAnswers.shift() : applied),
		getAppsAndUsage: () => Promise.resolve(extra.apps ?? { apps: [] }),
		getWebsites: () => Promise.resolve(extra.websites ?? {}),
		createOverrides: record('createOverrides'),
		deleteOverride: record('deleteOverride'),
		updateTimeLimit: (childId, body, methodParam = true) => record('updateTimeLimit')(childId, body, methodParam),
		updateAppRestrictions: record('updateAppRestrictions'),
		ringDevice: record('ringDevice'),
		setContactRestriction: record('setContactRestriction'),
		performSettingAction: (body, english = true) => record('performSettingAction')(body, english),
		updateWebsites: record('updateWebsites'),
	};
	return { api, calls };
}

// Saturday 19 December 2026, 10:15
const now = (): Date => new Date(2026, 11, 19, 10, 15);
const noSleep = (): Promise<void> => Promise.resolve();

describe('actions (no request leaves the test)', () => {
	it('switches bedtime weekly and for today', async () => {
		const { api, calls } = fakeApi();
		await new FamilyLinkActions(api, now).setBedtimeEnabled(CHILD, false);
		assert.deepEqual(calls, [
			[
				'updateTimeLimit',
				CHILD,
				[null, CHILD, [[null, null, null, null], null, null, null, [null, [[BEDTIME_RULE, 1]]]], null, [1]],
				true,
			],
			[
				'createOverrides',
				CHILD,
				[
					[
						null,
						null,
						9,
						null,
						null,
						null,
						null,
						null,
						null,
						null,
						null,
						null,
						[1, [20, 0], [7, 0], 'CAMQB6bedtime'],
					],
				],
			],
		]);
	});

	it("switches school time off and removes today's school time overrides first", async () => {
		const created = String(now().getTime() - 60000);
		const override = [
			'bbbbbbbb-0000-4000-8000-000000000001',
			created,
			9,
			'',
			'',
			null,
			null,
			null,
			CHILD,
			null,
			null,
			null,
			[2, [9, 0], [23, 59], null, [6, SCHOOL_RULE]],
		];
		const { api, calls } = fakeApi(timeLimitAnswer([override]));
		await new FamilyLinkActions(api, now).setSchoolTimeEnabled(CHILD, false);
		assert.equal(calls.length, 3);
		assert.deepEqual(calls[0][2], [
			null,
			CHILD,
			[[null, null, null, null], null, null, null, [null, [[SCHOOL_RULE, 1]]]],
			null,
			[1],
		]);
		assert.deepEqual(calls[1], ['deleteOverride', CHILD, 'bbbbbbbb-0000-4000-8000-000000000001']);
		const posted = (calls[2][2] as unknown[][])[0];
		assert.deepEqual(posted[12], [1, [10, 15], [23, 59], null, [6, SCHOOL_RULE]]);
	});

	it('switches the daily limit off and deletes the daily limit overrides', async () => {
		const override = [
			'cccccccc-0000-4000-8000-000000000001',
			'1797000000000',
			8,
			TABLET,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			[2, 60, 'CAEQlimit6'],
		];
		const { api, calls } = fakeApi(timeLimitAnswer([override]));
		assert.equal(await new FamilyLinkActions(api, now).setDailyLimitEnabled(CHILD, false), 1);
		assert.deepEqual(calls, [
			['updateTimeLimit', CHILD, [null, CHILD, [null, [[1, null, null, null]]], null, [1]], true],
			['deleteOverride', CHILD, 'cccccccc-0000-4000-8000-000000000001'],
		]);
	});

	it('writes a weekday quota without switching the limit on, and no override while it is off', async () => {
		const { api, calls } = fakeApi();
		const actions = new FamilyLinkActions(api, now);
		await actions.setWeeklyDailyLimit(CHILD, 6, 90, [TABLET]);
		// the global switch is off and stays off, no type-8 override (it would block the device)
		assert.deepEqual(calls, [
			['updateTimeLimit', CHILD, [null, CHILD, [null, [[1, null, null, [['CAEQlimit6', 90]]]]], null, [1]], true],
		]);
		calls.length = 0;
		assert.equal(await actions.setTodayDailyLimit(CHILD, [TABLET, PHONE], 45), 'weekly');
		assert.deepEqual(calls, [
			['updateTimeLimit', CHILD, [null, CHILD, [null, [[1, null, null, [['CAEQlimit6', 45]]]]], null, [1]], true],
		]);
		await assert.rejects(actions.setTodayDailyLimit(CHILD, [TABLET], 2000), ActionError);
	});

	it("posts today's quota on every device while the limit is on", async () => {
		const { api, calls } = fakeApi(timeLimitAnswer([], 2));
		const actions = new FamilyLinkActions(api, now);
		assert.equal(await actions.setTodayDailyLimit(CHILD, [TABLET, PHONE], 45), 'override');
		assert.deepEqual(
			calls.map(c => (c[2] as unknown[][])[0][3]),
			[TABLET, PHONE],
		);
		assert.deepEqual((calls[0][2] as unknown[][])[0][11], [2, 45, 'CAEQlimit6']);
		calls.length = 0;
		// today's weekday: weekly row plus the override on the devices (HA number.py)
		await actions.setWeeklyDailyLimit(CHILD, 6, 60, [TABLET]);
		assert.deepEqual(calls[0][2], [null, CHILD, [null, [[2, null, null, [['CAEQlimit6', 60]]]]], null, [1]]);
		assert.equal(calls[1][0], 'createOverrides');
		calls.length = 0;
		// another weekday: weekly row only
		await actions.setWeeklyDailyLimit(CHILD, 2, 60, [TABLET]);
		assert.equal(calls.length, 1);
	});

	it('changes weekly windows: bedtime keeps the other end, 00:00 becomes 23:59', async () => {
		const { api, calls } = fakeApi();
		const actions = new FamilyLinkActions(api, now);
		await actions.setWeeklyBedtime(CHILD, 3, 'start', [21, 15]);
		assert.deepEqual(calls[0], [
			'updateTimeLimit',
			CHILD,
			[null, CHILD, [[null, null, null, [['CAMQB3bedtime', [21, 15], [7, 0]]]], null, null, null, []], null, [1]],
			false,
		]);
		await actions.setWeeklyBedtime(CHILD, 3, 'start', [0, 0]);
		assert.deepEqual((calls[1][2] as unknown[][])[2], [
			[null, null, null, [['CAMQB3bedtime', [23, 59], [7, 0]]]],
			null,
			null,
			null,
			[],
		]);
		await actions.setWeeklySchoolTime(CHILD, 1, 'end', [13, 0]);
		assert.deepEqual((calls[2][2] as unknown[][])[2], [
			[null, null, null, [['CAMQB1school', [8, 0], [13, 0]]]],
			null,
			null,
			null,
			[],
		]);
		await assert.rejects(actions.setWeeklySchoolTime(CHILD, 1, 'start', [16, 0]), ActionError);
		// Saturday's school slot is off: no bound to keep
		await assert.rejects(actions.setWeeklySchoolTime(CHILD, 6, 'start', [9, 0]), ActionError);
	});

	it('adds and removes a school break as the app does', async () => {
		const { api, calls } = fakeApi();
		const actions = new FamilyLinkActions(api, now);
		await actions.setSchoolTimeWindows(CHILD, 1, [
			[
				[8, 0],
				[12, 0],
			],
			[
				[13, 0],
				[15, 0],
			],
		]);
		assert.deepEqual((calls[0][2] as unknown[][])[2], [
			[
				null,
				[[null, 1, 2, [13, 0], [15, 0], null, null, SCHOOL_RULE]],
				null,
				[['CAMQB1school', [8, 0], [12, 0]]],
				null,
				null,
			],
			null,
			null,
			null,
			[],
		]);
		assert.equal(calls.length, 1);
		await assert.rejects(
			actions.setSchoolTimeWindows(CHILD, 1, [
				[
					[8, 0],
					[12, 0],
				],
				[
					[11, 0],
					[15, 0],
				],
			]),
			ActionError,
		);
		// a day with two slots and one window: the second slot is deleted alongside the rewrite
		const twoSlots = timeLimitAnswer() as unknown[][][];
		(twoSlots[1][0][1] as unknown[]).push(['CAMQB1second', 1, 2, [13, 0], [15, 0], '1', '1', SCHOOL_RULE]);
		const second = fakeApi(twoSlots);
		await new FamilyLinkActions(second.api, now).setSchoolTimeWindows(CHILD, 1, [
			[
				[8, 0],
				[14, 0],
			],
		]);
		assert.deepEqual((second.calls[0][2] as unknown[][])[2][0], [
			null,
			null,
			null,
			[['CAMQB1school', [8, 0], [14, 0]]],
			null,
			['CAMQB1second'],
		]);
	});

	it('switches a weekday on or off keeping its hours', async () => {
		const { api, calls } = fakeApi();
		const actions = new FamilyLinkActions(api, now);
		await actions.setSchoolTimeDayEnabled(CHILD, 2, false);
		await actions.setBedtimeDayEnabled(CHILD, 2, true);
		assert.deepEqual(calls[0], [
			'updateTimeLimit',
			CHILD,
			[null, CHILD, [[null, null, [['CAMQB2school', 1]], null, null, null], null, null, null, []], null, [1]],
			false,
		]);
		assert.deepEqual((calls[1][2] as unknown[][])[2][0], [null, null, [['CAMQB2bedtime', 2]], null, null, null]);
	});

	it('sets bedtime and school time for today only', async () => {
		const { api, calls } = fakeApi();
		const actions = new FamilyLinkActions(api, now);
		await actions.setBedtimeToday(CHILD, [21, 0], [6, 30]);
		await actions.setSchoolTimeToday(CHILD, [11, 0], [12, 0]);
		assert.deepEqual((calls[0][2] as unknown[][])[0][12], [2, [21, 0], [6, 30], 'CAMQB6bedtime']);
		assert.deepEqual((calls[1][2] as unknown[][])[0][12], [2, [11, 0], [12, 0], null, [6, SCHOOL_RULE]]);
		await assert.rejects(actions.setSchoolTimeToday(CHILD, [12, 0], [11, 0]), ActionError);
	});

	it('cancels a running bonus before a lock and locks with 7 or 1', async () => {
		const { api, calls } = fakeApi();
		const actions = new FamilyLinkActions(api, now, noSleep);
		await actions.setLocked(CHILD, TABLET, true, 'dddddddd-0000-4000-8000-000000000009');
		assert.deepEqual(calls, [
			['deleteOverride', CHILD, 'dddddddd-0000-4000-8000-000000000009'],
			['createOverrides', CHILD, [[null, null, 7, TABLET]]],
		]);
		actions.lockKeepsAllowedApps = false;
		await actions.setLocked(CHILD, TABLET, true);
		await actions.setLocked(CHILD, TABLET, false, 'ignored-on-unlock');
		assert.deepEqual(calls.slice(2), [
			['createOverrides', CHILD, [[null, null, 1, TABLET]]],
			['createOverrides', CHILD, [[null, null, 4, TABLET]]],
		]);
	});

	it('posts a ChromeOS bonus again in the Android shape when Google does not apply it', async () => {
		const chromebook = 'c'.repeat(60);
		const bonusRow = appliedRow(chromebook, [
			'eeeeeeee-0000-4000-8000-000000000001',
			String(now().getTime()),
			10,
			chromebook,
			...new Array<null>(9).fill(null),
			[['600', 0]],
		]);
		const { api, calls } = fakeApi(undefined, undefined, {
			appliedAfter: [
				[[null, '1'], [appliedRow(chromebook)]],
				[[null, '1'], [appliedRow(chromebook)]],
				[[null, '1'], [bonusRow]],
			],
		});
		assert.equal(await new FamilyLinkActions(api, now, noSleep).addBonus(CHILD, chromebook, 10), true);
		const posted = calls.filter(c => c[0] === 'createOverrides').map(c => (c[2] as unknown[][])[0][2]);
		assert.deepEqual(posted, [6, 10]);
		// an Android device is verified only
		const android = fakeApi(undefined, undefined, { appliedAfter: [[[null, '1'], [bonusRow]]] });
		assert.equal(await new FamilyLinkActions(android.api, now, noSleep).addBonus(CHILD, TABLET, 10), false);
		assert.deepEqual((android.calls[0][2] as unknown[][])[0], [
			null,
			null,
			10,
			TABLET,
			...new Array<null>(9).fill(null),
			[['600', 0]],
		]);
	});

	it('cancels every bonus of today on the device', async () => {
		const today = String(now().getTime() - 3600000);
		const bonus = [
			'dddddddd-0000-4000-8000-000000000001',
			today,
			10,
			TABLET,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			[['1800', 0]],
		];
		const older = ['dddddddd-0000-4000-8000-000000000002', '1700000000000', 10, TABLET];
		const { api, calls } = fakeApi(timeLimitAnswer([bonus, older]), [[null, '1'], [appliedRow(TABLET, bonus)]]);
		assert.equal(await new FamilyLinkActions(api, now).cancelBonus(CHILD, TABLET), 1);
		assert.deepEqual(calls, [['deleteOverride', CHILD, 'dddddddd-0000-4000-8000-000000000001']]);
	});

	it('changes apps, sites, contacts, web filter and Play', async () => {
		const { api, calls } = fakeApi(undefined, undefined, {
			websites: {
				explicitWebsiteExceptions: [
					{ pattern: 'b.com', exceptionType: 'ALLOW' },
					{ pattern: 'c.com', exceptionType: 'BLOCK' },
				],
			},
		});
		const actions = new FamilyLinkActions(api, now);
		await actions.setAppBlocked(CHILD, 'com.a', true);
		await actions.setAppLimit(CHILD, 'com.a', -5);
		await actions.setAppAlwaysAllowed(CHILD, 'com.a', true);
		await actions.ring(CHILD, TABLET);
		await actions.setContactRestriction(CHILD, 4);
		await actions.setWebFilter(CHILD, 'filtered');
		await actions.addSites(CHILD, 'allow', ['A.com', 'https://d.org/']);
		assert.deepEqual(await actions.removeSites(CHILD, ['b.com', 'c.com', 'e.com']), {
			removed: ['c.com', 'b.com'],
			notListed: ['e.com'],
		});
		await actions.setPlaySetting(CHILD, 'appsRating', '4', 'cat');
		assert.deepEqual(
			calls.map(c => c[0]),
			[
				'updateAppRestrictions',
				'updateAppRestrictions',
				'updateAppRestrictions',
				'ringDevice',
				'setContactRestriction',
				'performSettingAction',
				'updateWebsites',
				'updateWebsites',
				'performSettingAction',
			],
		);
		assert.deepEqual(calls[1][2], [CHILD, [[['com.a']]]]);
		assert.deepEqual(calls[2][2], [CHILD, [[['com.a'], null, null, [1]]]]);
		// the web filter goes without Accept-Language, Play with it (as HA)
		assert.equal(calls[5][2], false);
		assert.equal(calls[8][2], true);
		// inserts only: an entry in the other list stays
		assert.deepEqual(calls[6][2], {
			insertedWebsiteExceptions: [
				{ pattern: 'a.com', exceptionType: 'ALLOW' },
				{ pattern: 'd.org', exceptionType: 'ALLOW' },
			],
			removedWebsiteExceptions: [],
		});
		assert.deepEqual(calls[7][2], {
			insertedWebsiteExceptions: [],
			removedWebsiteExceptions: [
				{ pattern: 'c.com', exceptionType: 'BLOCK' },
				{ pattern: 'b.com', exceptionType: 'ALLOW' },
			],
		});
		await assert.rejects(actions.setContactRestriction(CHILD, 2), ActionError);
		await assert.rejects(actions.setWebFilter(CHILD, 'off'), ActionError);
		await assert.rejects(actions.addSites(CHILD, 'block', ['not a site']), ActionError);
		await assert.rejects(actions.addSites(CHILD, 'block', ['ex*ample.com']), ActionError);
		await assert.rejects(actions.setPlaySetting(CHILD, 'appsRating', '4'), ActionError);
	});

	it('pauses and resumes apps like HA', async () => {
		const apps = {
			apps: [
				{
					packageName: 'com.limit',
					supervisionSetting: { usageLimit: { enabled: true, dailyUsageLimitMins: 30 } },
				},
				{ packageName: 'com.free', supervisionSetting: {} },
				{ packageName: 'com.hidden', supervisionSetting: { hidden: true } },
			],
		};
		const { api, calls } = fakeApi(undefined, undefined, { apps });
		const actions = new FamilyLinkActions(api, now);
		const saved: Record<string, number> = {};
		assert.deepEqual(await actions.pauseApps(CHILD, ['com.limit', 'com.free', 'com.hidden'], saved), {
			paused: ['com.limit', 'com.free'],
			skipped: ['com.hidden'],
		});
		assert.deepEqual(saved, { 'com.limit': 30, 'com.free': -1 });
		assert.deepEqual(calls[0][2], [CHILD, [[['com.limit'], null, [1, 1]]]]);
		calls.length = 0;
		// Google still shows the settings from before the pause: they equal the saved ones, so they are put back
		const result = await actions.resumeApps(CHILD, [], saved);
		assert.deepEqual(result.resumed, ['com.limit', 'com.free']);
		assert.deepEqual(
			calls.map(c => c[2]),
			[
				[CHILD, [[['com.limit'], null, [30, 1]]]],
				[CHILD, [[['com.free']]]],
			],
		);
		assert.deepEqual(saved, {});
	});

	it('blocks every app except the whitelist and unblocks all', async () => {
		const apps = {
			apps: [
				{ packageName: 'com.game', supervisionSetting: {} },
				{ packageName: 'com.android.dialer', supervisionSetting: { hidden: true } },
				{ packageName: 'com.google.android.gms', supervisionSetting: {} },
				{ packageName: 'com.blocked', supervisionSetting: { hidden: true } },
			],
		};
		const { api, calls } = fakeApi(undefined, undefined, { apps });
		const actions = new FamilyLinkActions(api, now, noSleep);
		assert.deepEqual(await actions.blockDeviceForSchool(CHILD), { blocked: 1, unblocked: 1, failed: [] });
		assert.deepEqual(
			calls.map(c => c[2]),
			[
				[CHILD, [[['com.game'], [1]]]],
				[CHILD, [[['com.android.dialer'], []]]],
			],
		);
		calls.length = 0;
		assert.deepEqual(await actions.unblockAllApps(CHILD), { unblocked: 2, failed: [] });
	});

	it('syncs a site list and removes only what it added', async () => {
		const { api, calls } = fakeApi(undefined, undefined, {
			websites: {
				explicitWebsiteExceptions: [
					{ pattern: 'school.org', exceptionType: 'ALLOW' },
					{ pattern: '*.old.com', exceptionType: 'BLOCK' },
					{ pattern: 'old.com', exceptionType: 'BLOCK' },
					{ pattern: 'manual.com', exceptionType: 'BLOCK' },
				],
			},
		});
		const actions = new FamilyLinkActions(api, now);
		const pushed = new Set(['*.old.com', 'old.com']);
		const result = await actions.syncSiteList(
			CHILD,
			'# list\n0.0.0.0 bad.com\nschool.org\n1.2.3.4\nco.uk\n',
			pushed,
		);
		assert.deepEqual(result, { domains: 2, added: 2, removed: 2, skipped: 1, ignored: 2 });
		assert.deepEqual(calls[0][2], {
			insertedWebsiteExceptions: [
				{ pattern: '*.bad.com', exceptionType: 'BLOCK' },
				{ pattern: 'bad.com', exceptionType: 'BLOCK' },
			],
			removedWebsiteExceptions: [
				{ pattern: '*.old.com', exceptionType: 'BLOCK' },
				{ pattern: 'old.com', exceptionType: 'BLOCK' },
			],
		});
		assert.deepEqual([...pushed].sort(), ['*.bad.com', 'bad.com']);
		await assert.rejects(actions.syncSiteList(CHILD, '# nothing', pushed), ActionError);
	});
});

describe('minutesFrom', () => {
	it('reads minutes and rejects empty values instead of reading them as 0', () => {
		assert.equal(minutesFrom(90), 90);
		assert.equal(minutesFrom('45.4'), 45);
		assert.equal(minutesFrom(0), 0);
		for (const empty of [null, '', ' ', false, true]) {
			assert.throws(() => minutesFrom(empty), ActionError);
		}
	});
});
