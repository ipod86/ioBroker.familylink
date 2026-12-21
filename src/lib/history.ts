import type { FamilyNotification } from './parse';

/** A notification about one child as kept in children.<child>.notifications */
export interface ChildNotification {
	/** Notification id */
	id: string;
	/** Time (ms) */
	time: number;
	/** Title, e.g. "Ben arrived at School" */
	title: string;
	/** Text, e.g. "Dec 21 at 07:40" */
	text: string;
}

/** Notifications kept per child; Google itself only returns about the last week */
export const KEEP_NOTIFICATIONS = 50;

/**
 * The stored notifications of a child plus the new ones from Google, newest first, without duplicates
 *
 * @param stored notifications kept so far (value of the state, may be anything)
 * @param fresh notifications of this child that Google returned now
 * @param keep maximum number to keep
 * @returns the merged list
 */
export function mergeNotifications(
	stored: unknown,
	fresh: FamilyNotification[],
	keep = KEEP_NOTIFICATIONS,
): ChildNotification[] {
	const byId = new Map<string, ChildNotification>();
	const add = (n: Partial<ChildNotification> | null | undefined): void => {
		if (
			n &&
			typeof n.id === 'string' &&
			n.id &&
			typeof n.time === 'number' &&
			Number.isFinite(n.time) &&
			typeof n.title === 'string'
		) {
			byId.set(n.id, { id: n.id, time: n.time, title: n.title, text: typeof n.text === 'string' ? n.text : '' });
		}
	};
	for (const n of Array.isArray(stored) ? (stored as Partial<ChildNotification>[]) : []) {
		add(n);
	}
	for (const n of fresh) {
		add(n);
	}
	return [...byId.values()].sort((a, b) => b.time - a.time).slice(0, Math.max(0, keep));
}
