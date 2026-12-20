import { createHash, timingSafeEqual } from 'node:crypto';

/** Answer of the message checkPin */
export interface PinResult {
	/** The PIN is right (or none is configured). */
	ok: boolean;
	/** Seconds until the next try is accepted, after too many wrong PINs. */
	wait?: number;
}

/** Checks the PIN of the widget and blocks further tries for a while after too many wrong ones */
export class PinGuard {
	private failures = 0;
	private blockedUntil = 0;

	/**
	 * @param maxTries wrong PINs in a row until the block
	 * @param blockMs duration of the block
	 * @param now clock, for tests
	 */
	constructor(
		private readonly maxTries = 5,
		private readonly blockMs = 5 * 60000,
		private readonly now: () => number = () => Date.now(),
	) {}

	/**
	 * @param configured the PIN of the settings, empty = no PIN
	 * @param entered what the user typed
	 * @returns whether the PIN is right, and the waiting time when blocked
	 */
	check(configured: string, entered: unknown): PinResult {
		if (!configured) {
			return { ok: true };
		}
		const time = this.now();
		if (time < this.blockedUntil) {
			return { ok: false, wait: Math.ceil((this.blockedUntil - time) / 1000) };
		}
		// compare hashes of the same length in constant time
		const expected = createHash('sha256').update(configured).digest();
		const actual = createHash('sha256')
			.update(typeof entered === 'string' || typeof entered === 'number' ? String(entered).trim() : '')
			.digest();
		if (timingSafeEqual(expected, actual)) {
			this.failures = 0;
			return { ok: true };
		}
		this.failures++;
		if (this.failures >= this.maxTries) {
			this.failures = 0;
			this.blockedUntil = time + this.blockMs;
			return { ok: false, wait: Math.ceil(this.blockMs / 1000) };
		}
		return { ok: false };
	}

	/** @returns true while further tries are blocked */
	get blocked(): boolean {
		return this.now() < this.blockedUntil;
	}
}
