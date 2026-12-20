/**
 * Settings of the web component "Family Link child" that the instance offers in its own settings.
 * In the instance they are stored flat in native as `widget<Key>`, the widget uses `<key>`.
 */
export const WIDGET_DEFAULTS = {
	showHeader: true,
	showRequests: true,
	showWeek: true,
	showScreenTime: true,
	showDevices: true,
	showTopApps: true,
	appIcons: true,
	topAppsCount: 5,
	showSchedule: true,
	showMap: false,
	mapHeight: 180,
	mapZoom: 15,
	showControl: false,
	showApps: false,
	readOnly: false,
	appsHeight: 260,
	fontScale: 100,
	theme: 'dark',
	bgColor: '#1e1e1e',
	textColor: '#ffffff',
	accentColor: '#4caf50',
	barColor: '#2196f3',
	compact: false,
	order: 'screenTime,week,devices,topApps,schedule,map,apps',
	bonusSteps: '15,30,60',
	hideDevices: '',
	warnColor: '#fb8c00',
	errColor: '#e53935',
	collapseWeek: false,
	collapseDevices: false,
	collapseTopApps: false,
	collapseSchedule: false,
	collapseMap: false,
	collapseApps: false,
};

/** Keys of the widget settings */
export type WidgetKey = keyof typeof WIDGET_DEFAULTS;

/**
 * Name of a widget setting in native of the instance
 *
 * @param key name in the widget
 * @returns e.g. widgetShowMap
 */
export function nativeKey(key: WidgetKey): string {
	return `widget${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

/**
 * The widget settings of the instance, missing or wrongly typed values replaced by the defaults
 *
 * @param native native of the instance (this.config)
 * @returns the settings with the names the widget uses
 */
export function widgetSettings(native: Record<string, unknown>): Record<WidgetKey, string | number | boolean> {
	const result = {} as Record<WidgetKey, string | number | boolean>;
	for (const key of Object.keys(WIDGET_DEFAULTS) as WidgetKey[]) {
		const def = WIDGET_DEFAULTS[key];
		const value = native[nativeKey(key)];
		if (typeof def === 'number') {
			const n = typeof value === 'number' ? value : Number(value);
			result[key] = value !== '' && value !== null && Number.isFinite(n) ? n : def;
		} else if (typeof def === 'boolean') {
			result[key] = typeof value === 'boolean' ? value : def;
		} else {
			result[key] = typeof value === 'string' && value ? value : def;
		}
	}
	return result;
}
