import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nativeKey, WIDGET_DEFAULTS, widgetSettings, type WidgetKey } from './widget';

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

describe('widget settings', () => {
	const keys = Object.keys(WIDGET_DEFAULTS) as WidgetKey[];

	it('native of io-package.json has every widget setting with the same default', () => {
		const native = node(readJson('io-package.json').native);
		for (const key of keys) {
			assert.deepEqual(native[nativeKey(key)], WIDGET_DEFAULTS[key], nativeKey(key));
		}
	});

	it('the manifest offers every setting in its own mode, with the same default', () => {
		const items = collectItems(node(readJson('src-webcomponents/familylink-child.json').settings));
		for (const key of keys) {
			assert.ok(items[key], `manifest misses ${key}`);
			assert.deepEqual(items[key].default, WIDGET_DEFAULTS[key], key);
			assert.match(String(items[key].hidden), /data\.mode === 'adapter'/, key);
		}
		assert.equal(items.child.command, 'getChildFolders');
		assert.equal(items.follow.type, 'checkbox');
	});

	it('the instance settings page has a field for every setting', () => {
		const items = collectItems(readJson('admin/jsonConfig.json'));
		for (const key of keys) {
			assert.ok(items[nativeKey(key)], `jsonConfig misses ${nativeKey(key)}`);
		}
	});

	it('the component uses the same defaults', () => {
		const source = readFileSync(join(root, 'src-webcomponents', 'familylink-child.js'), 'utf8');
		const block = /export const DEFAULTS = (\{[\s\S]*?\n\});/.exec(source)?.[1] ?? '';
		const parsed = JSON.parse(
			block
				.replace(/(\w+):/g, '"$1":')
				.replace(/'/g, '"')
				.replace(/,(\s*\})/, '$1'),
		);
		assert.deepEqual(parsed, WIDGET_DEFAULTS);
	});

	it('fills missing or wrong values with the defaults', () => {
		const s = widgetSettings({
			widgetShowMap: true,
			widgetTopAppsCount: '7',
			widgetTheme: '',
			widgetMapHeight: 'x',
		});
		assert.equal(s.showMap, true);
		assert.equal(s.topAppsCount, 7);
		assert.equal(s.theme, 'dark');
		assert.equal(s.mapHeight, WIDGET_DEFAULTS.mapHeight);
		assert.equal(s.showHeader, true);
	});
});
