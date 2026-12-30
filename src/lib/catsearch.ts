/**
 * Search or create a category (Vincent, 2026-12-07): one field for both. The query names a path, levels
 * separated by ">" (or "›"); each level is matched tolerantly (case, umlauts, small typos) against the
 * existing categories. A new category is offered only where nothing matches exactly, and a near miss is
 * shown as "Meintest du …?" first, so a typo never creates a second category.
 */
import { CATEGORY_SEP, categoryKey, nameKey, normalizeCategory, parentOf } from './names';

const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
/** What a list of categories knows about them for their order: which are a Vorgang, open or closed. */
export interface OrderContext {
  vorgang?(path: string): boolean;
}

/** The Name "Sonstige", whatever its case: what fits nowhere else. */
const isOther = (name: string) => nameKey(name) === 'sonstige';

/**
 * The one order of categories, by Name or by whole path (Vincent, 2026-12-29: "Alle Sortierungen aller Kategorien ab jetzt
 * immer alphanumerisch"): case and accents aside, numbers as numbers ("Reise 2" before "Reise 10"), an Oberkategorie
 * before what lies below it. On each level first the categories, "Sonstige" last of them, then the Vorgänge, one named
 * "Sonstige" last of those (Vincent, 2026-12-30); desc (a column sorted Z–A) turns only the Names around, not these
 * groups. Names that differ only in case or accents keep a fixed order too. Make one per sorting: it remembers the paths.
 */
export function categoryOrder(vorgang?: (path: string) => boolean): (a: string, b: string, desc?: boolean) => number {
  const seen = new Map<string, { name: string; group: number }[]>();
  const levelsOf = (path: string) => {
    let levels = seen.get(path);
    if (!levels) {
      const names = path.split(CATEGORY_SEP);
      levels = names.map((name, i) => ({ name, group: (vorgang?.(names.slice(0, i + 1).join(CATEGORY_SEP)) ? 2 : 0) + (isOther(name) ? 1 : 0) }));
      seen.set(path, levels);
    }
    return levels;
  };
  return (a, b, desc = false) => {
    if (a === b) return 0;
    const x = levelsOf(a);
    const y = levelsOf(b);
    const way = desc ? -1 : 1;
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      const c = x[i]!.group - y[i]!.group || way * collator.compare(x[i]!.name, y[i]!.name);
      if (c) return c;
    }
    return way * (x.length - y.length || a.localeCompare(b, 'de'));
  };
}

/** categoryOrder where Vorgänge don't matter or aren't known. */
export const compareCategories = (a: string, b: string): number => categoryOrder()(a, b);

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
  return out.sort((a, b) => b.score - a.score || compareCategories(a.category, b.category));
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
 * their order (the Vorgänge last), else by Name.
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
      return x && y ? compareNumbers(x, y) : compareCategories(a.name, b.name);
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
/** By the own Name, the last level. */
const byName = (a: string, b: string) => compareCategories(lastName(a), lastName(b));

/** By Oberkategorie, then by Name: the order of "Nur Vorgänge" (Vincent, 2026-12-29). */
export const byParentThenName = (a: string, b: string) => compareCategories(parentOf(a), parentOf(b)) || byName(a, b);

/**
 * The order of every category and every level above one, as numbers ("1", "1.2"; never shown since 2026-12-11): each
 * level by Name (compareCategories), first the plain categories, then the Vorgänge (keys in vorgaenge, open and closed
 * alike; Vincent, 2026-12-22), "Sonstige" last of either (categoryOrder; Vincent, 2026-12-30). It comes from the Names alone (Vincent, 2026-12-29); the places older lines stored
 * ("categoryNumber") count no more.
 */
export function categoryNumbers(known: readonly string[], vorgaenge: { has(key: string): boolean } = new Set<string>()): Map<string, string> {
  const children = childrenOf(known);
  const out = new Map<string, string>();
  // A top-level category is never a Vorgang (vorgang.ts).
  const order = categoryOrder((path) => !!parentOf(path) && vorgaenge.has(categoryKey(path)));
  const walk = (parent: string, prefix: string) => {
    const kids = [...(children.get(parent)?.values() ?? [])].sort((a, b) => order(a, b));
    kids.forEach((path, i) => {
      const nr = prefix ? `${prefix}.${i + 1}` : String(i + 1);
      out.set(path, nr);
      walk(path, nr);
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
