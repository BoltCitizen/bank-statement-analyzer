/**
 * Statistics: totals per category and period. Derived from the transactions
 * and their effective categories every time; nothing here is stored.
 */
import { CATEGORY_SEP } from './names';
import type { Effective } from './rules/apply';
import type { Transaction } from './transactions';

export type PeriodKind = 'month' | 'year' | 'last' | 'all' | 'range';

export interface Period {
  kind: PeriodKind;
  /** Inclusive ISO dates; null = open. */
  from: string | null;
  to: string | null;
  label: string;
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** The period of this kind that contains the anchor date (ISO), moved by step periods. */
export function period(kind: Exclude<PeriodKind, 'range' | 'last'>, anchor: string, step = 0): Period {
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

const DAY = 86_400_000;
const toDay = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const fromDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dmy = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/**
 * The last n full months (Vincent, 2026-12-08: whole years keep seasonal effects; "die letzten x vollen Monate"):
 * they end with the month before today's, or with the month of the newest booking when that is earlier, and move by
 * step times n months.
 */
export function lastMonthsPeriod(n: number, newest: string, today: string, step = 0): Period {
  const before = period('month', today, -1);
  const end = period('month', newest < before.from! ? newest : before.from!, step * n);
  const start = period('month', end.from!, 1 - n);
  return { kind: 'last', from: start.from, to: end.to, label: n === 1 ? end.label : `${start.label}–${end.label}` };
}

/**
 * "Letzte x Jahre" asks for whole years (Vincent, 2026-12-08: "die Eingabe soll in Jahren sein"); with fewer years of
 * bookings it takes the whole years there are (at least 1). A first month that starts after its 1st is not full.
 */
export function wholeYears(first: string, newest: string, today: string): number {
  const end = lastMonthsPeriod(1, newest, today);
  const start = first.slice(8, 10) === '01' ? first : period('month', first, 1).from!;
  const months = (Number(end.to!.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(end.to!.slice(5, 7)) - Number(start.slice(5, 7)) + 1;
  return Math.max(1, Math.floor(months / 12));
}

/** Exact dates from–to (both inclusive), moved by step times its own length. */
export function rangePeriod(from: string, to: string, step = 0): Period {
  if (to < from) [from, to] = [to, from];
  const len = (toDay(to) - toDay(from)) / DAY + 1;
  const f = fromDay(toDay(from) + step * len * DAY);
  const t = fromDay(toDay(to) + step * len * DAY);
  return { kind: 'range', from: f, to: t, label: `${dmy(f)}–${dmy(t)}` };
}

export const UNCATEGORIZED = 'Ohne Kategorie';
/** The row for bookings put on a category that has sub-categories (Vincent, 2026-12-08: "soll nicht, aber passiert"). */
export const NO_SUBCATEGORY = 'Ohne Unterkategorie';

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
  /** Real values: some month had no index value, so its nearest one was used. */
  estimated: boolean;
  /** "Ohne Unterkategorie": the bookings put on its parent itself; its path is the parent's plus that name. */
  rest?: boolean;
}

/** Converts a booking into prices of a reference month (see cpi.ts deflator). */
export type Deflate = (date: string) => { factor: number; estimated: boolean };

export interface Stats {
  period: Period;
  income: number;
  expense: number;
  count: number;
  /** Months the data in the period covers (at least 1). */
  months: number;
  /** Days the data in the period covers (at least 1), for the values per week and per day. */
  days: number;
  /** Real values: some month had no index value. */
  estimated: boolean;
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
 * "· Ausgaben". Bookings on a category that has sub-categories go to its own
 * child "Ohne Unterkategorie", so the children always add up to the parent.
 * Rows are sorted by the size of their total.
 */
export function computeStats(
  transactions: Iterable<Transaction>,
  effective: Map<string, Effective>,
  p: Period,
  today: string = new Date().toISOString().slice(0, 10),
  /** Given: all amounts in prices of its reference month ("Real"). */
  deflate?: Deflate,
): Stats {
  const inside = [...transactions].filter((t) => (!p.from || t.date >= p.from) && (!p.to || t.date <= p.to));
  const root: StatRow = { path: '', name: '', depth: -1, cents: 0, count: 0, perMonth: 0, children: [], transactions: [], estimated: false };
  const byPath = new Map<string, StatRow>();
  // The bookings put on each category itself: their sum and whether a value was estimated.
  const own = new Map<StatRow, { cents: number; estimated: boolean }>();
  let income = 0;
  let expense = 0;
  let estimated = false;
  for (const t of inside) {
    const d = deflate?.(t.date);
    const cents = d ? Math.round(t.amountCents * d.factor) : t.amountCents;
    const est = !!d?.estimated;
    estimated ||= est;
    if (t.amountCents >= 0) income += cents;
    else expense += cents;
    const cat = effective.get(t.id)?.category ?? `${UNCATEGORIZED}${CATEGORY_SEP}${t.amountCents >= 0 ? 'Einnahmen' : 'Ausgaben'}`;
    const parts = cat.split(CATEGORY_SEP);
    let parent = root;
    parts.forEach((name, i) => {
      const path = parts.slice(0, i + 1).join(CATEGORY_SEP);
      let row = byPath.get(path);
      if (!row) {
        row = { path, name, depth: i, cents: 0, count: 0, perMonth: 0, children: [], transactions: [], estimated: false };
        byPath.set(path, row);
        parent.children.push(row);
      }
      row.cents += cents;
      row.count += 1;
      row.estimated ||= est;
      if (i === parts.length - 1) {
        row.transactions.push(t);
        const o = own.get(row) ?? { cents: 0, estimated: false };
        o.cents += cents;
        o.estimated ||= est;
        own.set(row, o);
      }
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
  const covered = !!(start && end && end >= start);
  const months = covered ? Math.max(1, monthsBetween(start!, end!)) : 1;
  const days = covered ? Math.max(1, (Date.parse(end!) - Date.parse(start!)) / 86_400_000 + 1) : 1;
  const finish = (rows: StatRow[]) => {
    for (const r of rows) {
      if (!r.children.length || !r.transactions.length) continue;
      const o = own.get(r)!;
      r.children.push({ path: `${r.path}${CATEGORY_SEP}${NO_SUBCATEGORY}`, name: NO_SUBCATEGORY, depth: r.depth + 1, cents: o.cents, count: r.transactions.length, perMonth: 0, children: [], transactions: r.transactions, estimated: o.estimated, rest: true });
      r.transactions = [];
    }
    rows.sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents) || a.name.localeCompare(b.name, 'de'));
    for (const r of rows) {
      r.perMonth = Math.round(r.cents / months);
      r.transactions.sort((a, b) => (a.date === b.date ? a.amountCents - b.amountCents : a.date < b.date ? 1 : -1));
      finish(r.children);
    }
  };
  finish(root.children);
  return { period: p, income, expense, count: inside.length, months, days, rows: root.children, estimated };
}

/** What the list shows per category (Vincent, 2026-12-08): the total, an average per time unit, or a share. */
export type Measure = 'total' | 'year' | 'month' | 'week' | 'day' | 'parent' | 'share';
export const MEASURES: [Measure, string][] = [
  ['total', 'Gesamt'],
  ['year', 'pro Jahr'],
  ['month', 'pro Monat'],
  ['week', 'pro Woche'],
  ['day', 'pro Tag'],
  ['parent', '% der Oberkategorie'],
  ['share', '% an Gesamt'],
];

/**
 * A row's value: cents for the total and the averages (a year is 12 of the period's months, a week 7 of its days),
 * a percentage for the shares. "% der Oberkategorie" divides by the category above (a top category by the total of its
 * side); "% an Gesamt" by all income or all expenses, as the row is one or the other. null: nothing to divide by.
 */
export function measureValue(r: StatRow, parent: StatRow | null, s: Stats, m: Measure): number | null {
  const side = r.cents >= 0 ? s.income : s.expense;
  switch (m) {
    case 'total':
      return r.cents;
    case 'year':
      return Math.round((r.cents * 12) / s.months);
    case 'month':
      return r.perMonth;
    case 'week':
      return Math.round((r.cents * 7) / s.days);
    case 'day':
      return Math.round(r.cents / s.days);
    case 'parent':
    case 'share': {
      const whole = m === 'parent' && parent ? parent.cents : side;
      return whole ? (r.cents / whole) * 100 : null;
    }
  }
}
