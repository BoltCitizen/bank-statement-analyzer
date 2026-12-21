/**
 * Marking a range (Vincent, 2026-12-10: "Erste Zeile antippen, dann die letzte lange drücken"): a long press of a
 * finger marks every row from the anchor to the pressed one, both included, in the order shown. The anchor is the row
 * tapped (or long-pressed) last while the selection lasts. It only ever marks: rows already marked stay so, and nothing
 * outside the range changes. Without a selection, or when the anchor is no longer in the list, only the pressed row is
 * marked. The PC's mouse and keys select like a file explorer instead (`explorerSelect`).
 */
export function markRange(order: readonly string[], sel: ReadonlySet<string> | null, anchor: string | null, target: string): Set<string> {
  const next = new Set(sel ?? []);
  const a = anchor !== null && sel?.size ? order.indexOf(anchor) : -1;
  const b = order.indexOf(target);
  if (a < 0 || b < 0) {
    next.add(target);
    return next;
  }
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(order[i]!);
  return next;
}

/** The modifier keys of a click or a key on the PC: Ctrl (Cmd on a Mac) and Shift. */
export interface Mods {
  /** Ctrl or Cmd: take one row in or out, or add a range to what is selected. */
  add: boolean;
  /** Shift: a range from the anchor. */
  range: boolean;
}

export const modsOf = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): Mods => ({ add: e.ctrlKey || e.metaKey, range: e.shiftKey });

/**
 * Selecting on the PC like a file explorer (Vincent, 2026-12-13: "wie normal im Dateiexplorer"): a click selects only
 * the clicked row and nothing else; Ctrl (Cmd on a Mac) + click takes that one row in or out; Shift + click selects
 * every row from the anchor to the clicked one, both included, in the order shown, and nothing else; Ctrl + Shift + click
 * adds that range to what is selected. The anchor is the row clicked last without Shift; Shift keeps it, so a second
 * Shift + click moves the end of the same range. Without an anchor in the list, Shift works from the clicked row. The
 * keys do the same (`listKey`). Returns the new selection (null when empty) and the anchor.
 */
export function explorerSelect(
  order: readonly string[],
  sel: ReadonlySet<string> | null,
  anchor: string | null,
  target: string,
  mods: Mods,
): { sel: Set<string> | null; anchor: string } {
  const a = anchor === null ? -1 : order.indexOf(anchor);
  const b = order.indexOf(target);
  let next: Set<string>;
  if (mods.range && a >= 0 && b >= 0) {
    next = mods.add ? new Set(sel ?? []) : new Set();
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(order[i]!);
    return { sel: next, anchor: anchor! };
  }
  if (mods.add && !mods.range) {
    next = new Set(sel ?? []);
    if (next.has(target)) next.delete(target);
    else next.add(target);
  } else if (mods.add) next = new Set(sel ?? []).add(target);
  else next = new Set([target]);
  return { sel: next.size ? next : null, anchor: target };
}

/** What a key on a focused row of a list does on the PC (see `listKey`). */
export type ListKey =
  | { kind: 'open' }
  /** Go to row `to`; `mods` select there like a click with them, none only moves the focus (Ctrl + ↑/↓). */
  | { kind: 'move'; to: number; mods: Mods | null }
  /** Select the focused row like a click with `mods` (Space). */
  | { kind: 'select'; mods: Mods };

/**
 * The keys of every list's rows on the PC, like a file explorer (Vincent, 2026-12-13): ↑/↓, Home and End go to a row and
 * select only it; with Shift they select the range from the anchor to it; with Ctrl they only move the focus; Space
 * selects the focused row, Ctrl + Space takes it in or out; Enter opens it. `i` is the focused row, `n` the rows.
 */
export function listKey(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }, i: number, n: number): ListKey | null {
  // Ctrl+Enter is the dialog's primary button ("Übernehmen" in Bereinigen), never the row's.
  if (e.key === 'Enter') return e.ctrlKey || e.metaKey ? null : { kind: 'open' };
  if (e.altKey || n === 0) return null;
  const mods = modsOf(e);
  const to = (j: number): ListKey => ({ kind: 'move', to: Math.max(0, Math.min(n - 1, j)), mods: mods.add && !mods.range ? null : mods });
  switch (e.key) {
    case ' ':
      return { kind: 'select', mods };
    case 'ArrowDown':
      return to(i + 1);
    case 'ArrowUp':
      return to(i - 1);
    case 'Home':
      return to(0);
    case 'End':
      return to(n - 1);
    default:
      return null;
  }
}
