import assert from 'node:assert/strict';
import { CHILD, SCHOOL_RULE, TABLET, timeLimitAnswer } from './fixtures.test';
import { CAP, deviceSupports } from './parse';
import { bonusShape, lockOverride } from './payloads';
import {
	dailyLimitWeek,
	describeTimeAt,
	deviceNextRestriction,
	gateWindows,
	parseTimeLimit,
	schoolDay,
	todayPolicyStates,
	type TodayWindows,
} from './schedule';
import { approvalOverlaps, domainPatterns, normalizeSite, parseSiteList } from './websites';

// Saturday 19 December 2026, 10:15
const now = new Date(2026, 11, 19, 10, 15);
const today = (h: number, m = 0): string => String(new Date(2026, 11, 19, h, m).getTime());

/**
 * A type-9 override row.
 *
 * @param id - override id
 * @param created - creation time (ms string)
 * @param payload - payload at [12]
 */
function window9(id: string, created: string, payload: unknown[]): unknown[] {
	return [id, created, 9, '', '', null, null, null, CHILD, null, null, null, payload];
}

describe('today and HA semantics', () => {
	it('lets the newest override of today decide bedtime and school time', () => {
		const answer = timeLimitAnswer([
			window9('11111111-0000-4000-8000-000000000001', today(8), [2, [20, 0], [7, 0], 'CAMQB6bedtime']),
			window9('11111111-0000-4000-8000-000000000002', today(9), [1, [20, 0], [7, 0], 'CAMQB6bedtime']),
			// an override of last week for the same weekday does not count
			window9('11111111-0000-4000-8000-000000000003', '1700000000000', [2, [20, 0], [7, 0], 'CAMQB6bedtime']),
			window9('11111111-0000-4000-8000-000000000004', today(9), [2, [9, 0], [23, 59], null, [6, SCHOOL_RULE]]),
		]);
		const info = parseTimeLimit(answer);
		// weekly: bedtime on, school time off
		assert.equal(info.bedtimeEnabled, true);
		assert.equal(info.schoolTimeEnabled, false);
		assert.deepEqual(todayPolicyStates(answer, info, now), {
			bedtimeEnabledToday: false,
			schoolTimeEnabledToday: true,
			schoolTimeTodayOverride: true,
		});
		const plain = timeLimitAnswer();
		assert.deepEqual(todayPolicyStates(plain, parseTimeLimit(plain), now), {
			bedtimeEnabledToday: true,
			schoolTimeEnabledToday: false,
		});
	});

	it('reads a missing revision as off and drops windows of a policy that is off today', () => {
		const answer = timeLimitAnswer() as unknown[][];
		answer[1][5] = [];
		const info = parseTimeLimit(answer);
		assert.equal(info.schoolTimeEnabled, false);
		assert.equal(info.bedtimeEnabled, false);
		assert.equal(parseTimeLimit(null).schoolTimeEnabled, undefined);
		const windows: TodayWindows = {
			bedtime: { enabledToday: true, active: true, start: 1, end: 2 },
			schooltime: { enabledToday: true, active: true, start: 1, end: 2 },
		};
		gateWindows(windows, undefined, false);
		assert.equal(windows.bedtime.active, true);
		assert.deepEqual(windows.schooltime, { enabledToday: false, active: false });
	});

	it("applies today's newest type-8 override to today's quota only", () => {
		const limit8 = (id: string, created: string, minutes: number, slot: string): unknown[] => [
			id,
			created,
			8,
			TABLET,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			[2, minutes, slot],
		];
		const answer = timeLimitAnswer([
			limit8('22222222-0000-4000-8000-000000000001', '1797000000000', 45, 'CAEQlimit6'),
			limit8('22222222-0000-4000-8000-000000000002', '1797000000001', 30, 'CAEQlimit2'),
		]);
		const info = parseTimeLimit(answer);
		let week = dailyLimitWeek(answer, info, 6);
		// the newest override is for Tuesday: it supersedes Saturday's, which is not applied
		assert.equal(week[5].effectiveMinutes, 180);
		assert.equal(week[5].overrideMinutes, 45);
		assert.equal(week[5].appliedOverride, false);
		week = dailyLimitWeek(answer, info, 2);
		assert.equal(week[1].effectiveMinutes, 30);
		assert.equal(week[1].appliedOverride, true);
		assert.equal(week[0].effectiveMinutes, 120);
	});

	it('reads a school day with a break as earliest start to latest end', () => {
		const answer = timeLimitAnswer() as unknown[][][];
		(answer[1][0][1] as unknown[]).push(['CAMQB1second', 1, 2, [13, 0], [16, 30], '1', '1', SCHOOL_RULE]);
		const info = parseTimeLimit(answer);
		const monday = schoolDay(info, 1)!;
		assert.deepEqual(
			[monday.start, monday.end, monday.windows],
			[
				[8, 0],
				[16, 30],
				['08:00-15:00', '13:00-16:30'],
			],
		);
		assert.equal(monday.firstSlot?.slotId, 'CAMQB1school');
		assert.equal(monday.lastSlot?.slotId, 'CAMQB1second');
		assert.deepEqual(schoolDay(info, 6), { enabled: false, windows: [] });
	});

	it('words the next restriction of a device like HA', () => {
		const info = parseTimeLimit(timeLimitAnswer());
		const none: TodayWindows = {
			bedtime: { enabledToday: false, active: false },
			schooltime: { enabledToday: false, active: false },
		};
		const running: TodayWindows = {
			...none,
			schooltime: { enabledToday: true, active: true, start: 0, end: new Date(2026, 11, 19, 13, 0).getTime() },
		};
		assert.equal(
			deviceNextRestriction(now, running, info, { remaining: null }).text,
			'School time (ends at 13:00)',
		);
		assert.deepEqual(
			deviceNextRestriction(now, none, info, { dailyLimitEnabled: true, remaining: 20 }).kind,
			'daily_limit',
		);
		// both windows still to come today: the earlier one is named, not always bedtime
		const later = (h: number): number => new Date(now.getTime()).setHours(h, 0, 0, 0);
		const both: TodayWindows = {
			bedtime: { enabledToday: true, active: false, start: later(23), end: later(23) + 3600000 },
			schooltime: { enabledToday: true, active: false, start: later(22), end: later(22) + 1800000 },
		};
		assert.equal(deviceNextRestriction(now, both, info, { remaining: null }).kind, 'school_time');
		// weekly schedule from tomorrow (Sunday) on: bedtime 20:00, school time is off for the week
		assert.equal(deviceNextRestriction(now, none, info, { remaining: null }).text, 'Bedtime tomorrow 20:00');
		assert.equal(describeTimeAt(new Date(2026, 11, 22, 8, 0).getTime(), now), 'Tue 08:00');
		assert.equal(describeTimeAt(new Date(2026, 11, 20, 0, 0).getTime(), now), 'at 00:00');
	});

	it('gates commands by capabilities and builds lock and bonus like HA', () => {
		assert.equal(deviceSupports([], CAP.ring), true);
		assert.equal(deviceSupports(['capabilityAppActivity'], CAP.ring), false);
		assert.deepEqual(lockOverride(TABLET, true, false), [null, null, 1, TABLET]);
		assert.equal(bonusShape('x'.repeat(60)), 'chromeos');
		assert.equal(bonusShape('x'.repeat(59)), 'android');
	});

	it('checks site patterns and lists like HA', () => {
		assert.equal(normalizeSite(' Example.COM/ '), 'example.com');
		assert.equal(normalizeSite('https://example.com'), 'example.com');
		assert.equal(normalizeSite('https://example.com/path?a=1'), 'https://example.com/path?a=1');
		assert.equal(normalizeSite('*.example.*'), '*.example.*');
		assert.throws(() => normalizeSite('ex*ample.com'));
		assert.throws(() => normalizeSite('ftp://example.com'));
		assert.deepEqual(domainPatterns('example.com'), ['*.example.com', 'example.com']);
		assert.equal(approvalOverlaps('www.example.com', 'example.com'), true);
		assert.equal(approvalOverlaps('*.example.*', 'example.org'), true);
		assert.equal(approvalOverlaps('other.com', 'example.com'), false);
		const ignored: string[] = [];
		assert.deepEqual(parseSiteList('a.com\n0.0.0.0 b.com # x\na.com\n*.c.com\n1.1.1.1\nco.uk', ignored), [
			'a.com',
			'b.com',
		]);
		assert.deepEqual(ignored, ['*.c.com', '1.1.1.1', 'co.uk']);
	});
});
