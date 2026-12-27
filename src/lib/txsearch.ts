/**
 * The search of a transaction list (Vincent, 2026-12-26: "eine Suche, die alle Felder gleichzeitig durchsucht"): every
 * word of the query must stand in some field, hidden columns included; case and accents are ignored, as in Regeln.
 */
import { fold } from './catsearch';
import { dates } from './dates.svelte';
import { formatCents } from './format';
import { COLUMNS, type ColumnKey, type RowContext } from './table';
import type { Transaction } from './transactions';

/** Fixed marks rather than content: "ja" or "Bank" would find nearly every row. Their column filters do that. */
const LEFT_OUT: ColumnKey[] = ['checked', 'source'];

/** A date as it may be typed: 24.12.2026 and 24.12.26, and 2026-12-24 while dates show so. */
function dateText(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}.${m}.${y}\n${d}.${m}.${y.slice(2)}${dates.yearFirst ? `\n${iso}` : ''}` : '';
}

/** An amount as shown and as typed, with a plain minus: -1.234,50 € and -1234,50. */
const amountText = (cents: number): string => `${formatCents(cents)}\n${(cents / 100).toFixed(2).replace('.', ',')}`;

const plain = (s: string): string => fold(s.replaceAll('−', '-'));

/** Everything the search looks through for one transaction. */
export function searchText(t: Transaction, ctx: RowContext): string {
  const parts = COLUMNS.filter((c) => !LEFT_OUT.includes(c.key)).map((c) => {
    const v = c.get(t, ctx);
    if (c.kind === 'amount') return amountText(Number(v));
    return c.kind === 'date' ? dateText(String(v)) : String(v);
  });
  for (const n of ctx.notes(t)) if (n.due) parts.push(dateText(n.due));
  return plain(parts.join('\n'));
}

/** The words of a query; none: the search is empty and keeps every row. */
export const searchWords = (query: string): string[] => plain(query).split(/\s+/).filter(Boolean);

export const searchMatches = (text: string, words: string[]): boolean => words.every((w) => text.includes(w));
