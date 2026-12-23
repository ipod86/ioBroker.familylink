/**
 * Whether a local state id (without namespace) can be a command for a child:
 * `children.<child>.<state>` or deeper. Ids of the child itself or outside `children` are not.
 *
 * @param parts - local id split at the dots
 */
export function isChildCommandId(parts: readonly string[]): boolean {
	return parts[0] === 'children' && parts.length >= 3;
}
