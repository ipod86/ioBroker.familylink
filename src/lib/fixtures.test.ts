/**
 * Anonymized answers of the Family Link API, shaped like live answers (December 2026).
 * Account specific policy ids, newer downtime model: bedtime slots use CAMQ keys too.
 */

/** Policy id of bedtime of the test account. */
export const BEDTIME_RULE = 'aaaa0001-0000-4000-8000-000000000001';
/** Policy id of school time of the test account. */
export const SCHOOL_RULE = 'aaaa0002-0000-4000-8000-000000000002';
/** Child id. */
export const CHILD = '100000000000000000001';
/** Tablet. */
export const TABLET = 'aannnppatabletaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
/** Phone. */
export const PHONE = 'aannnppaphoneaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const bedtimeRow = (day: number, key: string): unknown[] => [
	key,
	day,
	2,
	[20, 0],
	[7, 0],
	'1786815392332',
	'1786815392332',
	BEDTIME_RULE,
];
const schoolRow = (day: number, key: string, flag: number): unknown[] => [
	key,
	day,
	flag,
	[8, 0],
	[15, 0],
	'1786830366386',
	'1786830366386',
	SCHOOL_RULE,
];

/**
 * timeLimit answer: bedtime 20:00-07:00 every day, school 08:00-15:00 Mon-Fri, daily limit 120 min, switched off.
 *
 * @param overrides - override rows stored in the answer
 * @param limitFlag - global daily limit switch (1 = off, 2 = on)
 */
export function timeLimitAnswer(overrides: unknown[][] = [], limitFlag = 1): unknown {
	const windows: unknown[] = [];
	for (let day = 1; day <= 7; day++) {
		windows.push(bedtimeRow(day, `CAMQB${day}bedtime`));
	}
	for (let day = 1; day <= 7; day++) {
		windows.push(schoolRow(day, `CAMQB${day}school`, day <= 5 ? 2 : 1));
	}
	const limits: unknown[] = [];
	for (let day = 1; day <= 7; day++) {
		limits.push([`CAEQlimit${day}`, day, 2, day >= 6 ? 180 : 120, '1786815360245', '1786815360245']);
	}
	return [
		[null, '1797712804025'],
		[
			[1, windows, '1786957656175', '1786957656175', 1],
			[[limitFlag, [6, 0], limits, '1787081602196', '1787081602196']],
			overrides.length ? overrides : null,
			null,
			[1],
			[
				[BEDTIME_RULE, 1, 2, ['1786957656', 175447000]],
				[SCHOOL_RULE, 2, 1, ['1786957640', 890249000]],
			],
			null,
			[[1, 1]],
		],
	];
}

/**
 * One device row of appliedTimeLimits for a Saturday (day 6), like the live answer.
 *
 * @param deviceId - device id
 * @param override - override at [0]
 */
export function appliedRow(deviceId: string, override: unknown = null): unknown[] {
	const row: unknown[] = new Array(35).fill(null);
	row[0] = override;
	row[20] = '3270167';
	row[25] = deviceId;
	row[26] = ['CAEQlimit6', 6, 2, 180, '1786815360245', '1786815360245'];
	row[27] = schoolRow(6, 'CAMQB6school', 1);
	row[28] = bedtimeRow(6, 'CAMQB6bedtime');
	row[30] = [
		[bedtimeRow(6, 'CAMQB6bedtime'), 4, 1],
		[schoolRow(6, 'CAMQB6school', 1), 0, 2],
	];
	return row;
}
