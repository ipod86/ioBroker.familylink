// This file extends the AdapterConfig type from "@iobroker/types"

// Augment the globally declared type ioBroker.AdapterConfig
/** One row of the places table. */
interface PlacesMapping {
	/** Row is active. */
	enabled: boolean;
	/** Child id. */
	child: string;
	/** Device id, empty = any device of the child. */
	device: string;
	/** User name in places. */
	name: string;
}

declare global {
	namespace ioBroker {
		interface AdapterConfig {
			/** Google account of a parent in Family Link. */
			googleUsername: string;
			/** Password of that account (encrypted). */
			googlePassword: string;
			/** Seconds to wait for a Google confirmation (2FA) during the login, 0 = do not wait. */
			challengeTimeout: number;
			/** Path of a Chrome or Chromium of the system, empty = the Chrome of puppeteer. */
			chromePath: string;
			/** Poll interval in minutes. */
			pollInterval: number;
			/** Read the location of the children. */
			location: boolean;
			/** places instance to send the location to, empty = none. */
			placesInstance: string;
			/** Which child and device sends its location to places, and under which name. */
			placesMapping: PlacesMapping[];
			/** Lock with code 7 (always allowed apps stay usable) instead of 1 (emergency calls only). */
			lockKeepsAllowedApps: boolean;
			/** Hours without activity after which a device counts as offline (event), 0 = off. */
			offlineHours: number;
			/** Keep the raw answers of the API in states and the debug log. */
			rawData: boolean;
			/** Web component: showHeader. */
			widgetShowHeader: boolean;
			/** Web component: showScreenTime. */
			widgetShowScreenTime: boolean;
			/** Web component: showDevices. */
			widgetShowDevices: boolean;
			/** Web component: showTopApps. */
			widgetShowTopApps: boolean;
			/** Web component: topAppsCount. */
			widgetTopAppsCount: number;
			/** Web component: appIcons. */
			widgetAppIcons: boolean;
			/** Web component: readOnly (no controls at all). */
			widgetReadOnly: boolean;
			/** Web component: collapseWeek (block can be collapsed, starts collapsed). */
			widgetCollapseWeek: boolean;
			/** Web component: collapseDevices (block can be collapsed, starts collapsed). */
			widgetCollapseDevices: boolean;
			/** Web component: collapseTopApps (block can be collapsed, starts collapsed). */
			widgetCollapseTopApps: boolean;
			/** Web component: collapseSchedule (block can be collapsed, starts collapsed). */
			widgetCollapseSchedule: boolean;
			/** Web component: collapseMap (block can be collapsed, starts collapsed). */
			widgetCollapseMap: boolean;
			/** Web component: collapseApps (block can be collapsed, starts collapsed). */
			widgetCollapseApps: boolean;
			/** PIN that the widget asks for before it changes something, empty = none. */
			widgetPin: string;
			/** Minutes the widget stays unlocked after the right PIN. */
			widgetPinMinutes: number;
			/** Web component: showRequests. */
			widgetShowRequests: boolean;
			/** Web component: showWeek. */
			widgetShowWeek: boolean;
			/** Web component: showSchedule. */
			widgetShowSchedule: boolean;
			/** Web component: showMap. */
			widgetShowMap: boolean;
			/** Web component: mapHeight. */
			widgetMapHeight: number;
			/** Web component: mapZoom. */
			widgetMapZoom: number;
			/** Web component: showControl. */
			widgetShowControl: boolean;
			/** Web component: showApps. */
			widgetShowApps: boolean;
			/** Web component: appsHeight. */
			widgetAppsHeight: number;
			/** Web component: fontScale. */
			widgetFontScale: number;
			/** Web component: theme. */
			widgetTheme: string;
			/** Web component: bgColor. */
			widgetBgColor: string;
			/** Web component: textColor. */
			widgetTextColor: string;
			/** Web component: accentColor. */
			widgetAccentColor: string;
			/** Web component: barColor. */
			widgetBarColor: string;
			/** Web component: compact. */
			widgetCompact: boolean;
			/** Web component: order. */
			widgetOrder: string;
			/** Web component: bonusSteps. */
			widgetBonusSteps: string;
			/** Web component: hideDevices. */
			widgetHideDevices: string;
			/** Web component: warnColor. */
			widgetWarnColor: string;
			/** Web component: errColor. */
			widgetErrColor: string;
		}
	}
}

// this is required so the above AdapterConfig is found by TypeScript / type checking
export {};
