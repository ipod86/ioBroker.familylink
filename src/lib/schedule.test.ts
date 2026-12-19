import assert from 'node:assert/strict';
import { appliedRow, BEDTIME_RULE, PHONE, SCHOOL_RULE, TABLET, timeLimitAnswer } from './fixtures.test';
import {
	bedtimeSlotId,
	bonusOverrideIds,
	classifyWindow,
	dailyLimitOverrideIds,
	dailyLimitSlotId,
	findOverrides,
	formatHm,
	isoWeekday,
	nextRestriction,
	parseHm,
	parseTimeLimit,
	parseTodayWindows,
	schoolTimeOverrideIds,
	slotRuleType,
} from './schedule';

// Saturday, 19 December 2026
const saturday = (h: number, m = 0): Date => new Date(2026, 11, 19, h, m);

describe('schedule', () => {
	it('reads switches, windows, daily limits and the downtime setting', () => {
		const info = parseTimeLimit(timeLimitAnswer());
		assert.equal(info.bedtimeRuleId, BEDTIME_RULE);
		assert.equal(info.schoolRuleId, SCHOOL_RULE);
		assert.equal(info.bedtimeEnabled, true);
		assert.equal(info.schoolTimeEnabled, false);
		assert.equal(info.dailyLimitEnabled, false);
		assert.equal(info.downtimeUnlimitedApps, true);
		assert.equal(info.bedtime.length, 7);
		assert.equal(info.schoolTime.length, 7);
		assert.deepEqual(info.bedtime[0], {
			slotId: 'CAMQB1bedtime',
			day: 1,
			enabled: true,
			start: [20, 0],
			end: [7, 0],
		});
		assert.equal(info.schoolTime[5].enabled, false);
		assert.deepEqual(
			info.dailyLimit.map(d => d.minutes),
			[120, 120, 120, 120, 120, 180, 180],
		);
		assert.equal(dailyLimitSlotId(info, 3), 'CAEQlimit3');
		assert.equal(bedtimeSlotId(info, 3), 'CAMQB3bedtime');
		// fallback to the static codes
		assert.equal(dailyLimitSlotId(parseTimeLimit(null), 1), 'CAEQAQ');
		assert.deepEqual(parseTimeLimit('garbage'), { bedtime: [], schoolTime: [], dailyLimit: [] });
	});

	it('tells bedtime from school time', () => {
		assert.equal(slotRuleType('CAEQAQ'), 1);
		assert.equal(slotRuleType('CAMQASIkZTQ3'), 3);
		assert.equal(slotRuleType('uuid-like'), undefined);
		// policy id beats the key prefix (newer downtime model keys bedtime CAMQ)
		assert.equal(
			classifyWindow(['CAMQASIk', 1, 2, [8, 0], [13, 0], '', '', BEDTIME_RULE], BEDTIME_RULE),
			'bedtime',
		);
		assert.equal(classifyWindow(['CAEQAQ', 1, 2, [21, 0], [7, 0]]), 'bedtime');
		assert.equal(classifyWindow(['CAMQASIk', 1, 2, [8, 0], [13, 0]]), 'schooltime');
	});

	it('finds overrides', () => {
		const created = String(saturday(9).getTime());
		const old = String(saturday(9).getTime() - 2 * 86400000);
		const raw = timeLimitAnswer([
			['aaaaaaaa-0000-4000-8000-000000000001', created, 10, TABLET, null],
			['aaaaaaaa-0000-4000-8000-000000000002', old, 10, TABLET, null],
			['aaaaaaaa-0000-4000-8000-000000000003', created, 6, PHONE, null],
			['aaaaaaaa-0000-4000-8000-000000000004', old, 8, TABLET, null, null, null, null, [2, 60, 'CAEQlimit6']],
			[
				'aaaaaaaa-0000-4000-8000-000000000005',
				created,
				9,
				'',
				'',
				null,
				null,
				null,
				'100',
				null,
				null,
				null,
				[1, [9, 0], [23, 59], null, [6, SCHOOL_RULE]],
			],
		]);
		const overrides = findOverrides(raw);
		// the revision rows [uuid, type, state, [..]] are no overrides
		assert.equal(overrides.length, 5);
		const midnight = saturday(0).getTime();
		assert.deepEqual(bonusOverrideIds(overrides, TABLET, midnight), ['aaaaaaaa-0000-4000-8000-000000000001']);
		assert.deepEqual(bonusOverrideIds(overrides, PHONE, midnight), ['aaaaaaaa-0000-4000-8000-000000000003']);
		assert.deepEqual(dailyLimitOverrideIds(overrides), ['aaaaaaaa-0000-4000-8000-000000000004']);
		assert.deepEqual(schoolTimeOverrideIds(overrides, SCHOOL_RULE, 6), ['aaaaaaaa-0000-4000-8000-000000000005']);
		assert.deepEqual(schoolTimeOverrideIds(overrides, SCHOOL_RULE, 5), []);
	});

	it('reads the windows of today from appliedTimeLimits', () => {
		const info = parseTimeLimit(timeLimitAnswer());
		const evening = parseTodayWindows(appliedRow(TABLET), saturday(21), info);
		assert.equal(evening.bedtime.enabledToday, true);
		assert.equal(evening.bedtime.active, true);
		assert.equal(evening.bedtime.start, saturday(20).getTime());
		assert.equal(evening.bedtime.end, new Date(2026, 11, 20, 7, 0).getTime());
		// school time row of today is switched off
		assert.equal(evening.schooltime.enabledToday, false);
		assert.equal(evening.schooltime.active, false);

		const morning = parseTodayWindows(appliedRow(TABLET), saturday(6, 30), info);
		assert.equal(morning.bedtime.active, true);
		assert.equal(morning.bedtime.start, new Date(2026, 11, 18, 20, 0).getTime());

		const noon = parseTodayWindows(appliedRow(TABLET), saturday(12), info);
		assert.equal(noon.bedtime.active, false);
		assert.equal(noon.bedtime.enabledToday, true);
	});

	it('finds the next restriction', () => {
		const info = parseTimeLimit(timeLimitAnswer());
		const noon = saturday(12);
		const next = nextRestriction(noon, parseTodayWindows(appliedRow(TABLET), noon, info), info);
		assert.deepEqual(next, {
			kind: 'bedtime',
			start: saturday(20).getTime(),
			end: new Date(2026, 11, 20, 7, 0).getTime(),
		});
		// during bedtime: tomorrow's bedtime (school time is switched off weekly)
		const night = saturday(22);
		const later = nextRestriction(night, parseTodayWindows(appliedRow(TABLET), night, info), info);
		assert.equal(later?.kind, 'bedtime');
		assert.equal(later?.start, new Date(2026, 11, 20, 20, 0).getTime());
		// nothing switched on
		const off = { ...info, bedtimeEnabled: false };
		assert.equal(
			nextRestriction(
				night,
				{ bedtime: { enabledToday: false, active: false }, schooltime: { enabledToday: false, active: false } },
				off,
			),
			undefined,
		);
	});

	it('handles times', () => {
		assert.deepEqual(parseHm('7:05'), [7, 5]);
		assert.deepEqual(parseHm(' 21:30 '), [21, 30]);
		assert.equal(parseHm('24:00'), undefined);
		assert.equal(parseHm('12'), undefined);
		assert.equal(parseHm(1230), undefined);
		assert.equal(formatHm([7, 5]), '07:05');
		assert.equal(isoWeekday(saturday(1)), 6);
		assert.equal(isoWeekday(new Date(2026, 11, 20)), 7);
		assert.equal(isoWeekday(new Date(2026, 11, 21)), 1);
	});
});
