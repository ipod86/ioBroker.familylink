import assert from 'node:assert/strict';
import { fileUrl } from './screenshot-url';

describe('fileUrl', () => {
	it('prefers web and uses the host address when web listens on all addresses', () => {
		const url = fileUrl(
			[
				{ adapter: 'admin', secure: true, port: 8081, bind: '0.0.0.0' },
				{ adapter: 'web', secure: true, port: 8082, bind: '0.0.0.0' },
			],
			'192.168.1.5',
			'familylink.0',
			'login/current.png',
		);
		assert.equal(url, 'https://192.168.1.5:8082/familylink.0/login/current.png');
	});
	it('falls back to admin with /files/', () => {
		const url = fileUrl(
			[{ adapter: 'admin', secure: false, port: 8081, bind: '10.0.0.2' }],
			'192.168.1.5',
			'familylink.0',
			'login/current.png',
		);
		assert.equal(url, 'http://10.0.0.2:8081/files/familylink.0/login/current.png');
	});
	it('is empty without a server', () => {
		assert.equal(fileUrl([], '192.168.1.5', 'familylink.0', 'a.png'), '');
	});
});
