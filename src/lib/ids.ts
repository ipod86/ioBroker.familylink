/**
 * Readable, stable object ids for children, devices and apps.
 *
 * New objects get an id built from the display name. The Google id is stored in `native`, and an object that
 * already exists for a Google id keeps its id, even if the name changes in Google later.
 */

/**
 * Turn a display name into a part of an object id: umlauts transliterated, everything else than
 * A-Z, a-z, 0-9, - and _ replaced by _.
 *
 * @param name - display name
 * @param forbidden - the adapter's FORBIDDEN_CHARS
 */
export function sanitizeName(name: string, forbidden: RegExp): string {
	const transliterated = name
		.trim()
		.replace(/ä/g, 'ae')
		.replace(/ö/g, 'oe')
		.replace(/ü/g, 'ue')
		.replace(/Ä/g, 'Ae')
		.replace(/Ö/g, 'Oe')
		.replace(/Ü/g, 'Ue')
		.replace(/ß/g, 'ss')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '');
	const cleaned = transliterated
		.replace(forbidden, '_')
		.replace(/[.\s]/g, '_')
		.replace(/[^A-Za-z0-9\-_]/g, '_');
	return cleaned || '_';
}

/**
 * First name of a child: the display name up to the first whitespace.
 *
 * @param displayName - display name from Family Link
 */
export function firstName(displayName: string): string {
	return displayName.trim().split(/\s+/)[0] || displayName;
}

/** Hands out the object id part per Google id, within one parent (the children, or the devices of one child). */
export class IdAllocator {
	private readonly byGoogleId = new Map<string, string>();
	/** Taken id parts, lower case: ids that differ only by case would collide in some databases. */
	private readonly used = new Set<string>();

	/**
	 * Create the allocator.
	 *
	 * @param existing - Google id to object id part of the objects that already exist (read from native)
	 * @param reserved - further object id parts that are taken
	 */
	constructor(existing: Iterable<[string, string]> = [], reserved: Iterable<string> = []) {
		for (const [googleId, key] of existing) {
			this.byGoogleId.set(googleId, key);
			this.used.add(key.toLowerCase());
		}
		for (const key of reserved) {
			this.used.add(key.toLowerCase());
		}
	}

	/**
	 * The id part of a Google id: the existing one, or a new one from the name (with _2, _3 ... on collisions).
	 *
	 * @param googleId - Google id (child, device or package)
	 * @param name - display name for a new id
	 * @param forbidden - the adapter's FORBIDDEN_CHARS
	 */
	allocate(googleId: string, name: string, forbidden: RegExp): string {
		const known = this.byGoogleId.get(googleId);
		if (known !== undefined) {
			return known;
		}
		const base = sanitizeName(name, forbidden);
		let candidate = base;
		for (let n = 2; this.used.has(candidate.toLowerCase()); n++) {
			candidate = `${base}_${n}`;
		}
		this.byGoogleId.set(googleId, candidate);
		this.used.add(candidate.toLowerCase());
		return candidate;
	}

	/**
	 * The id part of a Google id, if one was handed out.
	 *
	 * @param googleId - Google id
	 */
	get(googleId: string): string | undefined {
		return this.byGoogleId.get(googleId);
	}

	/** All Google id / id part pairs. */
	entries(): [string, string][] {
		return [...this.byGoogleId];
	}

	/**
	 * Forget a Google id (its object was deleted).
	 *
	 * @param googleId - Google id
	 */
	remove(googleId: string): void {
		const key = this.byGoogleId.get(googleId);
		if (key !== undefined) {
			this.byGoogleId.delete(googleId);
			this.used.delete(key.toLowerCase());
		}
	}

	/**
	 * The Google id of an id part.
	 *
	 * @param key - object id part
	 */
	googleIdOf(key: string): string | undefined {
		for (const [googleId, k] of this.byGoogleId) {
			if (k === key) {
				return googleId;
			}
		}
		return undefined;
	}
}

/**
 * true for a child id part of the old development versions (the raw Google user id).
 *
 * @param key - object id part below children
 */
export function isLegacyChildKey(key: string): boolean {
	return /^\d{10,}$/.test(key);
}

/**
 * true for a device id part of the old development versions (the raw Google device id).
 *
 * @param key - object id part below devices
 */
export function isLegacyDeviceKey(key: string): boolean {
	return key.startsWith('aannn') && key.length > 30;
}

/**
 * Decides when something that disappeared from Google may be deleted: only from successful, non-empty answers,
 * and only after it was missing in two of them in a row (one odd answer must not delete a child's states).
 */
export class MissingTracker {
	private readonly misses = new Map<string, number>();

	/**
	 * Record one answer and return the keys to delete now.
	 *
	 * @param known - keys that have objects
	 * @param seen - keys in Google's answer
	 * @param answerOk - the request succeeded and the answer is not empty
	 * @param polls - consecutive answers a key must be missing in
	 */
	observe(known: Iterable<string>, seen: Iterable<string>, answerOk: boolean, polls = 2): string[] {
		if (!answerOk) {
			// an error or an empty answer says nothing: keep the counts as they are
			return [];
		}
		const present = new Set(seen);
		const result: string[] = [];
		const knownSet = new Set(known);
		for (const key of knownSet) {
			if (present.has(key)) {
				this.misses.delete(key);
				continue;
			}
			const count = (this.misses.get(key) ?? 0) + 1;
			if (count >= polls) {
				this.misses.delete(key);
				result.push(key);
			} else {
				this.misses.set(key, count);
			}
		}
		for (const key of [...this.misses.keys()]) {
			if (!knownSet.has(key)) {
				this.misses.delete(key);
			}
		}
		return result;
	}
}
