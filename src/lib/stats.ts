/**
 * Statistics: totals per category and period. Derived from the transactions
 * and their effective categories every time; nothing here is stored.
 */
import { CATEGORY_SEP, categoryKey, parentOf } from './names';
import type { Effective } from './rules/apply';
import type { Transaction } from './transactions';
import { vorgangLevel, type VorgangMap } from './vorgang';

/**
 * What Auswertung shows (Vincent, 2026-12-08): "Letzte x" units, exact dates Von–Bis, or everything. The running
 * week, month, quarter and year were taken out the same day (Vincent: "Das würde man dann mit von bis machen");
 * calendar periods remain inside, for "Letzte x" and the averages.
 */
export type ChoiceKind = 'last' | 'range' | 'all';
export type CalendarKind = 'week' | 'month' | 'quarter' | 'year';
export type PeriodKind = ChoiceKind | CalendarKind;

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
 * Where "Letzte x" ends (Vincent, 2026-12-08), always at the data, never at today's date: with the newest booking
 * ("mit den letzten Daten", may hold half a day), or at the end of the last complete day, week, month or year. Complete
 * means: the data reach up to and including its last day. Every unit takes the newest data and the last complete day,
 * and each larger unit adds its own end: weeks the week, months the month, years the year. Never an end coarser than
 * the unit. Fine to coarse.
 */
export type LastEnd = 'latest' | 'day' | 'week' | 'month' | 'year';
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
const ENDS: LastEnd[] = ['latest', 'day', 'week', 'month', 'year'];
export const LAST_ENDS: Record<LastUnit, LastEnd[]> = {
  day: ENDS.slice(0, 2),
  week: ENDS.slice(0, 3),
  month: ENDS.slice(0, 4),
  year: ENDS.slice(0, 5),
};
/**
 * "Endet: …", short enough for the phone and the same words as its ⓘ (endHelp); the newest data name their day.
 * "voll" became "vollständig" (Vincent, 2026-12-08: what "voll" meant was unclear).
 */
export function endLabel(end: LastEnd, b: Bookings): string {
  return end === 'latest' ? `letzte Daten (${dmy(b.newest).slice(0, 6)})` : END_TERMS[end];
}
const END_TERMS: Record<Exclude<LastEnd, 'latest'>, string> = {
  day: 'letzter vollständiger Tag',
  week: 'letzte vollständige Woche',
  month: 'letzter vollständiger Monat',
  year: 'letztes vollständiges Jahr',
};
/** An end the unit takes: a coarser one becomes the unit's coarsest (months "… Jahres" → "… Monats"). */
export function fitEnd(unit: LastUnit, end: unknown): LastEnd {
  // "today" (until 2026-12-08: "jetzt", the calendar date) is now the newest data.
  const i = ENDS.indexOf((end === 'today' ? 'latest' : end) as LastEnd);
  if (i < 0) return 'latest';
  const ok = LAST_ENDS[unit];
  return ok[Math.min(i, ok.length - 1)]!;
}
export const DEFAULT_LAST: LastSpec = { n: 5, unit: 'year', end: 'month' };

/** The dates a period is computed from: the first and the newest booking, and the last complete day (lastFullDay). */
export interface Bookings {
  first: string;
  newest: string;
  full: string;
}

/**
 * The last day whose bookings are complete (Vincent, 2026-12-08: a download during the day holds only half of it).
 * A statement is complete up to the day before it was imported, or to the end of its "Zeitraum" when that is earlier;
 * the newest booking's day counts when some statement is complete up to it. The import's day stands for the download's,
 * which the file does not say. Without statements (only bookings entered by hand): the day before today.
 */
export function lastFullDay(newest: string, imported: readonly { day: string; to: string | null }[], today: string): string {
  let through: string | null = null;
  for (const i of imported) {
    const before = addDays(i.day, -1);
    const end = i.to && i.to < before ? i.to : before;
    if (!through || end > through) through = end;
  }
  through ??= addDays(today, -1);
  return through < newest ? through : newest;
}

/** The end of the last calendar period of this kind that the data cover up to its last day. */
function completeEnd(k: CalendarKind | 'day', b: Bookings): string {
  if (k === 'day') return b.full;
  const own = period(k, b.full).to!;
  return own === b.full ? own : period(k, b.full, -1).to!;
}

