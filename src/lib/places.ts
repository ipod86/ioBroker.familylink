/** A position that was sent to places. */
export interface SentPosition {
	/** latitude in degrees */
	latitude: number;
	/** longitude in degrees */
	longitude: number;
}

/**
 * true if a location has to be sent to places.
 *
 * Google often repeats the last known position with a new time stamp although the device did not
 * report a new fix. Sending such a position again would overwrite what other sources (for example a
 * WLAN presence check) wrote to places in the meantime, so only a changed position is sent.
 *
 * @param last - the position that was sent last, undefined = nothing sent yet
 * @param latitude - latitude of the new location
 * @param longitude - longitude of the new location
 */
export function placesNeedsUpdate(last: SentPosition | undefined, latitude: number, longitude: number): boolean {
	return !last || last.latitude !== latitude || last.longitude !== longitude;
}
