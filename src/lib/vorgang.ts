/**
 * Vorgänge (Vincent, 2026-12-08, instead of Gruppen): a sub-category marked as a Vorgang, e.g. "Ausgaben › Urlaub ›
 * Teneriffa 2026", a refund still to come or money lent; "offen" while bookings are still missing, "abgeschlossen" once
 * it is complete. A closed one and everything below it count into its Oberkategorie in Auswertung without being shown
 * there (unless "Vorgänge" shows them), are not offered in "Kategorie wählen" (only "Manuell" shows them after the chip
 * "Abgeschlossene"), and no rule is newly led to them; rules from before stay, and a new transaction one puts there with
 * an import opens it again (Vincent, 2026-12-26: reopen.ts). Only a sub-category can be a Vorgang: a top-level one has nothing to
 * count into. No Vorgang lies in another one (Vincent, 2026-12-26: nestedWith). In the code "archived" means closed.
 */
import { CATEGORY_SEP, categoryKey } from './names';

/** A Vorgang as its line wrote it (the category's spelling) and whether it is closed. */
export interface Vorgang {
  category: string;
  closed: boolean;
}
/** The Vorgänge by categoryKey. */
export type VorgangMap = ReadonlyMap<string, Vorgang>;
/** Which Vorgänge Auswertung shows on their own (Vincent, 2026-12-08); the others count into their Oberkategorie. */
export type VorgangShow = 'none' | 'open' | 'closed' | 'all';

/**
 * The highest level of path, in its spelling, that is a Vorgang matching want (by default a closed one), or null:
 * "Ausgaben › Urlaub › Teneriffa 2026 › Flug" → "Ausgaben › Urlaub › Teneriffa 2026". A top-level one is ignored.
 */
export function vorgangLevel(path: string, vorgaenge: VorgangMap, want: (v: Vorgang) => boolean = (v) => v.closed): string | null {
  if (!vorgaenge.size || !path) return null;
  const parts = path.split(CATEGORY_SEP);
  for (let i = 2; i <= parts.length; i++) {
    const level = parts.slice(0, i).join(CATEGORY_SEP);
    const v = vorgaenge.get(categoryKey(level));
    if (v && want(v)) return level;
  }
  return null;
}

/**
 * The other Vorgänge above or below path, which keep it from being one (Vincent, 2026-12-26: "Vorgänge sollen auch nicht
 * verschachtelt sein können"), the ones above first. Nested ones can still be there from older steps or two devices.
 */
export function nestedWith(path: string, vorgaenge: VorgangMap): { above: string[]; below: string[] } {
  const key = categoryKey(path);
  const others = [...vorgaenge].filter(([k]) => k.includes(CATEGORY_SEP));
  return {
    above: others.filter(([k]) => key.startsWith(k + CATEGORY_SEP)).map(([, v]) => v.category),
    below: others.filter(([k]) => k.startsWith(key + CATEGORY_SEP)).map(([, v]) => v.category),
  };
}

/** Why there can be no Vorgang in this one, the same words everywhere. */
export const noVorgangIn = (above: string): string => `Kein Vorgang im Vorgang „${above.split(CATEGORY_SEP).at(-1)}“ möglich`;

/**
 * Why the new Vorgänge of one window can't all be made: one would lie in another. Neither is there yet, so "Kategorie
 * wählen" can't know. Null when they can.
 */
export function nestedNew(categories: readonly string[]): string | null {
  const made = new Map(categories.map((c) => [categoryKey(c), { category: c, closed: false }]));
  for (const c of categories) {
    const above = nestedWith(c, made).above[0];
    if (above) return `„${c.split(CATEGORY_SEP).at(-1)}“: ${noVorgangIn(above)}.`;
  }
  return null;
}

/**
 * How a category reads (CategoryName): split where its Vorgang starts, a closed one first, else the highest open one,
 * e.g. { head: "Ausgaben › Urlaub › ", tail: "Teneriffa 2026", closed: true }; null outside every Vorgang.
 */
export function vorgangSplit(path: string, vorgaenge: VorgangMap): { head: string; tail: string; closed: boolean } | null {
  const closed = vorgangLevel(path, vorgaenge);
  const level = closed ?? vorgangLevel(path, vorgaenge, () => true);
  if (!level) return null;
  const at = level.lastIndexOf(CATEGORY_SEP) + CATEGORY_SEP.length;
  return { head: path.slice(0, at), tail: path.slice(at), closed: !!closed };
}

/**
 * Auswertung: the level at which a category counts into its Oberkategorie because show hides its kind of Vorgang
 * ("Keine": every one; "Offene": the closed ones; "Abgeschlossene": the open ones; "Alle": none), or null.
 */
export function hiddenLevel(path: string, vorgaenge: VorgangMap, show: VorgangShow): string | null {
  if (show === 'all') return null;
  return vorgangLevel(path, vorgaenge, (v) => show === 'none' || (show === 'open' ? v.closed : !v.closed));
}

/** The choices of "Vorgänge" in Auswertung; "Alle" on top (Vincent, 2026-12-17), the default stays "Nur offene". */
export const VORGANG_SHOWS: [VorgangShow, string][] = [
  ['all', 'Alle'],
  ['open', 'Nur offene'],
  ['closed', 'Nur abgeschlossene'],
  ['none', 'Keine'],
];

/** The newest booking date among a list of bookings (TT.MM.JJJJ is the caller's), or null. */
export function lastDate(dates: Iterable<string>): string | null {
  let last: string | null = null;
  for (const d of dates) if (!last || d > last) last = d;
  return last;
}
