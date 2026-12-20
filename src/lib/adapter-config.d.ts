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
			/** Web component: readOnly (no controls at all). */
			widgetReadOnly: boolean;
			/** PIN that the widget asks for before it changes something, empty = none. */
			widgetPin: string;
			/** Minutes the widget stays unlocked after the right PIN. */
			widgetPinMinutes: number;
		}
	}
}

// this is required so the above AdapterConfig is found by TypeScript / type checking
export {};
