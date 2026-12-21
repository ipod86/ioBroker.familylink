import assert from 'node:assert/strict';
import { mergeNotifications } from './history';
import type { FamilyNotification } from './parse';

const n = (id: string, time: number, title = `t${id}`): FamilyNotification => ({
	id,
	time,
	title,
	text: '',
	childId: 'c',
	link: '',
});

describe('mergeNotifications', () => {
	it('keeps older stored notifications that Google no longer returns', () => {
		const stored = [{ id: 'a', time: 1, title: 'old', text: '' }];
		const merged = mergeNotifications(stored, [n('b', 2)]);
		assert.deepEqual(
			merged.map(x => x.id),
			['b', 'a'],
		);
	});

	it('takes the new version of a known notification and keeps no duplicates', () => {
		const merged = mergeNotifications([{ id: 'a', time: 1, title: 'old', text: '' }], [n('a', 1, 'new')]);
		assert.equal(merged.length, 1);
		assert.equal(merged[0].title, 'new');
		assert.ok(!('childId' in merged[0]));
	});

	it('keeps only the newest ones and ignores broken stored values', () => {
		const merged = mergeNotifications([null, { id: 'x' }, 'y'], [n('a', 1), n('b', 3), n('c', 2)], 2);
		assert.deepEqual(
			merged.map(x => x.id),
			['b', 'c'],
		);
		assert.deepEqual(mergeNotifications('broken', []), []);
	});
});