function addUnits(iso: string, n: number, unit: LastUnit): string {
  if (unit === 'day') return addDays(iso, n);
  if (unit === 'week') return addDays(iso, 7 * n);
  return addMonths(iso, unit === 'year' ? 12 * n : n);
}

/** The day "Letzte x" ends with. */
export function lastEndDay(end: LastEnd, b: Bookings): string {
  return end === 'latest' ? b.newest : completeEnd(end, b);
}

/**
 * The last n units, moved by step times their length, ending as lastEndDay says. In years it takes only whole years of
 * bookings (Vincent, 2026-12-08: every season counts equally often): with fewer, the whole years there are (at least
 * one), in "used".
 */
export function lastPeriod(spec: LastSpec, b: Bookings, step = 0): Period {
  const to = lastEndDay(fitEnd(spec.unit, spec.end), b);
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

/**
 * The ⓘ of "Endet" (Vincent, 2026-12-08: "Mach ein gutes Erklärfenster rein"): one line per end, with the day it gives
 * on these data.
 */
export function endHelp(b: Bookings): { term: string; text: string }[] {
  const week = period('week', completeEnd('week', b));
  const month = completeEnd('month', b);
  const year = completeEnd('year', b);
  return [
    {
      term: 'letzte Daten',
      text: `Bis einschließlich zum Tag der neuesten Buchung, hier ${dmy(b.newest)}. Wurde an diesem Tag importiert, kann er unvollständig sein.`,
    },
    {
      term: END_TERMS.day,
      text: `Der Tag der neuesten Buchung, außer an ihm wurde importiert: dann lief der Tag beim Herunterladen noch, und es zählt der Tag davor. Hier ${dmy(b.full)}.`,
    },
    { term: END_TERMS.week, text: `Die letzte Woche (Montag bis Sonntag), für die deine Daten bis einschließlich Sonntag reichen. Hier ${dmy(week.from!)} – ${dmy(week.to!)}.` },
    { term: END_TERMS.month, text: `Der letzte Monat, für den deine Daten bis einschließlich Monatsende reichen. Hier bis ${dmy(month)}.` },
    { term: END_TERMS.year, text: `Das letzte Kalenderjahr, für das deine Daten bis einschließlich 31.12. reichen. Hier ${year.slice(0, 4)}.` },
  ];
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
  kind: ChoiceKind;
  last: LastSpec;
  /** Von–Bis, ISO; "" not set. */
  from: string;
  to: string;
}
const KINDS: ChoiceKind[] = ['last', 'range', 'all'];
const isIso = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * A stored choice made safe; "years" is the former "Letzte x Jahre" (full months, whole years). A former running
 * week, month, quarter or year becomes "Letzte".
 */
export function normalizeChoice(v: { kind?: unknown; last?: unknown; from?: unknown; to?: unknown; years?: unknown }): PeriodChoice {
  const l = (v.last && typeof v.last === 'object' ? v.last : {}) as Partial<Record<keyof LastSpec, unknown>>;
  const unit = LAST_UNITS.some(([u]) => u === l.unit) ? (l.unit as LastUnit) : DEFAULT_LAST.unit;
  const n = Number.isInteger(l.n) && (l.n as number) >= 1 ? (l.n as number) : Number.isInteger(v.years) && (v.years as number) >= 1 ? (v.years as number) : DEFAULT_LAST.n;
  const end = fitEnd(unit, ENDS.includes(l.end as LastEnd) || l.end === 'today' ? l.end : DEFAULT_LAST.end);
  return {
    kind: KINDS.includes(v.kind as ChoiceKind) ? (v.kind as ChoiceKind) : 'last',
    last: { n, unit, end },
    from: isIso(v.from) ? v.from : '',
    to: isIso(v.to) ? v.to : '',
  };
}

/** The period a choice gives; Von–Bis from its dates, else from the first to the newest booking. */
export function choicePeriod(c: PeriodChoice, b: Bookings, step = 0): Period {
  switch (c.kind) {
    case 'last':
      return lastPeriod(c.last, b, step);
    case 'range':
      return rangePeriod(c.from || b.first, c.to || b.newest, step);
    case 'all':
      return period('all', b.newest);
  }
}

/** "Letzte 5 Jahre", "Letzter Monat". */
export function lastName(spec: LastSpec): string {
  const u = LAST_UNITS.find(([x]) => x === spec.unit)!;
  return spec.n === 1 ? u[3] : `Letzte ${spec.n} ${u[2]}`;
}

/**
 * What the Zeitraum field shows: the kind. Moved away from the newest, "Letzte 5 Jahre" becomes "5 Jahre", since they
 * are no longer the last ones.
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
  }
}

/**
 * The exact dates under the field, always shown; "Letzte" says on the line below when there are fewer bookings than asked
 * for (Vincent asked for "2 Jahre, weniger Daten vorhanden", 2026-12-08, then for its own line without brackets).
 * "Alles" runs from the first to the newest booking.
 */
export function periodDates(c: PeriodChoice, p: Period, b: Bookings): { range: string; note: string } {
  return { range: periodRange(p, b), note: periodNote(c, p, b) };
}
/** From – to of a period; "Alles" from the first to the newest booking. */
export function periodRange(p: Period, b: Bookings): string {
  return `${dmy(p.from ?? b.first)} – ${dmy(p.to ?? b.newest)}`;
}
/** What "Letzte" says when there are fewer bookings than asked for, else "". */
export function periodNote(c: PeriodChoice, p: Period, b: Bookings): string {
  if (c.kind !== 'last') return '';
  if (p.used !== undefined && p.used < c.last.n) return `${p.used} ${p.used === 1 ? 'Jahr' : 'Jahre'}, weniger Daten vorhanden`;
  return (p.from ?? b.first) < b.first ? 'weniger Daten vorhanden' : '';
}

export const UNCATEGORIZED = 'Ohne Kategorie';
/** The row for bookings put on a category that has sub-categories (Vincent, 2026-12-08: "soll nicht, aber passiert"). */
export const NO_SUBCATEGORY = 'Ohne Unterkategorie';
/**
 * The row for the bookings of a category's Vorgänge that "Vorgänge" does not show (Vincent, 2026-12-08: they count into
 * their Oberkategorie but are not shown separately), named by what it holds. Only when the category has other
 * sub-categories shown; otherwise they are its own bookings.
 */
export const HIDDEN_ROW: Record<'open' | 'closed' | 'both', string> = { closed: 'Abgeschlossene Vorgänge', open: 'Offene Vorgänge', both: 'Vorgänge' };

/** Hides Vorgänge in Auswertung: the level a category counts into its Oberkategorie at (vorgang.ts hiddenLevel), and which kind that is. */
export interface HideVorgaenge {
  level: (category: string) => string | null;
  kind: 'open' | 'closed' | 'both';
}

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
  /** "Ohne Unterkategorie" or a HIDDEN_ROW: not a category of its own; its path is the parent's plus that name. */
  rest?: boolean;
  /** A HIDDEN_ROW: the bookings of the parent's Vorgänge that are not shown, of this kind. */
  hidden?: 'open' | 'closed' | 'both';
}

