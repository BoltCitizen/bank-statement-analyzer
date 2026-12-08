/**
 * Lists whose order the user sets (App-Präferenzen: sorted by dragging a grip): the rules (Vincent, 2026-12-08; the
 * first matching rule decides, so their order is behaviour) and the columns in "Tabelle".
 */

export type Where = 'before' | 'after';

/**
 * The list after moving the items in ids as one block before or after target; they keep their order among
 * themselves. Unchanged when target is one of them or missing.
 */
export function moveTo<T>(list: readonly T[], key: (t: T) => string, ids: ReadonlySet<string>, target: string, where: Where): T[] {
  if (ids.has(target) || !list.some((t) => key(t) === target)) return [...list];
  const block = list.filter((t) => ids.has(key(t)));
  const rest = list.filter((t) => !ids.has(key(t)));
  const at = rest.findIndex((t) => key(t) === target) + (where === 'after' ? 1 : 0);
  return [...rest.slice(0, at), ...block, ...rest.slice(at)];
}
