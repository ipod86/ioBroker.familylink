import assert from 'node:assert/strict';
import { healthFindings, type HealthInput } from './health';

const ok: HealthInput = {
	hasAccount: true,
	failedLogins: 0,
	loggedIn: true,
	polled: true,
	browserMissing: false,
	browserLibrary: '',
	children: 2,
	placesInstance: '',
	placesRows: 0,
	placesExists: false,
};

describe('health', () => {
	it('reports nothing when everything works', () => {
		assert.deepEqual(healthFindings(ok), []);
	});

	it('reports a missing account only', () => {
		const findings = healthFindings({ ...ok, hasAccount: false, loggedIn: false, failedLogins: 5 });
		assert.deepEqual(
			findings.map(f => [f.check, f.severity]),
			[['accountMissing', 'error']],
		);
	});

	it('reports a login that fails repeatedly, not a single failure', () => {
		assert.deepEqual(healthFindings({ ...ok, loggedIn: false, failedLogins: 1 }), []);
		assert.equal(healthFindings({ ...ok, loggedIn: false, failedLogins: 2 })[0].check, 'loginRejected');
	});

	it('reports a missing browser', () => {
		assert.equal(healthFindings({ ...ok, browserMissing: true })[0].check, 'browserMissing');
	});

	it('names a missing system library of Chrome instead of a missing browser', () => {
		const findings = healthFindings({ ...ok, browserMissing: true, browserLibrary: 'libnss3.so' });
		assert.deepEqual(
			findings.map(f => f.check),
			['browserLibrary'],
		);
		assert.match(findings[0].message.en, /libnss3\.so/);
	});

	it('reports no children and a missing places instance', () => {
		assert.equal(healthFindings({ ...ok, children: 0 })[0].check, 'noChildren');
		assert.deepEqual(healthFindings({ ...ok, children: 0, polled: false }), []);
		const places = healthFindings({ ...ok, placesInstance: 'places.0', placesRows: 1 });
		assert.equal(places[0].check, 'placesMissing');
		assert.equal(places[0].subject, 'system.adapter.places.0');
		assert.deepEqual(healthFindings({ ...ok, placesInstance: 'places.0', placesRows: 1, placesExists: true }), []);
	});
});
