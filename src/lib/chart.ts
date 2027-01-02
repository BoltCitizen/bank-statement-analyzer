/**
 * Diagramme (Vincent, 2027-01-02): what a category's line is made of. Derived from the transactions every time; nothing
 * here is stored.
 */
import { showDate } from './format';
import { CATEGORY_SEP } from './names';
import { period, type Deflate, type StatRow } from './stats';
import type { Transaction } from './transactions';

/** "Einteilung": what one point of a line stands for. */
export type Step = 'day' | 'week' | 'month' | 'quarter' | 'year';
export const STEPS: [Step, string][] = [
  ['day', 'Tage'],
  ['week', 'Wochen'],
  ['month', 'Monate'],
  ['quarter', 'Quartale'],
  ['year', 'Jahre'],
];

/** "Form" (Vincent, 2027-01-02: "noch andere Diagrammformen, die Sinn ergeben, ohne zu verkomplizieren"). */
export type Form = 'lines' | 'bars' | 'totals';
export const FORMS: [Form, string][] = [
  ['lines', 'Linien'],
  ['bars', 'Balken'],
  ['totals', 'Summen'],
];

/** The column head for a mean per unit: "Ø Monat". */
export const STEP_MEAN: Record<Step, string> = { day: 'Ø Tag', week: 'Ø Woche', month: 'Ø Monat', quarter: 'Ø Quartal', year: 'Ø Jahr' };

/** One point of the time axis: a whole day, week, month, quarter or year, and the days of it that count. */
export interface Bucket {
  /** The calendar unit, ISO, inclusive. */
  from: string;
  to: string;
  label: string;
  /** The days inside the Zeitraum and the bookings; null when that is all of it. */
  part: { from: string; to: string } | null;
}

const nextDay = (iso: string) => new Date(Date.parse(iso) + 86_400_000).toISOString().slice(0, 10);

/**
 * The units from one day to another (both inclusive), in order, without gaps. complete: the days of the
 * Zeitraum the bookings are complete for (they may start before the first one); a unit beyond them is only partly there.
 */
export function buckets(step: Step, from: string, to: string, complete: { from: string; to: string }): Bucket[] {
  const hi = to < complete.to ? to : complete.to;
  const out: Bucket[] = [];
  for (let at = from; at <= to; ) {
    const u = step === 'day' ? { from: at, to: at, label: showDate(at) } : period(step, at);
    const b = { from: u.from!, to: u.to!, label: u.label };
    const whole = b.from >= complete.from && b.to <= hi;
    out.push({ ...b, part: whole ? null : { from: b.from > from ? b.from : from, to: b.to < to ? b.to : to } });
    at = nextDay(b.to);
  }
  return out;
}

/** The bucket a day lies in, or -1. */
export function bucketAt(list: readonly Bucket[], day: string): number {
  let a = 0;
  let b = list.length - 1;
  while (a <= b) {
    const m = (a + b) >> 1;
    if (day < list[m]!.from) b = m - 1;
    else if (day > list[m]!.to) a = m + 1;
    else return m;
  }
  return -1;
}

/** Every booking of a category: its own and those of everything below it, its Vorgänge included. */
export function bookingsOf(r: StatRow): Transaction[] {
  return [...r.transactions, ...r.children.flatMap(bookingsOf)];
}

/** Cents per bucket, of the bookings from–to; in real values with deflate. */
export function sums(transactions: readonly Transaction[], list: readonly Bucket[], from: string, to: string, deflate?: Deflate): number[] {
  const out = list.map(() => 0);
  for (const t of transactions) {
    if (t.date < from || t.date > to) continue;
    const i = bucketAt(list, t.date);
    if (i >= 0) out[i]! += deflate ? Math.round(t.amountCents * deflate(t.date).factor) : t.amountCents;
  }
  return out;
}

/**
 * For stacked bars, where nothing may count twice: a category without what a chosen one below it shows itself.
 * rest: something was taken out.
 */
export function ownParts(lines: readonly { path: string; values: readonly number[] }[]): { values: number[]; rest: boolean }[] {
  const out = lines.map((l) => ({ values: [...l.values], rest: false }));
  for (const l of lines) {
    let up = -1; // the nearest chosen one above
    lines.forEach((a, i) => {
      if (l.path.startsWith(a.path + CATEGORY_SEP) && (up < 0 || a.path.length > lines[up]!.path.length)) up = i;
    });
    if (up < 0) continue;
    out[up]!.rest = true;
    l.values.forEach((v, i) => (out[up]!.values[i]! -= v));
  }
  return out;
}

/** Where each category's piece of a bar starts and ends (cents): above 0 and below 0 each pile up on their own. */
export function stack(values: readonly (readonly number[])[]): [number, number][][] {
  const up: number[] = [];
  const down: number[] = [];
  return values.map((row) =>
    row.map((v, i) => {
      const side = v < 0 ? down : up;
      const at = side[i] ?? 0;
      side[i] = at + v;
      return [at, at + v];
    }),
  );
}

/**
 * The mean per unit, in cents. Only whole units count, as a month that has just begun would pull it down; units without
 * bookings count as 0. All of them when none is whole. null: no units.
 */
export function mean(values: readonly number[], list: readonly Bucket[]): number | null {
  const whole = values.filter((_, i) => !list[i]?.part);
  const use = whole.length ? whole : values;
  return use.length ? Math.round(use.reduce((a, v) => a + v, 0) / use.length) : null;
}

/** Round values for the amount axis in euros, always with 0, covering min to max (cents). */
export function amountTicks(min: number, max: number, count = 5): number[] {
  const lo = Math.min(0, min) / 100;
  const hi = Math.max(0, max) / 100;
  if (lo === hi) return [0, 1];
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const size = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw * 0.999)!;
  const out: number[] = [];
  for (let i = Math.floor(lo / size + 1e-9); i <= Math.ceil(hi / size - 1e-9); i++) out.push(Number((i * size).toFixed(2)));
  return out;
}

/** Which buckets get their name on the time axis when only so many fit: whole years and quarters first. */
export function timeTicks(step: Step, list: readonly Bucket[], fit: number): number[] {
  const sizes = step === 'month' ? [1, 3, 6, 12, 24, 60, 120] : step === 'quarter' ? [1, 2, 4, 8, 20, 40] : [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  const size = sizes.find((s) => Math.ceil(list.length / s) <= Math.max(1, fit)) ?? sizes.at(-1)!;
  const place = (b: Bucket, i: number) => {
    const months = Number(b.from.slice(0, 4)) * 12 + Number(b.from.slice(5, 7)) - 1;
    return step === 'month' ? months : step === 'quarter' ? months / 3 : i;
  };
  const out = list.flatMap((b, i) => (place(b, i) % size === 0 ? [i] : []));
  return out.length ? out : [0];
}
