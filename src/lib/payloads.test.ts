import assert from 'node:assert/strict';
import * as p from './payloads';

const C = '100';

describe('payloads (copied from HAFamilyLink)', () => {
	it('builds the override rows', () => {
		assert.deepEqual(p.batchCreate(C, [p.lockOverride('dev', true)]), [null, C, [[null, null, 7, 'dev']], [1]]);
		assert.deepEqual(p.lockOverride('dev', false), [null, null, 4, 'dev']);
		const android = p.bonusOverride('dev', 30);
		assert.equal(android[2], 10);
		assert.deepEqual(android[13], [['1800', 0]]);
		assert.equal(android.length, 14);
		const chromeOs = p.bonusOverride('x'.repeat(61), 15);
		assert.equal(chromeOs[2], 6);
		assert.deepEqual(chromeOs[10], ['900000']);
		assert.equal(chromeOs.length, 11);
		assert.deepEqual(p.dailyLimitTodayOverride('dev', 90, 'CAEQBg'), [
			null,
			null,
			8,
			'dev',
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			[2, 90, 'CAEQBg'],
		]);
		const bedtime = p.bedtimeTodayOverride(false, [21, 30], [7, 0], 'CAEQBg');
		assert.equal(bedtime[2], 9);
		assert.equal(bedtime.length, 13);
		assert.deepEqual(bedtime[12], [1, [21, 30], [7, 0], 'CAEQBg']);
		const school = p.schoolTimeTodayOverride(true, [10, 15], [23, 59], 6, 'rule');
		assert.equal(school.length, 13);
		assert.deepEqual(school[12], [2, [10, 15], [23, 59], null, [6, 'rule']]);
	});

	it('builds the timeLimit updates', () => {
		assert.deepEqual(p.weeklyPolicyUpdate(C, 'rule', true), [
			null,
			C,
			[[null, null, null, null], null, null, null, [null, [['rule', 2]]]],
			null,
			[1],
		]);
		assert.deepEqual(p.dailyLimitSwitchUpdate(C, false), [null, C, [null, [[1, null, null, null]]], null, [1]]);
		assert.deepEqual(p.weeklyDailyLimitUpdate(C, 'CAEQAQ', 120, false), [
			null,
			C,
			[null, [[1, null, null, [['CAEQAQ', 120]]]]],
			null,
			[1],
		]);
		assert.deepEqual(p.weeklyWindowUpdate(C, 'CAMQx', [20, 45], [7, 30]), [
			null,
			C,
			[[null, null, null, [['CAMQx', [20, 45], [7, 30]]]], null, null, null, []],
			null,
			[1],
		]);
		assert.deepEqual(p.downtimeUnlimitedAppsUpdate(C, false), [
			null,
			C,
			[null, null, null, null, [null, null, [[0, 1]]]],
			null,
			[1],
		]);
	});

	it('builds app, device, contact, web and Play bodies', () => {
		assert.deepEqual(p.appBlockUpdate(C, 'com.a', true), [C, [[['com.a'], [1]]]]);
		assert.deepEqual(p.appBlockUpdate(C, 'com.a', false), [C, [[['com.a'], []]]]);
		assert.deepEqual(p.appLimitUpdate(C, 'com.a', 45), [C, [[['com.a'], null, [45, 1]]]]);
		assert.deepEqual(p.appLimitUpdate(C, 'com.a', 0), [C, [[['com.a'], null, [0, 1]]]]);
		assert.deepEqual(p.appLimitUpdate(C, 'com.a', -1), [C, [[['com.a']]]]);
		assert.deepEqual(p.appLimitUpdate(C, 'com.a', -2), [C, [[['com.a'], null, null, [1]]]]);
		assert.deepEqual(p.ringDevice(C, 'dev'), [null, C, 'dev', [2, null, 'dev', 0]]);
		assert.deepEqual(p.contactRestrictionUpdate(C, 3), [null, C, null, null, 3]);
		assert.deepEqual(p.webFilterAction(C, 'approved_only'), [
			null,
			[[1, ['124', null, [C]], '2']],
			[[1, 3, 4, 5, 6], 1],
		]);
		assert.deepEqual(p.settingResourcesRead(C, [['2', null]]), [null, [['2', null, [C]]], [[1, 3, 4, 5, 6], 1]]);
		assert.deepEqual(p.playSettingAction(C, '13', 'cat', '4'), [
			null,
			[[1, ['13', 'cat', [C]], '4']],
			[[1, 3, 4, 5, 6], 1],
		]);
		assert.deepEqual(p.websiteUpdate([['a.com', 'ALLOW']], [['a.com', 'BLOCK']]), {
			insertedWebsiteExceptions: [{ pattern: 'a.com', exceptionType: 'ALLOW' }],
			removedWebsiteExceptions: [{ pattern: 'a.com', exceptionType: 'BLOCK' }],
		});
	});
	it('answerRequest builds the UpdateNotificationElementRequest of the web app', () => {
		assert.deepEqual(p.answerRequest('e1', 'a1', '100', true), ['me', 'e1', [null, [['a1', '100'], 3]]]);
		assert.deepEqual(p.answerRequest('e1', 'a1', '100', false), ['me', 'e1', [null, [['a1', '100'], 4]]]);
	});
});
