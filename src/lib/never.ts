/**
 * "Nie gruppieren" and "Nie vorschlagen" as their own screens under Einstellungen (Vincent, 2026-12-11): each entry is a
 * Kriterium, listed like the rules in Regeln (search, one row each, trash, marking). Both lists are built the same.
 */
import { fold } from './catsearch';
import { GROUP_COLUMNS, groupCondition, type GroupColumn } from './group';
import { whenLabel } from './rules/chips';
import type { TextField } from './rules/ast';
import { renderNode } from './rules/parse';
import { SUGGESTION_OP } from './suggest';

/** One entry of either list: its key in the app's state, and the Kriterium it stands for. */
export interface NeverItem {
  key: string;
  when: string;
}

const groupOrder = new Map<string, number>(GROUP_COLUMNS.map((c, i) => [c.column, i]));
const fieldOrder = new Map<string, number>([...SUGGESTION_OP.keys()].map((f, i) => [f, i]));
const byText = (a: string, b: string) => fold(a).localeCompare(fold(b), 'de');

/**
 * "Nie gruppieren": the criteria Kategorisieren never forms a group from, in the order of the columns under
 * "Gruppieren nach", then by text. The key is the state's (column + value).
 */
export function neverGroupItems(ignored: ReadonlyMap<string, { column: string; value: string }>): NeverItem[] {
  return [...ignored]
    .filter(([, g]) => groupOrder.has(g.column))
    .sort(([, a], [, b]) => groupOrder.get(a.column)! - groupOrder.get(b.column)! || byText(a.value, b.value))
    .map(([key, g]) => ({ key, when: groupCondition(g.column as GroupColumn, g.value) }));
}

/** A "Nie vorschlagen" key (exclusionKey) as the condition it keeps out of proposals (stored casefolded). */
export function excludedCondition(key: string): string {
  const i = key.indexOf('\u001f');
  const field = key.slice(0, i);
  return renderNode({ kind: 'text', field: field as TextField, op: SUGGESTION_OP.get(field) ?? 'contains', value: key.slice(i + 1) });
}

/** "Nie vorschlagen": the fragments never proposed for rules, in the order proposals use the fields, then by text. */
export function neverSuggestItems(exclusions: Iterable<string>): NeverItem[] {
  const value = (key: string) => key.slice(key.indexOf('\u001f') + 1);
  const field = (key: string) => fieldOrder.get(key.slice(0, key.indexOf('\u001f'))) ?? fieldOrder.size;
  return [...exclusions].sort((a, b) => field(a) - field(b) || byText(value(a), value(b))).map((key) => ({ key, when: excludedCondition(key) }));
}

/** The search of both screens: every word of the query stands in the Kriterium as shown (case and accents ignored). */
export function neverMatches(item: NeverItem, query: string): boolean {
  const q = fold(query);
  if (!q) return true;
  const hay = fold(whenLabel(item.when));
  return q.split(/\s+/).every((w) => hay.includes(w));
}
