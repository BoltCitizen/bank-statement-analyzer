/**
 * The categories in use and their order. A category exists only through its uses (Manuell, a rule). Its place comes from
 * its Name alone (Vincent, 2026-12-29: always alphanumeric; catsearch.ts categoryNumbers): from 2026-12-08 to 2026-12-29
 * every level had an order of its own, stored as "categoryNumber" lines. Those lines are no longer written, and the ones
 * in older logs count for nothing.
 */
import { categoryNumbers, compareCategories } from './catsearch';
import type { State } from './log/merge';
import type { NewEntry } from './log/types';
import { ruleCategories } from './rules/split';
import { CATEGORY_SEP, categoryKey, parentOf } from './names';
import type { Vorgang } from './vorgang';

/** All categories in use, sorted: the manual ones and those of the rules. */
export function knownCategoriesOf(st: State): string[] {
  const cats = new Set<string>();
  for (const c of st.tx.values()) if (c.category) cats.add(c.category);
  for (const r of st.rules) for (const c of ruleCategories(r)) cats.add(c);
  return [...cats].sort(compareCategories);
}

/** Full number of every category and level ("1.2") in a state: their order. */
export function numbersOf(st: State, known: readonly string[] = knownCategoriesOf(st)): Map<string, string> {
  return categoryNumbers(known, st.vorgaenge);
}

/** The Vorgänge whose category is still in use (numbers: numbersOf the same state); the others went with their last use. */
export function usedVorgaenge(st: State, numbers: ReadonlyMap<string, string>): Map<string, Vorgang> {
  const keys = new Set([...numbers.keys()].map(categoryKey));
  return new Map([...st.vorgaenge].filter(([k]) => keys.has(k)));
}

/**
 * Lines that end the Vorgänge whose category is gone: no mark lives on unseen (Vincent, 2026-12-26: an empty one kept its
 * Oberkategorie from closing). DataFolder.write adds them to every step, before its own lines (what older steps left) and
 * after them (a category the step takes the last use from), so "Rückgängig" brings the mark back.
 */
export function vorgangRepairs(st: State): NewEntry[] {
  if (!st.vorgaenge.size) return [];
  const used = usedVorgaenge(st, numbersOf(st));
  return [...st.vorgaenge].filter(([k]) => !used.has(k)).map(([, { category }]) => ({ type: 'categoryVorgang', category, state: null }));
}

/** A category's own number on its level (the last part of "1.2"). */
function local(numbers: ReadonlyMap<string, string>, path: string): number {
  return Number(numbers.get(path)?.split('.').at(-1) ?? 0);
}

/** The categories directly below parent ('' = the top level), in their order. */
export function levelOf(numbers: ReadonlyMap<string, string>, parent: string): string[] {
  const depth = parent ? parent.split(CATEGORY_SEP).length + 1 : 1;
  return [...numbers.keys()]
    .filter((c) => c.split(CATEGORY_SEP).length === depth && parentOf(c) === parent)
    .sort((a, b) => local(numbers, a) - local(numbers, b));
}
