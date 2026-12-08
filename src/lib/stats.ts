/**
 * Statistics: totals per category and period. Derived from the transactions
 * and their effective categories every time; nothing here is stored.
 */
import { CATEGORY_SEP } from './names';
import type { Effective } from './rules/apply';
import type { Transaction } from './transactions';

/**
 * What Auswertung shows (Vincent, 2026-12-08): a calendar week, month, quarter or year (from the newest booking, moved
 * with ‹ ›), "Letzte x" units, exact dates Von–Bis, or everything.
 */
export type PeriodKind = 'week' | 'month' | 'quarter' | 'year' | 'last' | 'range' | 'all';
export type CalendarKind = 'week' | 'month' | 'quarter' | 'year';

export interface Period {
  kind: PeriodKind;
  /** Inclusive ISO dates; null = open. */
  from: string | null;
  to: string | null;
  label: string;
  /** "Letzte x Jahre": the years it really takes (fewer whole years of bookings). */
  used?: number;
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const DAY = 86_400_000;
const toDay = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const fromDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => fromDay(toDay(iso) + n * DAY);
/** n months later (earlier when negative); a day the month lacks becomes its last day. */
function addMonths(iso: string, n: number): string {
  const m0 = Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1 + n;
  const y = Math.floor(m0 / 12);
  const m = m0 - y * 12;
  const d = Math.min(Number(iso.slice(8, 10)), new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export const dmy = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** ISO week (Monday to Sunday) and the year it belongs to. */
function isoWeek(iso: string): { week: number; year: number } {
  const d = new Date(toDay(iso));
  const thursday = toDay(iso) + (3 - ((d.getUTCDay() + 6) % 7)) * DAY;
  const year = new Date(thursday).getUTCFullYear();
  return { week: Math.floor((thursday - Date.UTC(year, 0, 1)) / DAY / 7) + 1, year };
}

/** The calendar period of this kind that contains the anchor date (ISO), moved by step periods. */
export function period(kind: CalendarKind | 'all', anchor: string, step = 0): Period {
  if (kind === 'all') return { kind, from: null, to: null, label: 'Alles' };
  let y = Number(anchor.slice(0, 4));
  if (kind === 'year') {
    y += step;
    return { kind, from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) };
  }
  if (kind === 'week') {
    const monday = addDays(anchor, -((new Date(toDay(anchor)).getUTCDay() + 6) % 7) + 7 * step);
    const w = isoWeek(monday);
    return { kind, from: monday, to: addDays(monday, 6), label: `KW ${w.week} ${w.year}` };
  }
  const size = kind === 'quarter' ? 3 : 1;
  let m = Math.floor((Number(anchor.slice(5, 7)) - 1) / size) * size + step * size;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  const from = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const to = addDays(addMonths(from, size), -1);
  return { kind, from, to, label: kind === 'quarter' ? `Q${m / 3 + 1} ${y}` : `${MONTHS[m]} ${y}` };
}

/** "Letzte x <Einheit>" (Vincent, 2026-12-08): no quarters. */
export type LastUnit = 'year' | 'month' | 'week' | 'day';
/**
 * Where "Letzte x" ends (Vincent, 2026-12-08, his wording): now, or with the last full day, week, month or year
 * before today's. Every unit takes now and the last full day (a download made during the day holds only half of
 * today), and each larger unit adds its own end: weeks the week, months the month, years the year. Never an end
 * coarser than the unit.
 */
export type LastEnd = 'today' | 'day' | 'week' | 'month' | 'year';
export interface LastSpec {
  n: number;
  unit: LastUnit;
  end: LastEnd;
}
/** Unit, its name for one, for several, and "Letzte …" for one. */
export const LAST_UNITS: [LastUnit, string, string, string][] = [
  ['year', 'Jahr', 'Jahre', 'Letztes Jahr'],
  ['month', 'Monat', 'Monate', 'Letzter Monat'],
  ['week', 'Woche', 'Wochen', 'Letzte Woche'],
  ['day', 'Tag', 'Tage', 'Letzter Tag'],
];
/** The ends from fine to coarse. */
const ENDS: LastEnd[] = ['today', 'day', 'week', 'month', 'year'];
export const LAST_ENDS: Record<LastUnit, LastEnd[]> = {
  day: ENDS.slice(0, 2),
  week: ENDS.slice(0, 3),
  month: ENDS.slice(0, 4),
  year: ENDS.slice(0, 5),
};
export const END_LABELS: Record<LastEnd, string> = {
  today: 'jetzt',
  day: 'am Ende des letzten vollen Tages',
  week: 'am Ende der letzten vollen Woche',
  month: 'am Ende des letzten vollen Monats',
  year: 'am Ende des letzten vollen Jahres',
};
/** An end the unit takes: a coarser one becomes the unit's coarsest (months "am Ende des letzten vollen Jahres" → Monats). */
export function fitEnd(unit: LastUnit, end: unknown): LastEnd {
  const i = ENDS.indexOf(end as LastEnd);
  if (i < 0) return 'today';
  const ok = LAST_ENDS[unit];
  return ok[Math.min(i, ok.length - 1)]!;
}
export const DEFAULT_LAST: LastSpec = { n: 5, unit: 'year', end: 'month' };

/** The dates a period is computed from: the first and the newest booking, and today. */
export interface Bookings {
  first: string;
  newest: string;
  today: string;
}

function addUnits(iso: string, n: number, unit: LastUnit): string {
  if (unit === 'day') return addDays(iso, n);
  if (unit === 'week') return addDays(iso, 7 * n);
  return addMonths(iso, unit === 'year' ? 12 * n : n);
}

/**
 * The last n units, moved by step times their length. A full day, week, month or year ends before today's, or with
 * the newest booking's when that is earlier (so the first view is never empty). In years it takes only whole years of
 * bookings (Vincent, 2026-12-08: every season counts equally often): with fewer, the whole years there are (at least
 * one), in "used".
 */
export function lastPeriod(spec: LastSpec, b: Bookings, step = 0): Period {
  const end = fitEnd(spec.unit, spec.end);
  const fullBefore = (k: CalendarKind | 'day') => {
    const before = k === 'day' ? addDays(b.today, -1) : period(k, b.today, -1).to!;
    const own = k === 'day' ? b.newest : period(k, b.newest).to!;
    return own < before ? own : before;
  };
  const to = end === 'today' ? b.today : fullBefore(end);
  const after = addDays(to, 1); // the day after the period, exclusive
  let n = Math.max(1, Math.floor(spec.n) || 1);
  let used: number | undefined;
  if (spec.unit === 'year') {
    while (n > 1 && addUnits(after, -n, 'year') < b.first) n--;
    used = n;
  }
  const stop = addUnits(after, step * n, spec.unit);
  const from = addUnits(stop, -n, spec.unit);
  const last = addDays(stop, -1);
  return { kind: 'last', from, to: last, label: `${dmy(from)}–${dmy(last)}`, ...(used !== undefined ? { used } : {}) };
}

/** Exact dates from–to (both inclusive), moved by step times its own length. */
export function rangePeriod(from: string, to: string, step = 0): Period {
  if (to < from) [from, to] = [to, from];
  const len = (toDay(to) - toDay(from)) / DAY + 1;
  const f = fromDay(toDay(from) + step * len * DAY);
  const t = fromDay(toDay(to) + step * len * DAY);
  return { kind: 'range', from: f, to: t, label: `${dmy(f)}–${dmy(t)}` };
}

/** The chosen kind of period with the settings of "Letzte" and "Von–Bis"; remembered per device. */
export interface PeriodChoice {
  kind: PeriodKind;
  last: LastSpec;
  /** Von–Bis, ISO; "" not set. */
  from: string;
  to: string;
}
const KINDS: PeriodKind[] = ['week', 'month', 'quarter', 'year', 'last', 'range', 'all'];
const isIso = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** A stored choice made safe; "years" is the former "Letzte x Jahre" (full months, whole years). */
export function normalizeChoice(v: { kind?: unknown; last?: unknown; from?: unknown; to?: unknown; years?: unknown }): PeriodChoice {
  const l = (v.last && typeof v.last === 'object' ? v.last : {}) as Partial<Record<keyof LastSpec, unknown>>;
  const unit = LAST_UNITS.some(([u]) => u === l.unit) ? (l.unit as LastUnit) : DEFAULT_LAST.unit;
  const n = Number.isInteger(l.n) && (l.n as number) >= 1 ? (l.n as number) : Number.isInteger(v.years) && (v.years as number) >= 1 ? (v.years as number) : DEFAULT_LAST.n;
  const end = fitEnd(unit, ENDS.includes(l.end as LastEnd) ? l.end : DEFAULT_LAST.end);
  return {
    kind: KINDS.includes(v.kind as PeriodKind) ? (v.kind as PeriodKind) : 'month',
    last: { n, unit, end },
    from: isIso(v.from) ? v.from : '',
    to: isIso(v.to) ? v.to : '',
  };
}

/** The period a choice gives; calendar periods start from the newest booking, Von–Bis from its dates. */
export function choicePeriod(c: PeriodChoice, b: Bookings, step = 0): Period {
  switch (c.kind) {
    case 'last':
      return lastPeriod(c.last, b, step);
    case 'range':
      return rangePeriod(c.from || b.first, c.to || b.newest, step);
    case 'all':
      return period('all', b.newest);
    default:
      return period(c.kind, b.newest, step);
  }
}

export const KIND_NAMES: Record<CalendarKind, string> = { week: 'Woche', month: 'Monat', quarter: 'Quartal', year: 'Jahr' };

/** "Letzte 5 Jahre", "Letzter Monat". */
export function lastName(spec: LastSpec): string {
  const u = LAST_UNITS.find(([x]) => x === spec.unit)!;
  return spec.n === 1 ? u[3] : `Letzte ${spec.n} ${u[2]}`;
}

/**
 * What the Zeitraum field shows: the kind and, for a calendar period, which one ("Monat · Nov 2026"). Moved away from
 * the newest, "Letzte 5 Jahre" becomes "5 Jahre", since they are no longer the last ones.
 */
export function periodName(c: PeriodChoice, p: Period, step: number): string {
  switch (c.kind) {
    case 'last': {
      if (!step) return lastName(c.last);
      const n = p.used ?? c.last.n;
      const u = LAST_UNITS.find(([x]) => x === c.last.unit)!;
      return `${n} ${n === 1 ? u[1] : u[2]}`;
    }
    case 'range':
      return 'Von–Bis';
    case 'all':
      return 'Alles';
    default:
      return `${KIND_NAMES[c.kind]} · ${p.label}`;
  }
}

/**
 * The exact dates under the field, always shown; "Letzte" says when there are fewer bookings than asked for
 * (Vincent asked for "(2 Jahre, weniger Daten vorhanden)", 2026-12-08). "Alles" runs from the first to the newest booking.
 */
export function periodDates(c: PeriodChoice, p: Period, b: Bookings): string {
  const from = p.from ?? b.first;
  const to = p.to ?? b.newest;
  let text = `${dmy(from)} – ${dmy(to)}`;
  if (c.kind === 'last') {
    if (p.used !== undefined && p.used < c.last.n) text += ` (${p.used} ${p.used === 1 ? 'Jahr' : 'Jahre'}, weniger Daten vorhanden)`;
    else if (from < b.first) text += ' (weniger Daten vorhanden)';
  }
  return text;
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
  /** Category numbers ("1.2"): siblings are sorted by them (Vincent, 2026-12-08), else by the size of their total. */
  numbers?: ReadonlyMap<string, string>,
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
    rows.sort((a, b) => byNumber(a, b, numbers) || Math.abs(b.cents) - Math.abs(a.cents) || a.name.localeCompare(b.name, 'de'));
    for (const r of rows) {
      r.perMonth = Math.round(r.cents / months);
      r.transactions.sort((a, b) => (a.date === b.date ? a.amountCents - b.amountCents : a.date < b.date ? 1 : -1));
      finish(r.children);
    }
  };
  finish(root.children);
  return { period: p, income, expense, count: inside.length, months, days, rows: root.children, estimated };
}

/**
 * Siblings in the order of their numbers, compared part by part as numbers ("1.9" before "1.10"; Vincent, 2026-12-08:
 * "nach Nummer sortiert"). Rows without a number ("Ohne Kategorie", "Ohne Unterkategorie") come after them.
 */
function byNumber(a: StatRow, b: StatRow, numbers?: ReadonlyMap<string, string>): number {
  if (!numbers) return 0;
  const x = a.rest ? undefined : numbers.get(a.path);
  const y = b.rest ? undefined : numbers.get(b.path);
  if (x === undefined || y === undefined) return (x === undefined ? 1 : 0) - (y === undefined ? 1 : 0);
  const xs = x.split('.').map(Number);
  const ys = y.split('.').map(Number);
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) if (xs[i] !== ys[i]) return xs[i]! - ys[i]!;
  return xs.length - ys.length;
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
