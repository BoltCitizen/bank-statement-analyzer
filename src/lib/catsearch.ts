/**
 * Search or create a category (Vincent, 2026-12-07): one field for both. The query names a path, levels
 * separated by ">" (or "›"); each level is matched tolerantly (case, umlauts, small typos) against the
 * existing categories. A new category is offered only where nothing matches exactly, and a near miss is
 * shown as "Meintest du …?" first, so a typo never creates a second category.
 */
import { CATEGORY_SEP, categoryKey, normalizeCategory } from './names';

const alnum = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

/** Lower case, no diacritics, ß → ss; the form everything is compared in. */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replaceAll('ß', 'ss')
    .toLowerCase()
    .trim();
}

/** The query's levels, trimmed; a trailing ">" leaves an empty last level ("one level deeper"). */
export function splitQuery(query: string): string[] {
  const parts = query.replace(/^\s*#/, '').split(/[>›]/).map((p) => p.trim());
  while (parts.length > 1 && parts[parts.length - 1] === '' && parts[parts.length - 2] === '') parts.pop();
  return parts;
}

/** The category the query names once spelled out, or null for an empty query. */
export function typedPath(query: string): string | null {
  const name = normalizeCategory(splitQuery(query).filter(Boolean).join(CATEGORY_SEP));
  return name || null;
}

/** Levenshtein distance, capped (stops early above max). */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = cur[0]!;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Typos allowed for a word: none under 4 letters, one up to 7, two beyond. */
const slack = (w: string) => (w.length < 4 ? 0 : w.length < 8 ? 1 : 2);

/**
 * How well one typed level matches one category level: 4 exact, 3 starts with it, 2 contains it,
 * 1 a typo away (per word), 0 no match. Several words in the typed level must all match.
 */
export function levelScore(typed: string, level: string): number {
  const t = fold(typed);
  const l = fold(level);
  if (!t) return 1;
  if (t === l) return 4;
  if (l.startsWith(t)) return 3;
  const words = t.split(/[\s-]+/).filter(Boolean);
  const lwords = l.split(/[\s-]+/).filter(Boolean);
  let min = 4;
  for (const w of words) {
    let s = 0;
    if (l.includes(w)) s = 2;
    else if (lwords.some((lw) => editDistance(w, lw, slack(w)) <= slack(w))) s = 1;
    else if (lwords.some((lw) => lw.startsWith(w.slice(0, -1)) && w.length >= 4)) s = 1;
    if (!s) return 0;
    min = Math.min(min, s);
  }
  return min;
}

export interface Match {
  category: string;
  score: number;
}

/**
 * Categories matching the query, best first. One level typed: its words may match anywhere in the path.
 * Several levels: they must match levels of the category in order (not necessarily adjacent), and the
 * category must have at least as many levels.
 */
export function searchCategories(query: string, known: readonly string[]): Match[] {
  const parts = splitQuery(query);
  const typedLevels = parts.filter(Boolean);
  const out: Match[] = [];
  for (const category of known) {
    const levels = category.split(CATEGORY_SEP);
    let score = 0;
    if (!typedLevels.length) score = 1;
    else if (parts.length === 1) {
      // Words anywhere: "wohnen strom" finds "Ausgaben › Wohnen › Strom".
      const whole = levelScore(typedLevels[0]!, levels.join(' '));
      const last = levelScore(typedLevels[0]!, levels[levels.length - 1]!);
      score = Math.max(whole, last * 1.5);
    } else {
      if (levels.length < typedLevels.length) continue;
      let li = 0;
      let sum = 0;
      for (const t of typedLevels) {
        let s = 0;
        while (li < levels.length) {
          s = levelScore(t, levels[li++]!);
          if (s) break;
        }
        if (!s) {
          sum = 0;
          break;
        }
        sum += s;
      }
      score = sum ? sum / typedLevels.length + (levels.length === typedLevels.length ? 0.5 : 0) : 0;
    }
    if (score) out.push({ category, score: score - levels.length * 0.01 });
  }
  return out.sort((a, b) => b.score - a.score || alnum.compare(a.category, b.category) || a.category.localeCompare(b.category, 'de'));
}

/** The known category spelled like the query (case and spelling rules aside), or null. */
export function exactCategory(query: string, known: readonly string[]): string | null {
  const t = typedPath(query);
  if (!t) return null;
  const key = categoryKey(t);
  return known.find((c) => categoryKey(c) === key) ?? null;
}

/** Known categories a typo away from the whole typed path (not the exact one): "Meintest du …?". */
export function similarCategories(query: string, known: readonly string[]): string[] {
  const t = typedPath(query);
  if (!t) return [];
  const ft = fold(t);
  const out: { c: string; d: number }[] = [];
  for (const c of known) {
    const fc = fold(c);
    if (fc === ft) continue;
    const d = editDistance(ft, fc, 2);
    if (d <= 2) out.push({ c, d });
    else {
      // Same path but the last level is a typo away ("Wohnen › Strom" vs "Wohnen › Strohm").
      const a = ft.split(CATEGORY_SEP);
      const b = fc.split(CATEGORY_SEP);
      if (a.length === b.length && a.slice(0, -1).join('|') === b.slice(0, -1).join('|')) {
        const dl = editDistance(a[a.length - 1]!, b[b.length - 1]!, 2);
        if (dl <= 2) out.push({ c, d: dl + 0.5 });
      }
    }
  }
  return out.sort((x, y) => x.d - y.d).map((x) => x.c);
}

/** The path's levels, each with whether that prefix is new (no known category has it). */
export function pathParts(path: string, known: readonly string[]): { name: string; isNew: boolean }[] {
  const prefixes = new Set<string>();
  for (const c of known) {
    const l = c.split(CATEGORY_SEP);
    for (let i = 1; i <= l.length; i++) prefixes.add(categoryKey(l.slice(0, i).join(CATEGORY_SEP)));
  }
  const levels = path.split(CATEGORY_SEP);
  return levels.map((name, i) => ({ name, isNew: !prefixes.has(categoryKey(levels.slice(0, i + 1).join(CATEGORY_SEP))) }));
}

/**
 * Children to go one level deeper from the query: the next level of every known category under the
 * typed prefix (the levels before the last one), filtered by the last level as typed. Each comes with
 * the query that opens the level below, its full category name, and whether it is a leaf (no known
 * category below it): a leaf is chosen at once (Vincent, 2026-12-07: no second tap at the bottom). With numbers, in
 * their order, else alphabetical.
 */
export function deeperOptions(query: string, known: readonly string[], numbers?: ReadonlyMap<string, string>): { name: string; query: string; path: string; leaf: boolean }[] {
  const parts = splitQuery(query);
  const prefix = parts.slice(0, -1).filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  const seen = new Map<string, { name: string; levels: string[]; leaf: boolean }>();
  for (const c of known) {
    const levels = c.split(CATEGORY_SEP);
    if (levels.length <= prefix.length) continue;
    if (!prefix.every((p, i) => categoryKey(p) === categoryKey(levels[i]!))) continue;
    const child = levels[prefix.length]!;
    if (last && !levelScore(last, child)) continue;
    const key = categoryKey(child);
    const deeper = levels.length > prefix.length + 1;
    const had = seen.get(key);
    if (had) had.leaf &&= !deeper;
    else seen.set(key, { name: child, levels: levels.slice(0, prefix.length + 1), leaf: !deeper });
  }
  return [...seen.values()]
    .map((o) => ({ name: o.name, query: o.levels.join(' > ') + ' > ', path: o.levels.join(CATEGORY_SEP), leaf: o.leaf }))
    .sort((a, b) => {
      const x = numbers?.get(a.path);
      const y = numbers?.get(b.path);
      return x && y ? compareNumbers(x, y) : a.name.localeCompare(b.name, 'de');
    });
}

/**
 * The level "Kategorie wählen" opens at for the category now set (Vincent, 2026-12-26: "nicht vorne im Baum anfangen,
 * sondern bei der aktuellen kategorie"; "auch die Ebene direkt geöffnet um gleich unterkategorie oder vorgang zu
 * machen"): the category itself, so a new one goes below it at once. With onlyParents (no new ones) a category without
 * sub-categories has nothing to open: the level it stands on. Levels no known category is or lies below (a new category
 * not saved yet, a hidden closed Vorgang) are left out.
 */
export function startLevel(category: string | null | undefined, known: readonly string[], onlyParents = false): string[] {
  const level = category ? category.split(CATEGORY_SEP) : [];
  const below = (c: string) => {
    const parts = c.split(CATEGORY_SEP);
    return parts.length >= level.length + (onlyParents ? 1 : 0) && level.every((l, i) => categoryKey(l) === categoryKey(parts[i]!));
  };
  while (level.length && !known.some(below)) level.pop();
  return level;
}

/**
 * The categories (by key) that have a sub-category other than a Vorgang (Vincent, 2026-12-10: "Ein Knoten soll nicht als
 * Kategorie gewählt werden dürfen für Regeln und Manuell. Außer es sind nur Vorgänge unter dem Knoten"): "Manuell" and the
 * rule editor can't choose them, and the rule table marks a rule leading to one. paths: every category and level.
 */
export function lockedNodes(paths: Iterable<string>, isVorgang: (path: string) => boolean): Set<string> {
  const out = new Set<string>();
  for (const p of paths) {
    const i = p.lastIndexOf(CATEGORY_SEP);
    if (i >= 0 && !isVorgang(p)) out.add(categoryKey(p.slice(0, i)));
  }
  return out;
}

/** Parent path → child key → child path, for every level of the known categories. */
function childrenOf(known: readonly string[]): Map<string, Map<string, string>> {
  const children = new Map<string, Map<string, string>>();
  for (const c of known) {
    const levels = c.split(CATEGORY_SEP);
    for (let i = 0; i < levels.length; i++) {
      const parent = levels.slice(0, i).join(CATEGORY_SEP);
      const path = levels.slice(0, i + 1).join(CATEGORY_SEP);
      let kids = children.get(parent);
      if (!kids) children.set(parent, (kids = new Map()));
      const key = categoryKey(levels[i]!);
      if (!kids.has(key)) kids.set(key, path);
    }
  }
  return children;
}

const lastName = (path: string) => path.split(CATEGORY_SEP).at(-1)!;
const byName = (a: string, b: string) => lastName(a).localeCompare(lastName(b), 'de');

/** Vorgänge by their Name, alphanumerically ("Reise 2" before "Reise 10"; Vincent, 2026-12-22). */
export const byVorgangName = (a: string, b: string) => alnum.compare(lastName(a), lastName(b));

/**
 * The automatic numbers the app showed until numbers were stored (log format 2, 2026-12-08), like the Python app's tree
 * ids: per level its children in alphabetical order, counted from 1. Categories named in lines of format 2 or older keep
 * these numbers (categoryNumbers); never change this.
 */
export function legacyNumbers(known: readonly string[]): Map<string, string> {
  const children = childrenOf(known);
  const out = new Map<string, string>();
  const walk = (parent: string, prefix: string) => {
    [...(children.get(parent)?.values() ?? [])].sort(byName).forEach((path, i) => {
      const nr = prefix ? `${prefix}.${i + 1}` : String(i + 1);
      out.set(path, nr);
      walk(path, nr);
    });
  };
  walk('', '');
  return out;
}

/** The numbers fixed so far: stored per category key (null = taken away), and the categories of the older lines. */
export interface FixedNumbers {
  stored: ReadonlyMap<string, number | null>;
  legacy: readonly string[];
}

/** The number each category key keeps: its stored one (null = taken away), else the automatic one of the older lines. */
export function keptNumbers(fixed: FixedNumbers): Map<string, number | null> {
  const out = new Map<string, number | null>();
  for (const [path, nr] of legacyNumbers(fixed.legacy)) out.set(categoryKey(path), Number(nr.split('.').at(-1)));
  for (const [key, n] of fixed.stored) out.set(key, n);
  return out;
}

/**
 * Number of every category and every level above one ("1", "1.2"; Vincent, 2026-12-08: "Zahlen kürzel für schnellere
 * Eingabe"; never shown since 2026-12-11, they only hold the order). Numbers are fixed (Vincent, 2026-12-08): each level has its own place among its siblings, stored with the
 * category (a log line "categoryNumber"), or, for categories of the older lines, the automatic number they had then.
 * Every level is numbered 1, 2, 3 … in that order, without gaps (Vincent, 2026-12-08: a category no longer in use
 * leaves no gap, "6 hätte zur 5 werden sollen"); DataFolder.write stores the numbers as shown (categorynumbers.ts).
 * A level without one (a new category before it is saved) comes last; saving fixes it. Two siblings with the same
 * number (two devices at once): the first by name comes first.
 * On every level the Vorgänge (keys in vorgaenge, open and closed alike) come after all the other categories, sorted
 * by Name (Vincent, 2026-12-22), whatever number they have stored.
 */
export function categoryNumbers(
  known: readonly string[],
  fixed: FixedNumbers = { stored: new Map(), legacy: known },
  vorgaenge: { has(key: string): boolean } = new Set<string>(),
): Map<string, string> {
  const children = childrenOf(known);
  const kept = keptNumbers(fixed);
  const out = new Map<string, string>();
  const walk = (parent: string, prefix: string) => {
    const kids = [...(children.get(parent)?.values() ?? [])].sort(byName).map((path) => {
      const n = kept.get(categoryKey(path)) ?? null;
      // A top-level category is never a Vorgang (vorgang.ts).
      return { path, vorgang: !!parent && vorgaenge.has(categoryKey(path)), n: n !== null && Number.isInteger(n) && n >= 1 ? n : Infinity };
    });
    // A stable sort: the same number keeps the name order, and the ones without a number come last by name.
    kids.sort((a, b) => {
      if (a.vorgang !== b.vorgang) return a.vorgang ? 1 : -1;
      if (a.vorgang) return byVorgangName(a.path, b.path);
      return a.n === b.n ? 0 : a.n - b.n;
    });
    kids.forEach((k, i) => {
      const nr = prefix ? `${prefix}.${i + 1}` : String(i + 1);
      out.set(k.path, nr);
      walk(k.path, nr);
    });
  };
  walk('', '');
  return out;
}

/** Compares two numbers part by part ("1.10" after "1.9"). */
export function compareNumbers(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return x.length - y.length;
}
