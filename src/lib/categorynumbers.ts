/**
 * Fixed category numbers (Vincent, 2026-12-08): a new category gets the lowest free number on its level when it is
 * first saved, and keeps it; only "Name & Nummer ändern", "Verschieben" and dragging in Auswertung change it.
 * Categories of the lines before numbers were stored keep the automatic numbers they showed then (catsearch.ts
 * legacyNumbers).
 */
import { categoryNumbers, legacyNumbers } from './catsearch';
import type { State } from './log/merge';
import type { NewEntry } from './log/types';
import { CATEGORY_SEP, categoryKey, joinCategory, parentOf } from './names';

/** All categories in use, sorted: the manual ones and those of the rules. */
export function knownCategoriesOf(st: State): string[] {
  const cats = new Set<string>();
  for (const c of st.tx.values()) if (c.category) cats.add(c.category);
  for (const r of st.rules) cats.add(r.category);
  return [...cats].sort((a, b) => a.localeCompare(b, 'de'));
}

/** Full number of every category and level ("1.2") in a state. */
export function numbersOf(st: State, known: readonly string[] = knownCategoriesOf(st)): Map<string, string> {
  return categoryNumbers(known, { stored: st.numbers, legacy: st.legacyCategories });
}

/** Every level of a category: "A · B · C" → "A", "A · B", "A · B · C". */
function levelsOf(category: string): string[] {
  const parts = category.split(CATEGORY_SEP);
  return parts.map((_, i) => parts.slice(0, i + 1).join(CATEGORY_SEP));
}

/** The keys of every category and level that has a fixed number now: a stored one, or one of the older lines. */
function fixedKeys(st: State): Set<string> {
  const keys = new Set<string>();
  for (const [k, n] of st.numbers) if (n !== null) keys.add(k);
  for (const path of legacyNumbers(st.legacyCategories).keys()) {
    const k = categoryKey(path);
    if (!st.numbers.has(k)) keys.add(k);
  }
  return keys;
}

/**
 * Number lines for the categories a step starts to use (DataFolder.write adds them to the step): every level of a
 * category the step names that has no fixed number yet gets the number it shows, which for a new one is the lowest
 * free number on its level. Levels the step numbers itself ("Name & Nummer ändern") are left to it.
 */
export function newCategoryNumbers(st: State, entries: readonly NewEntry[]): NewEntry[] {
  const named = new Set<string>();
  const given = new Map<string, number | null>();
  for (const e of entries) {
    if (e.type === 'categorize' && e.category) named.add(e.category);
    else if (e.type === 'rule' && !e.deleted) named.add(e.category);
    else if (e.type === 'categoryNumber') given.set(categoryKey(e.category), e.n);
  }
  if (!named.size) return [];
  const fixed = fixedKeys(st);
  const open = [...named].flatMap(levelsOf).filter((p) => !fixed.has(categoryKey(p)) && !given.has(categoryKey(p)));
  if (!open.length) return [];
  const stored = new Map(st.numbers);
  for (const [k, n] of given) stored.set(k, n);
  // Categories the step takes all numbers from (renamed or moved away) are gone after it: their numbers are free.
  const known = [...new Set([...knownCategoriesOf(st).filter((c) => given.get(categoryKey(c)) !== null), ...named])];
  const numbers = categoryNumbers(known, { stored, legacy: st.legacyCategories });
  const out: NewEntry[] = [];
  const done = new Set<string>();
  for (const path of open) {
    const k = categoryKey(path);
    const nr = numbers.get(path);
    if (done.has(k) || !nr) continue;
    done.add(k);
    out.push({ type: 'categoryNumber', category: path, n: Number(nr.split('.').at(-1)) });
  }
  return out;
}

/** A place in the category tree: below parent ('' = the top level), right after the category after (null = first). */
export interface Place {
  parent: string;
  after: string | null;
}

/** A category's own number on its level (the last part of "1.2"). */
function local(numbers: ReadonlyMap<string, string>, path: string): number {
  return Number(numbers.get(path)?.split('.').at(-1) ?? 0);
}

/** The categories directly below parent ('' = the top level), in number order. */
export function levelOf(numbers: ReadonlyMap<string, string>, parent: string): string[] {
  const depth = parent ? parent.split(CATEGORY_SEP).length + 1 : 1;
  return [...numbers.keys()]
    .filter((c) => c.split(CATEGORY_SEP).length === depth && parentOf(c) === parent)
    .sort((a, b) => local(numbers, a) - local(numbers, b));
}

/** A category's path after it (or one of its parents) went from path to next. */
function movedPath(c: string, path: string, next: string): string {
  return c === path || c.startsWith(path + CATEGORY_SEP) ? next + c.slice(path.length) : c;
}

/**
 * The own numbers a drop gives (Vincent, 2026-12-08: dragging a category in Auswertung renumbers every level it leaves
 * or enters 1, 2, 3 … in its order, without gaps; his choice over moving only the ones in between). The dropped one
 * goes right after place.after, or first. Returns each category on those levels whose number changes (the dropped one
 * always when its parent changes), by its path after the drop. Sub-categories keep their own numbers.
 */
export function dropNumbers(numbers: ReadonlyMap<string, string>, path: string, place: Place): Map<string, number> {
  const next = joinCategory(place.parent, path.split(CATEGORY_SEP).at(-1)!);
  const out = new Map<string, number>();
  const level = levelOf(numbers, place.parent).filter((c) => c !== path);
  level.splice(place.after === null ? 0 : level.indexOf(place.after) + 1, 0, path);
  level.forEach((c, i) => {
    if (c === path ? next !== path || local(numbers, c) !== i + 1 : local(numbers, c) !== i + 1) out.set(c === path ? next : c, i + 1);
  });
  if (parentOf(path) !== place.parent) {
    levelOf(numbers, parentOf(path))
      .filter((c) => c !== path)
      .forEach((c, i) => {
        if (local(numbers, c) !== i + 1) out.set(c, i + 1);
      });
  }
  return out;
}

/**
 * The full numbers a drop would change, by the categories' paths now ("1.1.3" → "1.3.2"): the live numbers while a
 * category is dragged. Sub-categories follow their parent.
 */
export function numbersAfterDrop(numbers: ReadonlyMap<string, string>, path: string, place: Place): Map<string, string> {
  const next = joinCategory(place.parent, path.split(CATEGORY_SEP).at(-1)!);
  const changes = dropNumbers(numbers, path, place);
  const own = new Map<string, number>();
  for (const c of numbers.keys()) {
    const p = movedPath(c, path, next);
    own.set(p, changes.get(p) ?? local(numbers, c));
  }
  const full = (p: string): string => {
    const up = parentOf(p);
    return (up ? `${full(up)}.` : '') + own.get(p);
  };
  const out = new Map<string, string>();
  for (const [c, nr] of numbers) {
    const nf = full(movedPath(c, path, next));
    if (nf !== nr) out.set(c, nf);
  }
  return out;
}
