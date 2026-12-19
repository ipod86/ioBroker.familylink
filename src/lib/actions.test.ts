import assert from 'node:assert/strict';
import { ActionError, FamilyLinkActions, type ActionApi } from './actions';
import { appliedRow, BEDTIME_RULE, CHILD, SCHOOL_RULE, TABLET, timeLimitAnswer } from './fixtures.test';

type Call = [string, ...unknown[]];

/**
 * Records the calls instead of sending them to Google.
 *
 * @param timeLimit - answer of getTimeLimit
 * @param applied - answer of getAppliedTimeLimits
 */
function fakeApi(
	timeLimit: unknown = timeLimitAnswer(),
	applied: unknown = [[null, '1'], [appliedRow(TABLET)]],
): { api: ActionApi; calls: Call[] } {
	const calls: Call[] = [];
	const record =
		(name: string) =>
		(...args: unknown[]): Promise<void> => {
			calls.push([name, ...args]);
			return Promise.resolve();
		};
	const api: ActionApi = {
		getTimeLimit: () => Promise.resolve(timeLimit),
		getAppliedTimeLimits: () => Promise.resolve(applied),
		createOverrides: record('createOverrides'),
		deleteOverride: record('deleteOverride'),
		updateTimeLimit: (childId, body, methodParam = true) => record('updateTimeLimit')(childId, body, methodParam),
		updateAppRestrictions: record('updateAppRestrictions'),
		ringDevice: record('ringDevice'),
		setContactRestriction: record('setContactRestriction'),
		performSettingAction: record('performSettingAction'),
		updateWebsites: record('updateWebsites'),
	};
	return { api, calls };
}

// Saturday 19 December 2026, 10:15
const now = (): Date => new Date(2026, 11, 19, 10, 15);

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

	it('writes limits with the slot ids of the account', async () => {
		const { api, calls } = fakeApi();
		const actions = new FamilyLinkActions(api, now);
		await actions.setWeeklyDailyLimit(CHILD, 2, 90);
		// the global switch is off and stays off
		assert.deepEqual(calls[0][2], [null, CHILD, [null, [[1, null, null, [['CAEQlimit2', 90]]]]], null, [1]]);
		await actions.setTodayDailyLimit(CHILD, TABLET, 45);
		assert.deepEqual((calls[1][2] as unknown[][])[0][11], [2, 45, 'CAEQlimit6']);
		await assert.rejects(actions.setTodayDailyLimit(CHILD, TABLET, 2000), ActionError);
	});

	it('changes weekly windows and keeps the other end', async () => {
		const { api, calls } = fakeApi();
		const actions = new FamilyLinkActions(api, now);
		await actions.setWeeklyBedtime(CHILD, 3, [21, 15]);
		assert.deepEqual(calls[0], [
			'updateTimeLimit',
			CHILD,
			[null, CHILD, [[null, null, null, [['CAMQB3bedtime', [21, 15], [7, 0]]]], null, null, null, []], null, [1]],
			false,
		]);
		await actions.setWeeklySchoolTime(CHILD, 1, undefined, [13, 0]);
		assert.deepEqual((calls[1][2] as unknown[][])[2], [
			[null, null, null, [['CAMQB1school', [8, 0], [13, 0]]]],
			null,
			null,
			null,
			[],
		]);
		await assert.rejects(actions.setWeeklySchoolTime(CHILD, 1, [14, 0], [13, 0]), ActionError);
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
		const { api, calls } = fakeApi();
		const actions = new FamilyLinkActions(api, now);
		await actions.setAppBlocked(CHILD, 'com.a', true);
		await actions.setAppLimit(CHILD, 'com.a', -5);
		await actions.setAppAlwaysAllowed(CHILD, 'com.a', true);
		await actions.ring(CHILD, TABLET);
		await actions.setContactRestriction(CHILD, 4);
		await actions.setWebFilter(CHILD, 'filtered');
		await actions.changeSite(CHILD, 'allow', 'a.com', { approved: [], blocked: ['a.com'] });
		await actions.changeSite(CHILD, 'remove', 'b.com', { approved: ['b.com'], blocked: [] });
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
		assert.deepEqual(calls[6][2], {
			insertedWebsiteExceptions: [{ pattern: 'a.com', exceptionType: 'ALLOW' }],
			removedWebsiteExceptions: [{ pattern: 'a.com', exceptionType: 'BLOCK' }],
		});
		assert.deepEqual(calls[7][2], {
			insertedWebsiteExceptions: [],
			removedWebsiteExceptions: [{ pattern: 'b.com', exceptionType: 'ALLOW' }],
		});
		await assert.rejects(actions.setContactRestriction(CHILD, 2), ActionError);
		await assert.rejects(actions.setWebFilter(CHILD, 'off'), ActionError);
		await assert.rejects(actions.changeSite(CHILD, 'remove', 'c.com', { approved: [], blocked: [] }), ActionError);
		await assert.rejects(actions.setPlaySetting(CHILD, 'appsRating', '4'), ActionError);
	});
});
