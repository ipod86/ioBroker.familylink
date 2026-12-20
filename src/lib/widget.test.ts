import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { widgetProtection } from './widget';

const root = join(__dirname, '..', '..');
/** A node of a JSON file */
type Node = { [key: string]: unknown };

const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && !Array.isArray(v);
const readJson = (file: string): Node => JSON.parse(readFileSync(join(root, file), 'utf8')) as Node;
const node = (v: unknown): Node => (isNode(v) ? v : {});

/**
 * All items of a jsonConfig-like settings tree, by attribute name
 *
 * @param tree settings node
 * @param out collected items
 * @returns the items
 */
function collectItems(tree: Node, out: Record<string, Node> = {}): Record<string, Node> {
	for (const [key, item] of Object.entries(node(tree.items))) {
		if (isNode(item) && isNode(item.items)) {
			collectItems(item, out);
		} else if (isNode(item)) {
			out[key] = item;
		}
	}
	return out;
}

/** @returns the DEFAULTS of the component */
function componentDefaults(): Node {
	const source = readFileSync(join(root, 'src-webcomponents', 'familylink-child.js'), 'utf8');
	const block = /export const DEFAULTS = (\{[\s\S]*?\n\});/.exec(source)?.[1] ?? '';
	return JSON.parse(
		block
			.replace(/(\w+):/g, '"$1":')
			.replace(/'/g, '"')
			.replace(/,(\s*\})/, '$1'),
	) as Node;
}

describe('widget settings', () => {
	it('the manifest offers every setting of the component with the same default', () => {
		const items = collectItems(node(readJson('src-webcomponents/familylink-child.json').settings));
		for (const [key, def] of Object.entries(componentDefaults())) {
			assert.ok(items[key], `manifest misses ${key}`);
			assert.deepEqual(items[key].default, def, key);
		}
		assert.equal(items.child.command, 'getChildFolders');
		assert.equal(items.follow.type, 'checkbox');
		assert.equal(items.mode, undefined);
	});

	it('the instance only has the protection settings', () => {
		const native = node(readJson('io-package.json').native);
		assert.deepEqual(
			Object.keys(native).filter(k => k.startsWith('widget')),
			['widgetReadOnly', 'widgetPin', 'widgetPinMinutes'],
		);
		const items = collectItems(readJson('admin/jsonConfig.json'));
		for (const key of ['widgetReadOnly', 'widgetPin', 'widgetPinMinutes']) {
			assert.ok(items[key], `jsonConfig misses ${key}`);
		}
	});

	it('gives the widgets only whether a PIN is set, never the PIN', () => {
		const p = widgetProtection({ widgetReadOnly: true, widgetPin: ' 1234 ', widgetPinMinutes: 5 });
		assert.deepEqual(p, { readOnly: true, pin: true, pinMinutes: 5 });
		assert.ok(!JSON.stringify(p).includes('1234'));
	});

	it('fills missing or wrong values with the defaults', () => {
		assert.deepEqual(widgetProtection({}), { readOnly: false, pin: false, pinMinutes: 2 });
		assert.deepEqual(widgetProtection({ widgetPin: '  ', widgetPinMinutes: 'x' }), {
			readOnly: false,
			pin: false,
			pinMinutes: 2,
		});
		assert.equal(widgetProtection({ widgetPinMinutes: 500 }).pinMinutes, 60);
	});
});
