/**
 * Protection of the web component "Family Link child" that the instance gives to all its widgets.
 * Everything else (blocks, colors) is set in each widget itself.
 */
export interface WidgetProtection {
	/** Display only: the widgets hide all controls */
	readOnly: boolean;
	/** Whether a PIN is set; the PIN itself never leaves the adapter */
	pin: boolean;
	/** Minutes a widget stays unlocked after the right PIN */
	pinMinutes: number;
}

/**
 * The protection settings of the instance as the widgets read them (state widget.settings)
 *
 * @param native native of the instance (this.config)
 * @param native.widgetReadOnly display only for all widgets
 * @param native.widgetPin PIN for changes, empty = none
 * @param native.widgetPinMinutes minutes the widget stays unlocked
 * @returns readOnly, whether a PIN is set and the unlock time (1 to 60 minutes, default 2)
 */
export function widgetProtection(native: {
	widgetReadOnly?: unknown;
	widgetPin?: unknown;
	widgetPinMinutes?: unknown;
}): WidgetProtection {
	const minutes = Math.round(Number(native.widgetPinMinutes));
	return {
		readOnly: native.widgetReadOnly === true,
		pin: typeof native.widgetPin === 'string' && native.widgetPin.trim() !== '',
		pinMinutes: Number.isFinite(minutes) && minutes > 0 ? Math.min(60, minutes) : 2,
	};
}
