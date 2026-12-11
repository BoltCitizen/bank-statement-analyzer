/**
 * "Geprüft" (Vincent, 2026-12-08): a mark the user sets on a transaction after checking its category by hand, once a
 * month or so, going through the list chronologically. Never set by a rule and never together with "Manuell": always its
 * own step. It holds only for the category it was given with (his choice): when a rule or "Manuell" changes the
 * category, the check rests (the symbol pale) and holds again once the category comes back. An open follow-up locks it,
 * and a new follow-up takes it back (merge.ts). A transaction without a category can't be checked (Vincent, 2026-12-11).
 */
import type { NewEntry } from './log/types';
import { categoryKey } from './names';

/**
 * yes: checked with the current category; rests: checked with another one; locked: a follow-up is open; uncategorized:
 * no category, so nothing to check (Vincent, 2026-12-11: "Unkategorisierte dürfen nicht validiert werden können").
 */
export type CheckState = 'yes' | 'rests' | 'no' | 'locked' | 'uncategorized';

/** Whether a tap, F or the bar can check it (or take its check back). */
export const canCheck = (s: CheckState): boolean => s !== 'locked' && s !== 'uncategorized';

/** The values of the column "Geprüft" (a resting check counts as not checked). */
export const CHECKED_YES = 'Ja';
export const CHECKED_NO = 'Nein';

const same = (a: string | null, b: string | null): boolean => (a === null || b === null ? a === b : categoryKey(a) === categoryKey(b));

/**
 * A transaction's state: checked with category `checkedWith` (undefined: not checked), its category now (null: none),
 * and whether a follow-up is open on it.
 */
export function checkStateOf(checkedWith: string | null | undefined, category: string | null, followUp: boolean): CheckState {
  if (followUp) return 'locked';
  if (category === null) return 'uncategorized';
  if (checkedWith === undefined) return 'no';
  return same(checkedWith, category) ? 'yes' : 'rests';
}

/**
 * The lines that check (on) or take back the check of these transactions, given each one's state and category now:
 * on checks every one not checked yet (a resting one again, with its category now); off takes back every check, also a
 * resting one. A locked one (follow-up open) or one without a category is left out either way.
 */
export function checkLines(ids: Iterable<string>, on: boolean, state: (tx: string) => CheckState, category: (tx: string) => string | null): NewEntry[] {
  const out: NewEntry[] = [];
  for (const tx of ids) {
    const s = state(tx);
    if (!canCheck(s)) continue;
    if (on && s !== 'yes') out.push({ type: 'check', tx, checked: true, category: category(tx) });
    else if (!on && (s === 'yes' || s === 'rests')) out.push({ type: 'check', tx, checked: false });
  }
  return out;
}

/**
 * What the bar's "Geprüft" does for the marked ones: take every check back when all that can be checked are (the symbol
 * shows it filled, like a row's), else check them. null when none of them can be checked (locked or without a category).
 */
export function barTurnsOn(ids: Iterable<string>, state: (tx: string) => CheckState): boolean | null {
  let any = false;
  for (const tx of ids) {
    const s = state(tx);
    if (!canCheck(s)) continue;
    any = true;
    if (s !== 'yes') return true;
  }
  return any ? false : null;
}

/**
 * Renaming, moving or merging a category carries the checks along (they name the category as it was): every check whose
 * category lies inside gets a new line with the category's new path, so it still holds.
 */
export function movedChecks(checks: ReadonlyMap<string, string | null>, inside: (c: string) => boolean, to: (c: string) => string): NewEntry[] {
  const out: NewEntry[] = [];
  for (const [tx, c] of checks) if (c !== null && inside(c)) out.push({ type: 'check', tx, checked: true, category: to(c) });
  return out;
}
