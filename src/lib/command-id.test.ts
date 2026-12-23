import assert from 'node:assert/strict';
import { isChildCommandId } from './command-id';

describe('isChildCommandId', () => {
	it('accepts the commands directly below a child', () => {
		for (const name of ['dailyLimitToday', 'blockDeviceForSchool', 'unblockAllApps', 'pauseApps', 'resumeApps']) {
			assert.equal(isChildCommandId(['children', 'Ben', name]), true, name);
		}
	});

	it('accepts deeper commands', () => {
		assert.equal(isChildCommandId(['children', 'Ben', 'devices', 'Tablet', 'locked']), true);
		assert.equal(isChildCommandId(['children', 'Ben', 'today', 'setBedtime']), true);
	});

	it('rejects ids that are no commands of a child', () => {
		assert.equal(isChildCommandId(['children', 'Ben']), false);
		assert.equal(isChildCommandId(['info', 'login']), false);
		assert.equal(isChildCommandId(['raw', 'x', 'y']), false);
	});
});
