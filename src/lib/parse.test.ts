import assert from 'node:assert/strict';
import {
	parseAppliedLimits,
	parseAppNames,
	parseChildren,
	parseDevices,
	parseLocation,
	parseScreenTime,
	remainingMinutes,
} from './parse';

describe('parse', () => {
	it('lists only supervised children', () => {
		const data = {
			members: [
				{
					userId: '1',
					profile: { displayName: 'Parent' },
					memberSupervisionInfo: { isSupervisedMember: false },
				},
				{
					userId: '2',
					profile: { displayName: 'Kid One' },
					memberSupervisionInfo: { isSupervisedMember: true },
				},
				{ userId: '3', memberSupervisionInfo: { isSupervisedMember: true } },
				{ profile: { displayName: 'No id' }, memberSupervisionInfo: { isSupervisedMember: true } },
			],
		};
		assert.deepEqual(parseChildren(data), [
			{ id: '2', name: 'Kid One' },
			{ id: '3', name: '3' },
		]);
		assert.deepEqual(parseChildren(null), []);
		assert.deepEqual(parseChildren([1, 2]), []);
		const positional = [
			[
				['10', null, 1, ['Parent', null, 'url', 'mail']],
				['11', null, 4, ['Kid Two', null, 'url', 'mail']],
			],
			[null, '1'],
			'10',
		];
		assert.deepEqual(parseChildren(positional), [{ id: '11', name: 'Kid Two' }]);
	});

	it('reads devices and app names', () => {
		const data = {
			deviceInfo: [
				{
					deviceId: 'd1',
					displayInfo: { friendlyName: 'Tablet', model: 'Pad 2', lastActivityTimeMillis: '1700000000000' },
				},
				{ deviceId: 'd2', displayInfo: { model: 'A17' } },
				{ displayInfo: {} },
			],
			apps: [{ packageName: 'com.a', title: 'App A' }, { packageName: 'com.b' }],
		};
		assert.deepEqual(parseDevices(data), [
			{ id: 'd1', name: 'Tablet', model: 'Pad 2', lastActivity: 1700000000000 },
			{ id: 'd2', name: 'A17', model: 'A17', lastActivity: 0 },
		]);
		assert.deepEqual(parseAppNames(data), { 'com.a': 'App A' });
	});

	it('sums up the screen time of one day per device and app', () => {
		const day = new Date(2026, 11, 19, 15, 0);
		const session = (d: number, usage: string, device: string, pkg: string): Record<string, unknown> => ({
			date: { year: 2026, month: 12, day: d },
			usage,
			deviceMudId: device,
			appId: { androidAppPackageName: pkg },
		});
		const data = {
			appUsageSessions: [
				session(19, '600s', 'd1', 'com.a'),
				session(19, '300.5s', 'd2', 'com.a'),
				session(19, '120s', 'd1', 'com.b'),
				session(18, '999s', 'd1', 'com.a'),
				session(19, 'garbage', 'd1', 'com.a'),
			],
		};
		const result = parseScreenTime(data, day);
		assert.equal(result.total, 1020.5);
		assert.deepEqual(result.perDevice, { d1: 720, d2: 300.5 });
		assert.deepEqual(result.perApp, { 'com.a': 900.5, 'com.b': 120 });
	});

	it('reads lock, used time, daily limit and bonus from the applied limits', () => {
		// Saturday 2026-12-19 = weekday 6
		const now = new Date(2026, 11, 19, 15, 0);
		const row = (override: unknown, extra: Record<number, unknown>): unknown[] => {
			const r: unknown[] = new Array(26).fill(null);
			r[0] = override;
			for (const [k, v] of Object.entries(extra)) {
				r[Number(k)] = v;
			}
			return r;
		};
		const created = String(now.getTime() - 10 * 60000);
		const data = [
			null,
			[
				row([null, null, 1, 'locked-device'], {
					3: ['CAEQBg', 6, 2, 120, 0, 0],
					20: '1800000',
					30: ['CAEQBg', 6, 2, 300, 0, 0],
				}),
				row(
					[
						'ov',
						created,
						10,
						'bonus-device',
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
					],
					{ 20: '600000' },
				),
				row(null, { 4: ['CAEQBQ', 5, 2, 60, 0, 0], 25: 'free-device' }),
				['too', 'short'],
			],
		];
		const result = parseAppliedLimits(data, now);
		assert.equal(result.length, 3);
		assert.deepEqual(result[0], {
			deviceId: 'locked-device',
			locked: true,
			usedMinutes: 30,
			dailyLimitEnabled: true,
			dailyLimitMinutes: 120,
			bonusMinutes: 0,
		});
		assert.equal(remainingMinutes(result[0]), 90);
		assert.equal(result[1].deviceId, 'bonus-device');
		assert.equal(result[1].locked, false);
		assert.equal(result[1].bonusMinutes, 20);
		assert.equal(remainingMinutes(result[1]), 20);
		assert.equal(result[2].deviceId, 'free-device');
		assert.equal(result[2].dailyLimitEnabled, undefined);
		assert.equal(remainingMinutes(result[2]), null);
		assert.deepEqual(parseAppliedLimits({}, now), []);
	});

	it('reads the location', () => {
		const data = [
			[null, '1'],
			[
				'child',
				1,
				[[50.1, 8.2], '1766150000000', '12', '300000', null, 'Some street 1', 'dev', null, [64, 1]],
				null,
				1,
			],
		];
		assert.deepEqual(parseLocation(data), {
			latitude: 50.1,
			longitude: 8.2,
			accuracy: 12,
			timestamp: 1766150000000,
			address: 'Some street 1',
			sourceDeviceId: 'dev',
			battery: 64,
		});
		assert.equal(
			parseLocation([
				[null, '1'],
				['child', 1],
			]),
			undefined,
		);
		assert.equal(parseLocation(null), undefined);
	});
});
