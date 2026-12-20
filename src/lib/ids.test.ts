import assert from 'node:assert/strict';
import { firstName, IdAllocator, isLegacyChildKey, isLegacyDeviceKey, MissingTracker, sanitizeName } from './ids';

// same as utils.FORBIDDEN_CHARS of adapter-core
const FORBIDDEN = /[^._\-/ :!#$%&()+=@^{}|~\p{Ll}\p{Lu}\p{Nd}]+/gu;

describe('ids', () => {
	it('builds readable ids from names', () => {
		assert.equal(sanitizeName('Tab Max-Moritz ', FORBIDDEN), 'Tab_Max-Moritz');
		assert.equal(sanitizeName('Jürgen Größe', FORBIDDEN), 'Juergen_Groesse');
		assert.equal(sanitizeName('ÄÖÜ äöü ß', FORBIDDEN), 'AeOeUe_aeoeue_ss');
		assert.equal(sanitizeName('Chloé', FORBIDDEN), 'Chloe');
		assert.equal(sanitizeName('Pad 2.5 (Kids)*', FORBIDDEN), 'Pad_2_5__Kids__');
		assert.equal(sanitizeName('com.google.android.youtube', FORBIDDEN), 'com_google_android_youtube');
		assert.equal(sanitizeName('   ', FORBIDDEN), '_');
		assert.equal(firstName('Anna Lena Example'), 'Anna');
		assert.equal(firstName('  Max-Moritz  Example '), 'Max-Moritz');
	});

	it('appends a number on collisions', () => {
		const ids = new IdAllocator();
		assert.equal(ids.allocate('1', 'Tablet', FORBIDDEN), 'Tablet');
		assert.equal(ids.allocate('2', 'Tablet', FORBIDDEN), 'Tablet_2');
		assert.equal(ids.allocate('3', 'Tablet ', FORBIDDEN), 'Tablet_3');
		assert.equal(ids.allocate('4', 'tablet', FORBIDDEN), 'tablet_4');
		assert.equal(ids.allocate('1', 'Something else', FORBIDDEN), 'Tablet');
		assert.equal(ids.googleIdOf('Tablet_2'), '2');
	});

	it('keeps existing ids from native even if the name changed', () => {
		const ids = new IdAllocator([
			['dev-a', 'Old_name'],
			['dev-b', 'Tablet'],
		]);
		assert.equal(ids.allocate('dev-a', 'New name', FORBIDDEN), 'Old_name');
		// a new device with the name of an existing id must not take it over
		assert.equal(ids.allocate('dev-c', 'Tablet', FORBIDDEN), 'Tablet_2');
		assert.equal(ids.allocate('dev-d', 'Old name', FORBIDDEN), 'Old_name_2');
		ids.remove('dev-b');
		assert.equal(ids.get('dev-b'), undefined);
		assert.equal(ids.allocate('dev-e', 'Tablet', FORBIDDEN), 'Tablet');
		assert.deepEqual(
			ids.entries().map(([g]) => g),
			['dev-a', 'dev-c', 'dev-d', 'dev-e'],
		);
	});

	it('recognises the ids of the old versions', () => {
		assert.equal(isLegacyChildKey('100000000000000000042'), true);
		assert.equal(isLegacyChildKey('Max-Moritz'), false);
		assert.equal(isLegacyChildKey('2024'), false);
		assert.equal(isLegacyDeviceKey('aannnppaexampleexampleexampleexampleexample'), true);
		assert.equal(isLegacyDeviceKey('aannn_Tablet'), false);
		assert.equal(isLegacyDeviceKey('Tab_Max-Moritz'), false);
	});

	it('deletes only after two successful answers without the key', () => {
		const tracker = new MissingTracker();
		const known = ['anna', 'ben'];
		assert.deepEqual(tracker.observe(known, ['anna'], true), []);
		// an error or an empty answer neither deletes nor counts
		assert.deepEqual(tracker.observe(known, [], false), []);
		assert.deepEqual(tracker.observe(known, ['anna'], true), ['ben']);
		// after a deletion the count starts again
		assert.deepEqual(tracker.observe(known, ['anna'], true), []);
		const other = new MissingTracker();
		other.observe(known, ['anna'], true);
		other.observe(known, ['anna', 'ben'], true);
		assert.deepEqual(other.observe(known, ['anna'], true), []);
		assert.deepEqual(other.observe(known, ['anna'], true), ['ben']);
	});
});
