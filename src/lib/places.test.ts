import assert from 'node:assert/strict';
import { placesNeedsUpdate } from './places';

describe('placesNeedsUpdate', () => {
	it('sends the first location', () => {
		assert.equal(placesNeedsUpdate(undefined, 50.1, 8.1), true);
	});
	it('does not send a repeated position with a new time stamp', () => {
		assert.equal(placesNeedsUpdate({ latitude: 50.8946312, longitude: 8.0261688 }, 50.8946312, 8.0261688), false);
	});
	it('sends a changed position', () => {
		assert.equal(placesNeedsUpdate({ latitude: 50.8946312, longitude: 8.0261688 }, 50.9943583, 8.1190566), true);
		assert.equal(placesNeedsUpdate({ latitude: 50.9943583, longitude: 8.1190566 }, 50.9943583, 8.1190567), true);
	});
});
