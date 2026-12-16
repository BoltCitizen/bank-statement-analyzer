/**
 * "Geprüft" (Vincent, 2026-12-08): a mark the user sets on a transaction after checking its category by hand, once a
 * month or so, going through the list chronologically. Never set by a rule and never together with "Manuell": always its
 * own step. It holds only for the category it was given with, and once gone it stays gone (Vincent, 2026-12-12: "wenn
 * durch irgendwas der geprüft status weggeht, bleibt er weg"): every step that changes the category takes it back in
 * the same step (checkRepairs, written by DataFolder.write), so it never holds again when the category comes back;
 * "Rückgängig" of that step brings it back (his choice). An open follow-up locks it, and a new follow-up takes it back
 * (merge.ts). A transaction without a category can't be checked (Vincent, 2026-12-11).
 */
import type { State } from './log/merge';
import type { LogEntry, NewEntry } from './log/types';
import { categoryKey } from './names';
import { effectiveOf } from './rules/followup';

/**
 * yes: checked with the current category; no: not checked (also a check given with another category that no step has
 * taken back yet, as older logs and another device's lines can hold: it never counts); locked: a follow-up is open;
 * uncategorized: no category, so nothing to check (Vincent, 2026-12-11: "Unkategorisierte dürfen nicht validiert werden
 * können").
 */
export type CheckState = 'yes' | 'no' | 'locked' | 'uncategorized';

/** Whether a tap, G or the bar can check it (or take its check back). */
export const canCheck = (s: CheckState): boolean => s !== 'locked' && s !== 'uncategorized';

/** The values of the column "Geprüft". */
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
  return checkedWith !== undefined && same(checkedWith, category) ? 'yes' : 'no';
}

/** Lines that never change a transaction's category: a step of only these needs no check repairs. */
const NEUTRAL: ReadonlySet<LogEntry['type']> = new Set<LogEntry['type']>(['device', 'check', 'exclusion', 'categoryNote', 'categoryNumber', 'categoryVorgang', 'groupIgnore', 'groupColumns', 'ruleSettings', 'cpi', 'view']);

/** Whether these lines can change a transaction's category (a manual one, a rule, a new transaction, a Kommentar or a follow-up a rule looks at). */
export const changesCategories = (entries: readonly NewEntry[]): boolean => entries.some((e) => !NEUTRAL.has(e.type));

/**
 * The lines that take back every check whose transaction no longer has the category it was checked with (Vincent,
 * 2026-12-12: once gone, it stays gone). DataFolder.write adds them to every step that can change a category, before its
 * own lines (checks an older log, another device or an older app left with another category: Vincent's choice, they
 * fall away) and after them (the checks the step itself ends), so they are one step with it for "Rückgängig". A check
 * on a transaction the state doesn't know (its import taken back) is left alone.
 */
export function checkRepairs(st: State): NewEntry[] {
  if (!st.checks.size) return [];
  const effective = effectiveOf(st);
  const out: NewEntry[] = [];
  for (const [tx, with_] of st.checks) {
    const e = effective.get(tx);
    if (e && checkStateOf(with_, e.category, false) !== 'yes') out.push({ type: 'check', tx, checked: false });
  }
  return out;
}

/**
 * The lines that check (on) or take back the check of these transactions, given each one's state and category now:
 * on checks every one not checked yet, with its category now; off takes back every check. A locked one (follow-up
 * open) or one without a category is left out either way.
 */
export function checkLines(ids: Iterable<string>, on: boolean, state: (tx: string) => CheckState, category: (tx: string) => string | null): NewEntry[] {
  const out: NewEntry[] = [];
  for (const tx of ids) {
    const s = state(tx);
    if (!canCheck(s)) continue;
    if (on && s !== 'yes') out.push({ type: 'check', tx, checked: true, category: category(tx) });
    else if (!on && s === 'yes') out.push({ type: 'check', tx, checked: false });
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
 * category lies inside gets a new line with the category's new path, so it still holds (Vincent, 2026-12-08) and
 * checkRepairs sees no change.
 */
export function movedChecks(checks: ReadonlyMap<string, string | null>, inside: (c: string) => boolean, to: (c: string) => string): NewEntry[] {
  const out: NewEntry[] = [];
  for (const [tx, c] of checks) if (c !== null && inside(c)) out.push({ type: 'check', tx, checked: true, category: to(c) });
  return out;
}
