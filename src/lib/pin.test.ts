import assert from 'node:assert/strict';
import { PinGuard } from './pin';

describe('pin', () => {
	it('accepts everything when no PIN is configured', () => {
		assert.deepEqual(new PinGuard().check('', 'x'), { ok: true });
	});

	it('accepts the right PIN and rejects a wrong one', () => {
		const guard = new PinGuard();
		assert.deepEqual(guard.check('1234', '1234'), { ok: true });
		assert.deepEqual(guard.check('1234', ' 1234 '), { ok: true });
		assert.deepEqual(guard.check('1234', 1234), { ok: true });
		assert.deepEqual(guard.check('1234', '4321'), { ok: false });
		assert.deepEqual(guard.check('1234', undefined), { ok: false });
	});

	it('blocks for a while after too many wrong PINs, also the right one', () => {
		let time = 0;
		const guard = new PinGuard(3, 60000, () => time);
		guard.check('1234', '1');
		guard.check('1234', '2');
		assert.deepEqual(guard.check('1234', '3'), { ok: false, wait: 60 });
		time = 30000;
		assert.equal(guard.blocked, true);
		assert.deepEqual(guard.check('1234', '1234'), { ok: false, wait: 30 });
		time = 60000;
		assert.deepEqual(guard.check('1234', '1234'), { ok: true });
	});

	it('counts wrong PINs in a row only', () => {
		const guard = new PinGuard(3, 60000, () => 0);
		guard.check('1234', '1');
		guard.check('1234', '2');
		guard.check('1234', '1234');
		assert.deepEqual(guard.check('1234', '3'), { ok: false });
	});
});
