import assert from 'node:assert/strict';
import {
	parseAppliedLimits,
	parseChildren,
	parseDevices,
	parseLocation,
	parseScreenTime,
	remainingMinutes,
	dailyLimitRemaining,
	appsPerDevice,
	formatDuration,
	parseApps,
	parseContactRestriction,
	contactLevel,
	parseDeviceDetails,
	parsePlayCategory,
	parseSettingChoice,
	parseWebsites,
	parseNotifications,
	parseRequests,
	screenTimeHistory,
} from './parse';
import { WEB_FILTER_READ_NAMES } from './payloads';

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
		assert.deepEqual(
			parseChildren(data).map(c => ({ id: c.id, name: c.name })),
			[
				{ id: '2', name: 'Kid One' },
				{ id: '3', name: '3' },
			],
		);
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
		assert.deepEqual(parseChildren(positional), [{ id: '11', name: 'Kid Two', email: 'mail', role: 'child' }]);
	});

	it('reads devices and app names', () => {
		const data = {
			deviceInfo: [
				{
					deviceId: 'd1',
					displayInfo: { friendlyName: 'Tablet', model: 'Pad 2', lastActivityTimeMillis: '1700000000000' },
					capabilityInfo: { capabilities: ['capabilityRing', 7] },
				},
				{ deviceId: 'd2', displayInfo: { model: 'A17' } },
				{ displayInfo: {} },
			],
			apps: [{ packageName: 'com.a', title: 'App A' }, { packageName: 'com.b' }],
		};
		assert.deepEqual(parseDevices(data), [
			{ id: 'd1', name: 'Tablet', model: 'Pad 2', lastActivity: 1700000000000, capabilities: ['capabilityRing'] },
			{ id: 'd2', name: 'A17', model: 'A17', lastActivity: 0, capabilities: [] },
		]);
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
		assert.deepEqual(result.perDeviceApp, { d1: { 'com.a': 600, 'com.b': 120 }, d2: { 'com.a': 300.5 } });
	});

	it('builds the screen time history of the last days, oldest first, with empty days', () => {
		const session = (day: number, usage: string, device = 'd1', app = 'com.a'): Record<string, unknown> => ({
			usage,
			appId: { androidAppPackageName: app },
			deviceMudId: device,
			date: { year: 2026, month: 12, day },
		});
		const data = {
			appUsageSessions: [
				session(20, '600s'),
				session(20, '60s', 'd2', 'com.b'),
				session(18, '120s'),
				session(10, '999s'),
			],
		};
		const days = screenTimeHistory(data, new Date(2026, 11, 20, 9, 0), 3);
		assert.deepEqual(
			days.map(d => [d.date, d.total]),
			[
				['2026-12-18', 120],
				['2026-12-19', 0],
				['2026-12-20', 660],
			],
		);
		assert.deepEqual(days[2].perDevice, { d1: 600, d2: 60 });
		assert.deepEqual(days[2].perApp, { 'com.a': 600, 'com.b': 60 });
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
			usageDayStart: undefined,
			usageDayEnd: undefined,
		});
		assert.equal(remainingMinutes(result[0]), 90);
		assert.equal(dailyLimitRemaining(result[0]), 90);
		// HA: no remaining time while the daily limit is off, a bonus replaces the rest of the limit
		assert.equal(remainingMinutes({ ...result[0], dailyLimitEnabled: false, bonusMinutes: 20 }), null);
		assert.equal(remainingMinutes({ ...result[0], bonusMinutes: 20 }), 20);
		assert.equal(dailyLimitRemaining({ ...result[0], bonusMinutes: 20, usedMinutes: 150 }), 0);
		assert.equal(result[1].deviceId, 'bonus-device');
		assert.equal(result[1].locked, false);
		assert.equal(result[1].bonusMinutes, 20);
		assert.ok(result[1].bonusOverrideId);
		// no daily limit on this device: HA shows no remaining time, the bonus is in bonusMinutes
		assert.equal(remainingMinutes(result[1]), result[1].dailyLimitEnabled ? 20 : null);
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
			batteryState: 1,
			placeId: '',
			placeName: '',
			placeAddress: '',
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
	it('reads the apps with their settings and groups them per device', () => {
		const data = {
			apps: [
				{
					packageName: 'com.z',
					title: 'Zebra',
					supervisionSetting: { hidden: true, hiddenSetExplicitly: true },
					installTimeMillis: '1797450282600',
					deviceIds: ['tab', 'phone'],
				},
				{
					packageName: 'com.a',
					title: 'Alpha',
					supervisionSetting: { alwaysAllowedAppInfo: { alwaysAllowedState: 'alwaysAllowedStateEnabled' } },
					deviceIds: ['tab'],
					supervisionCapabilities: ['capabilityBlock'],
				},
				{
					packageName: 'com.l',
					title: 'Limited',
					supervisionSetting: { usageLimit: { dailyUsageLimitMins: 30, enabled: true } },
					deviceIds: ['phone'],
				},
				{ title: 'no package' },
			],
		};
		const apps = parseApps(data);
		assert.deepEqual(
			apps.map(a => [a.packageName, a.blocked, a.alwaysAllowed, a.limitMinutes]),
			[
				['com.z', true, false, undefined],
				['com.a', false, true, undefined],
				['com.l', false, false, 30],
			],
		);
		assert.equal(apps[0].installTime, 1797450282600);
		// a switched off limit is no own limit
		const off = parseApps({
			apps: [
				{
					packageName: 'com.o',
					supervisionSetting: { usageLimit: { dailyUsageLimitMins: 30, enabled: false } },
				},
			],
		});
		assert.equal(off[0].limitMinutes, undefined);

		const grouped = appsPerDevice(apps, { tab: { 'com.z': 125 }, phone: { 'com.l': 600 } });
		assert.deepEqual(
			grouped.get('tab')?.map(a => a.name),
			['Alpha', 'Zebra'],
		);
		assert.deepEqual(grouped.get('tab')?.[1], {
			app: 'com.z',
			name: 'Zebra',
			blocked: true,
			alwaysAllowed: false,
			dailyLimit: null,
			minutesToday: 2,
			installed: 1797450282600,
			icon: '',
		});
		assert.deepEqual(
			grouped.get('phone')?.map(a => [a.app, a.minutesToday, a.dailyLimit]),
			[
				['com.l', 10, 30],
				['com.z', 0, null],
			],
		);
		assert.equal(grouped.has('other'), false);
	});

	it('reads device details, contacts, web and Play settings', () => {
		const device: unknown[] = new Array(23).fill(null);
		device[0] = 'tab';
		device[9] = [
			['user', 'BP2A.250605.031', 'Vendor/model/dev:16/BP2A.250605.031/1:user/release-keys', []],
			36,
			['26.49.34 (260400-1)', '1', 26, 1],
		];
		device[11] = [
			'Europe/Berlin',
			['kid@example.com'],
			null,
			null,
			0,
			3,
			'1',
			[['no_factory_reset'], ['no_add_user']],
		];
		device[22] = [99, 1];
		assert.deepEqual(
			parseDeviceDetails([
				[null, '1'],
				[device, ['no-details']],
			]),
			[
				{
					id: 'tab',
					battery: 99,
					androidVersion: '16',
					build: 'BP2A.250605.031',
					timezone: 'Europe/Berlin',
					restrictions: ['no_factory_reset', 'no_add_user'],
					playServices: '26.49.34 (260400-1)',
					batteryState: 1,
					lastSync: undefined,
					lastUsageUpload: undefined,
				},
				{
					id: 'no-details',
					battery: undefined,
					androidVersion: '',
					build: '',
					timezone: '',
					restrictions: [],
					playServices: '',
					batteryState: undefined,
					lastSync: undefined,
					lastUsageUpload: undefined,
				},
			],
		);
		assert.equal(parseContactRestriction([[null, '1'], null, 3, 'DE', '0']), 3);
		assert.equal(parseContactRestriction({}), undefined);
		assert.equal(contactLevel(0), 1);
		assert.equal(contactLevel(4), 4);
		assert.equal(contactLevel(undefined), null);
		assert.deepEqual(
			parseWebsites(
				{
					filterLevel: 'safeSites',
					explicitWebsiteExceptions: [
						{ pattern: 'a.com', exceptionType: 'allow' },
						{ pattern: 'b.com', exceptionType: 'BLOCK' },
						{ exceptionType: 'allow' },
					],
				},
				WEB_FILTER_READ_NAMES,
			),
			{ filterLevel: 'filtered', approved: ['a.com'], blocked: ['b.com'] },
		);
		const option = (value: string, label: string): unknown[] => [
			value,
			null,
			null,
			null,
			null,
			null,
			null,
			[null, null, null, null, null, [[label]]],
		];
		const settings = [
			[
				[['11', 'apps-category', ['100']]],
				[
					['7', null, ['100']],
					null,
					null,
					null,
					['3', [option('4', 'All content'), option('3', 'Only paid content')]],
				],
			],
		];
		assert.deepEqual(parseSettingChoice(settings, '7'), {
			value: '3',
			options: { 4: 'All content', 3: 'Only paid content' },
		});
		assert.equal(parseSettingChoice(settings, '13'), undefined);
		assert.equal(parsePlayCategory(settings), 'apps-category');
		assert.equal(formatDuration(125), '2:05');
		assert.equal(formatDuration(0), '0:00');
	});
	it('reads the notifications', () => {
		const note = (id: string, sec: string, title: string, text: string, link: string | null): unknown[] => [
			id,
			[sec, 178000000],
			[title, [8, [10]]],
			[text, [9, [13]]],
			'100',
			'100',
			2,
			link ? [null, [[link]]] : null,
		];
		const data = [
			null,
			[
				note('a', '1797450080', 'New app installed', 'Kid installed Some App', '/member/100/app/com.some'),
				note('b', '1797591562', 'Kid left School ', '18 Dec 11:59', '/member/100/location/map'),
				['broken'],
			],
			[['100', 'Kid', 1]],
		];
		assert.deepEqual(parseNotifications(data), [
			{
				id: 'b',
				typeCode: 2,
				time: 1797591562178,
				title: 'Kid left School',
				text: '18 Dec 11:59',
				childId: '100',
				link: '/member/100/location/map',
			},
			{
				id: 'a',
				typeCode: 2,
				time: 1797450080178,
				title: 'New app installed',
				text: 'Kid installed Some App',
				childId: '100',
				link: '/member/100/app/com.some',
			},
		]);
		assert.deepEqual(parseNotifications(null), []);
	});
	it('parseRequests reads the open requests with the Play approval id', () => {
		const element = [
			'elem1',
			['1797754394', 256000000],
			['<span aria-label="Kid wants you to approve Some &amp; App.">Some &amp; App</span>', [8, [10]]],
			['<span aria-label="The App is Free.">App • Free</span>', [9, [13]]],
			'100',
			'100',
			1,
			[null, [['/member/100/approval/3-1-com.some-1797754394256']]],
			[
				['Deny', null, [null, [['3-1-com.some-1797754394256', '100'], 4]], [148453], 'Deny Some App'],
				['Review', [['/member/100/approval/3-1-com.some-1797754394256']], null, [148454], 'Review'],
			],
			[['https://example.com/icon.png', null, '48', '48']],
			['1797840794', 256000000],
		];
		const other = ['elem2', ['1797754000', 0], ['Something else', [8]], ['', [9]], '100', '100', 1, null];
		assert.deepEqual(parseRequests([[element, other], [], []]), [
			{
				elementId: 'elem1',
				approvalId: '3-1-com.some-1797754394256',
				childId: '100',
				time: 1797754394256,
				expires: 1797840794000,
				name: 'Some & App',
				detail: 'App • Free',
				title: 'Kid wants you to approve Some & App.',
				icon: 'https://example.com/icon.png',
				link: '/member/100/approval/3-1-com.some-1797754394256',
			},
			{
				elementId: 'elem2',
				approvalId: '',
				childId: '100',
				time: 1797754000000,
				expires: undefined,
				name: 'Something else',
				detail: '',
				title: 'Something else',
				icon: '',
				link: '',
			},
		]);
		assert.deepEqual(parseRequests(null), []);
	});
});
