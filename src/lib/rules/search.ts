/**
 * The search in Regeln (Vincent, 2026-12-08: "Such/Filterfunktion um schnell eine Regel zu finden"). A rule's number
 * is its place in the order, counted from 1; it is derived, never stored.
 */
import { fold } from '../catsearch';

/** What the search in Regeln looks through for one rule. */
export interface RuleText {
  /** Its number (place in the order, from 1). */
  nr: number;
  name: string;
  /** The condition as the list shows it. */
  condition: string;
  category: string;
  note?: string;
}

/**
 * The search in Regeln (Vincent, 2026-12-08: "Such/Filterfunktion um schnell eine Regel zu finden"): every word of
 * the query must stand in the rule's Name, condition, Kategorie or Kommentar (case and accents ignored, like the
 * category search). A query that is only a number also finds the rule with that number.
 */
export function ruleMatches(r: RuleText, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  if (/^\d+$/.test(q) && Number(q) === r.nr) return true;
  const hay = fold([r.name, r.condition, r.category, r.note ?? ''].join('\n'));
  return fold(q)
    .split(/\s+/)
    .every((w) => hay.includes(w));
}
