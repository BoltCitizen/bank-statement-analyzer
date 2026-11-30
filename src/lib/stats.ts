/**
 * Statistics: totals per category and period. Derived from the transactions
 * and their effective categories every time; nothing here is stored.
 */
import { CATEGORY_SEP } from './names';
import type { Effective } from './rules/apply';
import type { Transaction } from './transactions';

export type PeriodKind = 'month' | 'year' | 'all';

export interface Period {
  kind: PeriodKind;
  /** Inclusive ISO dates; null = open. */
  from: string | null;
  to: string | null;
  label: string;
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** The period of this kind that contains the anchor date (ISO), moved by step periods. */
export function period(kind: PeriodKind, anchor: string, step = 0): Period {
  if (kind === 'all') return { kind, from: null, to: null, label: 'Alles' };
  let y = Number(anchor.slice(0, 4));
  if (kind === 'year') {
    y += step;
    return { kind, from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) };
  }
  let m = Number(anchor.slice(5, 7)) - 1 + step;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const mm = String(m + 1).padStart(2, '0');
  return { kind, from: `${y}-${mm}-01`, to: `${y}-${mm}-${last}`, label: `${MONTHS[m]} ${y}` };
}

export const UNCATEGORIZED = 'Ohne Kategorie';

export interface StatRow {
  /** Full category path ("Ausgaben · Wohnen"). */
  path: string;
  name: string;
  depth: number;
  cents: number;
  count: number;
  /** Total divided by the months the period's data covers. */
  perMonth: number;
  children: StatRow[];
  /** Transactions directly in this category (not in its children), newest first. */
  transactions: Transaction[];
}

export interface Stats {
  period: Period;
  income: number;
  expense: number;
  count: number;
  /** Months the data in the period covers (at least 1). */
  months: number;
  rows: StatRow[];
}

/** Calendar months from start to end, both inclusive: Jan 1 – Mar 31 = 3, Feb 1 – Feb 14 = 0.5. */
export function monthsBetween(start: string, end: string): number {
  const [y1, m1, d1] = start.split('-').map(Number) as [number, number, number];
  const [y2, m2, d2] = end.split('-').map(Number) as [number, number, number];
  const daysInEndMonth = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
  return (y2 - y1) * 12 + (m2 - m1) + (d2 - d1 + 1) / daysInEndMonth;
}

/**
 * Totals per category for the period. Parents add up their children; a
 * transaction without category goes to "Ohne Kategorie · Einnahmen" or
 * "· Ausgaben". Rows are sorted by the size of their total.
 */
export function computeStats(
  transactions: Iterable<Transaction>,
  effective: Map<string, Effective>,
  p: Period,
  today: string = new Date().toISOString().slice(0, 10),
): Stats {
  const inside = [...transactions].filter((t) => (!p.from || t.date >= p.from) && (!p.to || t.date <= p.to));
  const root: StatRow = { path: '', name: '', depth: -1, cents: 0, count: 0, perMonth: 0, children: [], transactions: [] };
  const byPath = new Map<string, StatRow>();
  let income = 0;
  let expense = 0;
  for (const t of inside) {
    if (t.amountCents >= 0) income += t.amountCents;
    else expense += t.amountCents;
    const cat = effective.get(t.id)?.category ?? `${UNCATEGORIZED}${CATEGORY_SEP}${t.amountCents >= 0 ? 'Einnahmen' : 'Ausgaben'}`;
    const parts = cat.split(CATEGORY_SEP);
    let parent = root;
    parts.forEach((name, i) => {
      const path = parts.slice(0, i + 1).join(CATEGORY_SEP);
      let row = byPath.get(path);
      if (!row) {
        row = { path, name, depth: i, cents: 0, count: 0, perMonth: 0, children: [], transactions: [] };
        byPath.set(path, row);
        parent.children.push(row);
      }
      row.cents += t.amountCents;
      row.count += 1;
      if (i === parts.length - 1) row.transactions.push(t);
      parent = row;
    });
  }
  // Months the averages divide by: a month or year counts whole, the running one up to today;
  // "Alles" runs from the first to the last booking.
  const dates = inside.map((t) => t.date).sort();
  let start: string | null = p.from;
  let end: string | null = p.to && p.to > today ? today : p.to;
  if (p.kind === 'all') {
    start = dates[0] ?? null;
    end = dates.at(-1) ?? null;
  }
  const months = start && end && end >= start ? Math.max(1, monthsBetween(start, end)) : 1;
  const finish = (rows: StatRow[]) => {
    rows.sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents) || a.name.localeCompare(b.name, 'de'));
    for (const r of rows) {
      r.perMonth = Math.round(r.cents / months);
      r.transactions.sort((a, b) => (a.date === b.date ? a.amountCents - b.amountCents : a.date < b.date ? 1 : -1));
      finish(r.children);
    }
  };
  finish(root.children);
  return { period: p, income, expense, count: inside.length, months, rows: root.children };
}
