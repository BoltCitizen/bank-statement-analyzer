/**
 * Fixed category numbers (Vincent, 2026-12-08): a new category gets the next number on its level when it is first
 * saved, and keeps its place; only "Verschieben" and dragging in Auswertung change it. Since 2026-12-11 the numbers are
 * never shown (Vincent: "Die Zahlen bei den Kategorien sollen wieder ganz raus"); they only hold the categories' order.
 * Categories of the lines before numbers were stored keep the automatic numbers they showed then (catsearch.ts
 * legacyNumbers). A category exists only through its uses: when the last one goes (Manuell, a rule, "Kategorie
 * löschen", "Zusammenführen", "Verschieben"), the numbers after it on its level close up (Vincent, 2026-12-08: "6 hätte
 * zur 5 werden sollen"), in the same step (numberRepairs). Vorgänge have no place of their own: they stand below the
 * other categories of their level, sorted by Name (Vincent, 2026-12-22; catsearch.ts categoryNumbers).
 */
import { categoryNumbers, keptNumbers } from './catsearch';
import type { State } from './log/merge';
import type { NewEntry } from './log/types';
import { ruleCategories } from './rules/split';
import { CATEGORY_SEP, categoryKey, joinCategory, parentOf } from './names';
import type { Vorgang } from './vorgang';

/** All categories in use, sorted: the manual ones and those of the rules. */
export function knownCategoriesOf(st: State): string[] {
  const cats = new Set<string>();
  for (const c of st.tx.values()) if (c.category) cats.add(c.category);
  for (const r of st.rules) for (const c of ruleCategories(r)) cats.add(c);
  return [...cats].sort((a, b) => a.localeCompare(b, 'de'));
}

/** Full number of every category and level ("1.2") in a state. */
export function numbersOf(st: State, known: readonly string[] = knownCategoriesOf(st)): Map<string, string> {
  return categoryNumbers(known, { stored: st.numbers, legacy: st.legacyCategories }, st.vorgaenge);
}

/** The Vorgänge whose category is still in use (numbers: numbersOf the same state); the others went with their last use. */
export function usedVorgaenge(st: State, numbers: ReadonlyMap<string, string>): Map<string, Vorgang> {
  const keys = new Set([...numbers.keys()].map(categoryKey));
  return new Map([...st.vorgaenge].filter(([k]) => keys.has(k)));
}

/** Every level of a category: "A › B › C" → "A", "A › B", "A › B › C". */
function levelsOf(category: string): string[] {
  const parts = category.split(CATEGORY_SEP);
  return parts.map((_, i) => parts.slice(0, i + 1).join(CATEGORY_SEP));
}

/**
 * The keys of every category and level in use that has a fixed number now: a stored one, or one of the older lines.
 * One no longer in use gave its place up, so the same Name used again later is a new category.
 */
function fixedKeys(st: State): Set<string> {
  const kept = keptNumbers({ stored: st.numbers, legacy: st.legacyCategories });
  const keys = new Set<string>();
  for (const path of numbersOf(st).keys()) {
    const k = categoryKey(path);
    if ((kept.get(k) ?? null) !== null) keys.add(k);
  }
  return keys;
}

/**
 * Lines that store the numbers as the tree shows them (catsearch.ts categoryNumbers: every level 1, 2, 3 … without
 * gaps): every category and level whose kept number differs gets its shown one. DataFolder.write adds them to every
 * step, before its own lines (gaps of older lines or of another device's step, so the step's numbers fit) and after
 * them (the gap a category leaves when the step takes its last use away), so "Rückgängig" brings the old numbers back.
 * A Vorgang whose category is gone stops being one in the same way: no mark lives on unseen (Vincent, 2026-12-26: an
 * empty one kept its Oberkategorie from closing).
 */
export function numberRepairs(st: State): NewEntry[] {
  const kept = keptNumbers({ stored: st.numbers, legacy: st.legacyCategories });
  const out: NewEntry[] = [];
  const numbers = numbersOf(st);
  const used = usedVorgaenge(st, numbers);
  for (const [k, { category }] of st.vorgaenge) if (!used.has(k)) out.push({ type: 'categoryVorgang', category, state: null });
  for (const [path, nr] of numbers) {
    const n = Number(nr.split('.').at(-1));
    if ((kept.get(categoryKey(path)) ?? null) !== n) out.push({ type: 'categoryNumber', category: path, n });
  }
  return out;
}

/** A step's lines with only the last number line per category: an earlier one would only be written over. */
export function lastNumbers(entries: readonly NewEntry[]): NewEntry[] {
  const last = new Map<string, NewEntry>();
  for (const e of entries) if (e.type === 'categoryNumber') last.set(categoryKey(e.category), e);
  return entries.filter((e) => e.type !== 'categoryNumber' || last.get(categoryKey(e.category)) === e);
}

/**
 * Number lines for the categories a step starts to use (DataFolder.write adds them to the step): every level of a
 * category the step names that has no fixed number yet gets the number it shows, which for a new one is the next
 * number on its level. Levels the step numbers itself (a rename, "Verschieben", dragging) are left to it.
 */
export function newCategoryNumbers(st: State, entries: readonly NewEntry[]): NewEntry[] {
  const named = new Set<string>();
  const given = new Map<string, number | null>();
  const vorgaenge = new Set(st.vorgaenge.keys());
  for (const e of entries) {
    if (e.type === 'categorize' && e.category) named.add(e.category);
    else if (e.type === 'rule' && !e.deleted) for (const c of ruleCategories(e)) named.add(c);
    else if (e.type === 'categoryNumber') given.set(categoryKey(e.category), e.n);
    else if (e.type === 'categoryVorgang') vorgaenge[e.state ? 'add' : 'delete'](categoryKey(e.category));
  }
  if (!named.size) return [];
  const fixed = fixedKeys(st);
  const open = [...named].flatMap(levelsOf).filter((p) => !fixed.has(categoryKey(p)) && !given.has(categoryKey(p)));
  if (!open.length) return [];
  const stored = new Map(st.numbers);
  for (const [k, n] of given) stored.set(k, n);
  // A Name used again after its category was gone is new: the place it had then is given away.
  for (const path of open) stored.set(categoryKey(path), null);
  // Categories the step takes all numbers from (renamed or moved away) are gone after it: their numbers are free.
  const known = [...new Set([...knownCategoriesOf(st).filter((c) => given.get(categoryKey(c)) !== null), ...named])];
  const numbers = categoryNumbers(known, { stored, legacy: st.legacyCategories }, vorgaenge);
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