/** Converts a booking into prices of a reference month (see cpi.ts deflator and realDeflate). */
export type Deflate = (t: Transaction) => { factor: number; estimated: boolean };

/**
 * "Real" with Vorgänge (Vincent's report, 2026-12-11: a Vorgang whose bookings add up to 0 showed a negative sum). Each
 * booking converts with the index of its own month, so an expense and its refund months later no longer cancel out.
 * A Vorgang is one event: all its bookings take the month of its first one, whatever the Zeitraum, so what nets to 0
 * nominally stays 0. The highest Vorgang counts, so one inside another goes along with it. Open or closed alike.
 */
export function realDeflate(
  byMonth: (date: string) => { factor: number; estimated: boolean },
  transactions: Iterable<Transaction>,
  effective: ReadonlyMap<string, Effective>,
  vorgaenge: VorgangMap,
): Deflate {
  const first = new Map<string, string>(); // Vorgang (categoryKey) → its first booking's date
  const of = new Map<string, string>(); // transaction id → its Vorgang
  if (vorgaenge.size) {
    for (const t of transactions) {
      const category = effective.get(t.id)?.category;
      const level = category ? vorgangLevel(category, vorgaenge, () => true) : null;
      if (!level) continue;
      const key = categoryKey(level);
      of.set(t.id, key);
      const d = first.get(key);
      if (!d || t.date < d) first.set(key, t.date);
    }
  }
  return (t) => {
    const key = of.get(t.id);
    return byMonth(key ? first.get(key)! : t.date);
  };
}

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
 * With hide, those Vorgänge are not shown: their bookings count into the
 * Oberkategorie of the hidden level, in its child HIDDEN_ROW when it has
 * other sub-categories, else as its own.
 * With numbers, every numbered category has its row, with 0 when it has no bookings in the period.
 * Rows are sorted by their numbers, else by the size of their total.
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
  /** Hides Vorgänge ("Vorgänge" in Auswertung, Vincent 2026-12-08). */
  hide?: HideVorgaenge,
): Stats {
  const inside = [...transactions].filter((t) => (!p.from || t.date >= p.from) && (!p.to || t.date <= p.to));
  const root: StatRow = { path: '', name: '', depth: -1, cents: 0, count: 0, perMonth: 0, children: [], transactions: [], estimated: false };
  const byPath = new Map<string, StatRow>();
  // The bookings put on each category itself: their sum and whether a value was estimated.
  const own = new Map<StatRow, { cents: number; estimated: boolean }>();
  // The bookings of hidden Vorgänge, by the row they count into.
  const kept = new Map<StatRow, { cents: number; estimated: boolean; transactions: Transaction[] }>();
  let income = 0;
  let expense = 0;
  let estimated = false;
  for (const t of inside) {
    const d = deflate?.(t);
    const cents = d ? Math.round(t.amountCents * d.factor) : t.amountCents;
    const est = !!d?.estimated;
    estimated ||= est;
    if (t.amountCents >= 0) income += cents;
    else expense += cents;
    let cat = effective.get(t.id)?.category ?? `${UNCATEGORIZED}${CATEGORY_SEP}${t.amountCents >= 0 ? 'Einnahmen' : 'Ausgaben'}`;
    const level = hide?.level(cat);
    if (level) cat = level.slice(0, level.lastIndexOf(CATEGORY_SEP));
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
      if (i === parts.length - 1 && level) {
        const k = kept.get(row) ?? { cents: 0, estimated: false, transactions: [] };
        k.cents += cents;
        k.estimated ||= est;
        k.transactions.push(t);
        kept.set(row, k);
      } else if (i === parts.length - 1) {
        row.transactions.push(t);
        const o = own.get(row) ?? { cents: 0, estimated: false };
        o.cents += cents;
        o.estimated ||= est;
        own.set(row, o);
      }
      parent = row;
    });
  }
  // Every category there is shows, also without bookings in the period, with 0 (Vincent, 2026-12-08: "Oberkategorien
  // sind 1 bis 3 und dann kommt direkt die 6"): a category exists through its uses, a rule too, so the numbers never
  // seem to skip one, and its screen stays reachable. Not those a hidden Vorgang holds.
  if (numbers) {
    const byKey = new Map([...byPath].map(([path, row]) => [categoryKey(path), row]));
    const paths = [...numbers.keys()].sort((a, b) => a.split(CATEGORY_SEP).length - b.split(CATEGORY_SEP).length);
    for (const path of paths) {
      const key = categoryKey(path);
      if (byKey.has(key) || hide?.level(path)) continue;
      const up = parentOf(path);
      const parent = up ? byKey.get(categoryKey(up)) : root;
      if (!parent) continue;
      const row: StatRow = { path, name: path.split(CATEGORY_SEP).at(-1)!, depth: parent.depth + 1, cents: 0, count: 0, perMonth: 0, children: [], transactions: [], estimated: false };
      byKey.set(key, row);
      parent.children.push(row);
    }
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
      const kids = r.children.length > 0;
      const k = kept.get(r);
      if (kids && r.transactions.length) {
        const o = own.get(r)!;
        r.children.push({ path: `${r.path}${CATEGORY_SEP}${NO_SUBCATEGORY}`, name: NO_SUBCATEGORY, depth: r.depth + 1, cents: o.cents, count: r.transactions.length, perMonth: 0, children: [], transactions: r.transactions, estimated: o.estimated, rest: true });
        r.transactions = [];
      }
      if (k && kids) {
        const name = HIDDEN_ROW[hide!.kind];
        r.children.push({ path: `${r.path}${CATEGORY_SEP}${name}`, name, depth: r.depth + 1, cents: k.cents, count: k.transactions.length, perMonth: 0, children: [], transactions: k.transactions, estimated: k.estimated, rest: true, hidden: hide!.kind });
      }
      else if (k) r.transactions.push(...k.transactions);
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
