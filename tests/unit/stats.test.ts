import { describe, expect, it } from 'vitest';
import { LAST_ENDS, choicePeriod, computeStats, dataStart, endHelp, endLabel, fitEnd, lastFullDay, lastPeriod, measureValue, normalizeChoice, period, periodDates, periodName, rangePeriod, shares, type LastSpec } from '../../src/lib/stats';
import type { Effective } from '../../src/lib/rules/apply';
import type { Transaction } from '../../src/lib/transactions';

const tx = (id: string, date: string, cents: number): Transaction =>
  ({ id, date, amountCents: cents, keys: [], payer: '', payee: id, purpose: '', pending: false, row: {}, uids: [], files: [] }) as unknown as Transaction;
const T = [tx('a', '2026-01-01', -200000), tx('b', '2026-02-01', -200000), tx('c', '2026-02-10', -2829), tx('d', '2026-02-15', 350000), tx('e', '2025-12-24', -5000)];
const eff = new Map<string, Effective>([
  ['a', { category: 'Ausgaben › Wohnen', rule: 'r1' }],
  ['b', { category: 'Ausgaben › Wohnen', rule: 'r1' }],
  ['c', { category: 'Ausgaben › Karte' }],
]);

describe('periods', () => {
  it('steps weeks, months, quarters and years across the year end', () => {
    expect(period('month', '2026-01-15', -1)).toMatchObject({ from: '2025-12-01', to: '2025-12-31', label: 'Dez 2025' });
    expect(period('month', '2024-02-03')).toMatchObject({ to: '2024-02-29', label: 'Feb 2024' });
    expect(period('year', '2026-05-01', 1)).toMatchObject({ from: '2027-01-01', to: '2027-12-31' });
    // Weeks run Monday to Sunday, numbered like the calendar (ISO): 29.12.2025 is in week 1 of 2026.
    expect(period('week', '2026-11-29')).toMatchObject({ from: '2026-11-23', to: '2026-11-29', label: 'KW 48 2026' });
    expect(period('week', '2026-01-02')).toMatchObject({ from: '2025-12-29', to: '2026-01-04', label: 'KW 1 2026' });
    expect(period('week', '2026-01-02', -1)).toMatchObject({ from: '2025-12-22', label: 'KW 52 2025' });
    expect(period('quarter', '2026-11-30')).toMatchObject({ from: '2026-10-01', to: '2026-12-31', label: 'Q4 2026' });
    expect(period('quarter', '2026-02-10', -1)).toMatchObject({ from: '2025-10-01', to: '2025-12-31', label: 'Q4 2025' });
  });
});

describe('order', () => {
  it('sorts siblings by their numbers, part by part, and puts rows without one last (Vincent, 2026-12-08)', () => {
    const e = new Map<string, Effective>([
      ['a', { category: 'Ausgaben › Wohnen' }],
      ['b', { category: 'Ausgaben › Bank' }],
      ['c', { category: 'Ausgaben' }],
      ['d', { category: 'Einnahmen' }],
    ]);
    const numbers = new Map([
      ['Ausgaben', '1'],
      ['Ausgaben › Wohnen', '1.9'],
      ['Ausgaben › Bank', '1.10'],
      ['Einnahmen', '2'],
    ]);
    const s = computeStats(T, e, period('all', '2026-01-01'), '2026-12-31', undefined, numbers);
    expect(s.rows.map((r) => r.name)).toEqual(['Ausgaben', 'Einnahmen', 'Ohne Kategorie']);
    expect(s.rows[0]!.children.map((r) => r.name)).toEqual(['Wohnen', 'Bank', 'Ohne Unterkategorie']);
    // Without numbers: by Name.
    expect(computeStats(T, e, period('all', '2026-01-01'), '2026-12-31').rows[0]!.name).toBe('Ausgaben');
  });

  it('shows only categories with bookings in the period, also when they have a number (Vincent, 2026-12-11)', () => {
    const e = new Map<string, Effective>([['a', { category: 'Ausgaben › Wohnen' }]]);
    const numbers = new Map([
      ['Ausgaben', '1'],
      ['Ausgaben › Bank', '1.1'],
      ['Ausgaben › Wohnen', '1.2'],
      ['Freizeit', '2'],
    ]);
    const s = computeStats(T, e, period('all', '2026-01-01'), '2026-12-31', undefined, numbers);
    expect(s.rows.map((r) => r.name)).not.toContain('Freizeit');
    expect(s.rows[0]!.children.map((r) => r.name)).toEqual(['Wohnen']);
  });
});

describe('Letzte x', () => {
  // Vincent's case (2026-12-08): bookings up to Monday 30.11.2026, downloaded and imported on 08.12.2026.
  const b = { first: '2016-01-15', start: '2016-01-09', newest: '2026-11-30', full: lastFullDay('2026-11-30', [{ day: '2026-12-08', to: '2026-12-08' }], '2026-12-08') };
  // Downloaded during the day of the newest booking: that day may be half.
  const half = { ...b, newest: '2026-12-08', full: lastFullDay('2026-12-08', [{ day: '2026-12-08', to: '2026-12-08' }], '2026-12-08') };
  const from = (at: typeof b, first: string) => ({ ...at, first, start: dataStart(first, []) });
  const last = (n: number, unit: LastSpec['unit'], end: LastSpec['end'], step = 0, at = b) => lastPeriod({ n, unit, end }, at, step);
  it('knows the last complete day: before the import\'s day, or its Zeitraum\'s end', () => {
    expect(b.full).toBe('2026-11-30');
    expect(half.full).toBe('2026-12-07');
    expect(lastFullDay('2026-11-20', [{ day: '2026-12-08', to: '2026-11-15' }, { day: '2026-11-10', to: null }], '2026-12-08')).toBe('2026-11-15');
    expect(lastFullDay('2026-11-20', [], '2026-12-08')).toBe('2026-11-20'); // only bookings entered by hand
  });
  it('ends with the data, never at today\'s date (Vincent, 2026-12-08: no data in December)', () => {
    expect(last(2, 'year', 'latest')).toMatchObject({ from: '2024-12-01', to: '2026-11-30' });
    expect(last(2, 'year', 'day')).toMatchObject({ to: '2026-11-30' });
    // 30.11. is a Monday: its week is not complete, the one before ends on Sunday 29.11.
    expect(last(2, 'year', 'week')).toMatchObject({ from: '2024-11-30', to: '2026-11-29' });
    expect(last(5, 'year', 'month')).toMatchObject({ from: '2021-12-01', to: '2026-11-30', label: '01.12.2021–30.11.2026' });
    expect(last(5, 'year', 'year')).toMatchObject({ from: '2021-01-01', to: '2025-12-31' });
    expect(last(2, 'week', 'week')).toMatchObject({ from: '2026-11-16', to: '2026-11-29' });
    // A half day: "letzte Daten" takes it, the complete ends stop before it.
    expect(last(5, 'day', 'latest', 0, half)).toMatchObject({ from: '2026-12-04', to: '2026-12-08' });
    expect(last(5, 'day', 'day', 0, half)).toMatchObject({ from: '2026-12-03', to: '2026-12-07' });
    expect(last(1, 'week', 'week', 0, half)).toMatchObject({ from: '2026-11-30', to: '2026-12-06' });
    expect(last(1, 'month', 'month', 0, half)).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    // Never an end coarser than the unit: it becomes the unit's own.
    expect(last(5, 'day', 'week', 0, half)).toMatchObject({ to: '2026-12-07' });
    expect(last(3, 'month', 'year')).toMatchObject({ from: '2026-09-01', to: '2026-11-30' });
  });
  it('offers the ends from fine to coarse, each unit one more (Vincent, 2026-12-08)', () => {
    expect(LAST_ENDS.day.map((e) => endLabel(e, b))).toEqual(['letzte Daten (30.11.)', 'letzter vollständiger Tag']);
    expect(LAST_ENDS.week).toEqual(['latest', 'day', 'week']);
    expect(LAST_ENDS.month).toEqual(['latest', 'day', 'week', 'month']);
    expect(LAST_ENDS.year).toEqual(['latest', 'day', 'week', 'month', 'year']);
    expect(fitEnd('week', 'year')).toBe('week');
    expect(fitEnd('year', 'nope')).toBe('latest');
    expect(fitEnd('month', 'today')).toBe('latest'); // the former "jetzt"
  });
  it('explains each end on the data (ⓘ)', () => {
    const help = endHelp(half);
    expect(help.map((h) => h.term)).toEqual(['letzte Daten', 'letzter vollständiger Tag', 'letzte vollständige Woche', 'letzter vollständiger Monat', 'letztes vollständiges Jahr']);
    expect(help[0]!.text).toContain('08.12.2026');
    expect(help[1]!.text).toContain('07.12.2026');
    expect(help[2]!.text).toContain('30.11.2026 – 06.12.2026');
    expect(help[3]!.text).toContain('30.11.2026');
    expect(help[4]!.text).toContain('2025');
  });
  it('steps by its own length', () => {
    expect(last(3, 'month', 'month', -1)).toMatchObject({ from: '2026-06-01', to: '2026-08-31' });
    expect(last(3, 'month', 'latest', -1, half)).toMatchObject({ from: '2026-06-09', to: '2026-09-08' });
    expect(last(2, 'week', 'week', -1)).toMatchObject({ from: '2026-11-02', to: '2026-11-15' });
  });
  it('in years takes only whole years of bookings (Vincent, 2026-12-08: "Ganze Jahre an Daten")', () => {
    // Almost 3 years of bookings: "5 Jahre" takes the 2 whole years there are.
    expect(last(5, 'year', 'month', 0, from(b, '2024-01-15'))).toMatchObject({ from: '2024-12-01', used: 2 });
    expect(last(5, 'year', 'month', 0, from(b, '2023-12-01'))).toMatchObject({ from: '2023-12-01', used: 3 });
    expect(last(5, 'year', 'month', 0, from(b, '2026-06-01'))).toMatchObject({ from: '2025-12-01', used: 1 });
    expect(last(5, 'year', 'year', 0, from(b, '2023-01-08'))).toMatchObject({ from: '2024-01-01', to: '2025-12-31', used: 2 });
    expect(last(5, 'year', 'month', -1, from(b, '2023-12-01'))).toMatchObject({ from: '2020-12-01', to: '2023-11-30' });
    expect(computeStats(T, eff, last(1, 'year', 'month'), '2026-12-08').months).toBe(12);
  });
  it('counts a year whose first booking comes days after 01.01. (Vincent, 2026-12-22: 2024 was complete, yet "1 Jahr")', () => {
    const c = { ...normalizeChoice({ kind: 'last' }), last: { n: 5, unit: 'year' as const, end: 'year' as const } };
    const shown = (at: typeof b) => periodDates(c, choicePeriod(c, at), at);
    expect(shown(from(b, '2024-01-02'))).toEqual({ range: '01.01.2024 – 31.12.2025', note: '2 Jahre, weniger Daten vorhanden' });
    expect(shown(from(b, '2024-01-08'))).toEqual({ range: '01.01.2025 – 31.12.2025', note: '1 Jahr, weniger Daten vorhanden' });
    // All five there, none missing: no hint.
    expect(shown(from(b, '2021-01-04'))).toEqual({ range: '01.01.2021 – 31.12.2025', note: '' });
  });
  it('knows from which day the data are complete: a week, or the Zeitraum of the statement up to a month', () => {
    const z = (f: string | null, to: string | null = '2026-12-08') => [{ from: f, to }];
    expect(dataStart('2024-01-20', [])).toBe('2024-01-14');
    expect(dataStart('2024-01-20', z(null))).toBe('2024-01-14');
    expect(dataStart('2024-01-20', z('2024-01-01'))).toBe('2024-01-01');
    expect(dataStart('2024-01-20', z('2016-01-01'))).toBe('2023-12-20'); // asked for from before the account
    expect(dataStart('2024-01-20', z('2023-01-01', '2023-12-31'))).toBe('2024-01-14'); // not the first booking's statement
  });
  it('names the field and its dates', () => {
    const c = normalizeChoice({ kind: 'last' });
    const few = from(b, '2023-12-01');
    const p = choicePeriod(c, few);
    expect(periodName(c, p, 0)).toBe('Letzte 5 Jahre');
    expect(periodName(c, choicePeriod(c, few, -1), -1)).toBe('3 Jahre');
    expect(periodDates(c, p, few)).toEqual({ range: '01.12.2023 – 30.11.2026', note: '3 Jahre, weniger Daten vorhanden' });
    const days = { ...c, last: { n: 30, unit: 'day' as const, end: 'latest' as const } };
    expect(periodDates(days, choicePeriod(days, from(half, '2026-12-01')), from(half, '2026-12-01'))).toEqual({ range: '09.11.2026 – 08.12.2026', note: 'weniger Daten vorhanden' });
    expect(periodName({ ...c, last: { n: 1, unit: 'month', end: 'month' } }, p, 0)).toBe('Letzter Monat');
    // The running month and its siblings went out (Vincent, 2026-12-08); a stored one becomes "Letzte".
    const m = normalizeChoice({ kind: 'month' });
    expect(periodName(m, choicePeriod(m, b), 0)).toBe('Letzte 5 Jahre');
    const all = normalizeChoice({ kind: 'all' });
    expect(periodDates(all, choicePeriod(all, b), b)).toEqual({ range: '15.01.2016 – 30.11.2026', note: '' });
  });
  it('reads a stored choice safely; the former "Letzte x Jahre" keeps its number', () => {
    expect(normalizeChoice({})).toEqual({ kind: 'last', last: { n: 5, unit: 'year', end: 'month' }, from: '', to: '' });
    expect(normalizeChoice({ kind: 'last', years: 3 }).last).toEqual({ n: 3, unit: 'year', end: 'month' });
    expect(normalizeChoice({ kind: 'last', last: { n: 2, unit: 'week', end: 'today' } }).last.end).toBe('latest'); // the former "jetzt"
    expect(normalizeChoice({ kind: 'nope', last: { n: 0, unit: 'day', end: 'year' }, from: '1.2.26' })).toEqual({ kind: 'last', last: { n: 5, unit: 'day', end: 'day' }, from: '', to: '' });
  });
});

describe('exact dates', () => {
  it('takes from–to and steps by its own length', () => {
    expect(rangePeriod('2026-03-01', '2026-03-10')).toMatchObject({ kind: 'range', from: '2026-03-01', to: '2026-03-10', label: '01.03.2026–10.03.2026' });
    expect(rangePeriod('2026-03-01', '2026-03-10', -1)).toMatchObject({ from: '2026-02-19', to: '2026-02-28' });
    expect(rangePeriod('2026-03-10', '2026-03-01')).toMatchObject({ from: '2026-03-01', to: '2026-03-10' });
  });

  it('counts the bookings in the range and averages over its months', () => {
    const s = computeStats(T, eff, rangePeriod('2026-02-01', '2026-02-14'), '2026-12-31');
    expect(s).toMatchObject({ count: 2, expense: -202829, months: 1 });
  });
});

describe('real values', () => {
  it('converts every booking by its month and marks months without an index', () => {
    const deflate = (date: string) => (date.startsWith('2026-02') ? { factor: 1, estimated: true } : { factor: 2, estimated: false });
    const s = computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31', deflate);
    expect(s).toMatchObject({ income: 350000, expense: -602829, estimated: true });
    const wohnen = s.rows[0]!.children.find((r) => r.name === 'Wohnen')!;
    expect(wohnen).toMatchObject({ cents: -600000, estimated: true });
    expect(computeStats(T, eff, period('month', '2026-01-01'), '2026-12-31', deflate)).toMatchObject({ expense: -400000, estimated: false });
  });
});

describe('statistics', () => {
  it('adds children into parents and splits the uncategorized', () => {
    const s = computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31');
    expect(s).toMatchObject({ income: 350000, expense: -402829, count: 4, months: 12 });
    expect(s.rows.map((r) => [r.path, r.cents, r.count])).toEqual([
      ['Ausgaben', -402829, 3],
      ['Ohne Kategorie', 350000, 1],
    ]);
    expect(s.rows[0]!.children.map((r) => [r.name, r.cents, r.perMonth])).toEqual([
      ['Karte', -2829, -236],
      ['Wohnen', -400000, -33333],
    ]);
    expect(s.rows[1]!.children[0]).toMatchObject({ path: 'Ohne Kategorie › Einnahmen', depth: 1 });
    expect(s.rows[0]!.children[1]!.transactions.map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('bookings on a category with sub-categories go to its own "Ohne Unterkategorie", so the children add up', () => {
    // Vincent, 2026-12-08: a booking put on a node ("soll nicht, aber passiert").
    const onNode = new Map<string, Effective>([...eff, ['e', { category: 'Ausgaben' }]]);
    const s = computeStats(T, onNode, period('all', '2026-01-01'), '2026-12-31');
    const ausgaben = s.rows.find((r) => r.path === 'Ausgaben')!;
    expect(ausgaben).toMatchObject({ cents: -407829, count: 4, transactions: [] });
    expect(ausgaben.children.map((r) => [r.path, r.cents, r.count, !!r.rest])).toEqual([
      ['Ausgaben › Karte', -2829, 1, false],
      ['Ausgaben › Wohnen', -400000, 2, false],
      ['Ausgaben › Ohne Unterkategorie', -5000, 1, true],
    ]);
    expect(ausgaben.children.reduce((sum, r) => sum + r.cents, 0)).toBe(ausgaben.cents);
    expect(ausgaben.children[2]!.transactions.map((t) => t.id)).toEqual(['e']);
    // A leaf keeps its bookings; no "Ohne Unterkategorie" without sub-categories.
    expect(ausgaben.children[1]!.children).toEqual([]);
    expect(ausgaben.children[1]!.transactions.map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('a running period counts up to today; "Alles" from first to last booking', () => {
    expect(computeStats(T, eff, period('month', '2026-02-01'), '2026-02-14').months).toBe(1);
    expect(computeStats(T, eff, period('year', '2026-01-01'), '2026-03-31').months).toBe(3);
    const all = computeStats(T, eff, period('all', '2026-01-01'), '2026-12-31');
    expect(all.count).toBe(5);
    expect(all.months).toBe(1 + 20 / 28);
  });

  it('shows each category as the total, per year, month, week or day (Vincent, 2026-12-08)', () => {
    // February 2026: 28 days, one month. Wohnen −2000, Karte −28.29, income +3500.
    const s = computeStats(T, eff, period('month', '2026-02-01'), '2026-12-31');
    expect([s.months, s.days]).toEqual([1, 28]);
    const ausgaben = s.rows.find((r) => r.path === 'Ausgaben')!;
    const wohnen = ausgaben.children.find((r) => r.name === 'Wohnen')!;
    const v = (m: Parameters<typeof measureValue>[2]) => measureValue(wohnen, s, m);
    expect([v('total'), v('year'), v('month'), v('week'), v('day')]).toEqual([-200000, -2400000, -200000, -50000, -7143]);
  });

  it('gives each category its share of the one above, netted, and of all income, with the sign of its amount (Vincent, 2027-01-02)', () => {
    const list: [string, number, string][] = [
      ['g', 260000, 'Gehalt'],
      ['m', -100000, 'Wohnen › Miete'],
      ['h', -30000, 'Urlaub › Hotel'],
      ['f', -20000, 'Urlaub › Flug'],
      ['e', 10000, 'Urlaub › Erstattung'],
      ['k', -50000, 'Auslagen › Kauf'],
      ['r', 50000, 'Auslagen › Rückzahlung'],
    ];
    const s = computeStats(
      list.map(([id, cents]) => tx(id, '2026-02-03', cents)),
      new Map(list.map(([id, , category]) => [id, { category }])),
      period('month', '2026-02-01'),
      '2026-12-31',
    );
    const row = (path: string) => s.rows.flatMap((r) => [r, ...r.children]).find((r) => r.path === path)!;
    const parent = (path: string) => shares(row(path), s).parent;
    // Urlaub −400: minus is minus, plus is plus, together −100 %.
    expect([parent('Urlaub › Hotel'), parent('Urlaub › Flug'), parent('Urlaub › Erstattung')]).toEqual([-75, -50, 25]);
    // A top category has none above it; a sum of 0 can't be divided by.
    expect([parent('Urlaub'), parent('Auslagen › Kauf')]).toEqual([null, null]);
    // Income 3.200: 2.600 + 100 + 500. Without any, nothing to divide by.
    expect([shares(row('Urlaub'), s).income, shares(row('Urlaub › Hotel'), s).income, shares(row('Gehalt'), s).income]).toEqual([-12.5, -9.375, 81.25]);
    expect(shares(row('Urlaub'), { ...s, income: 0 }).income).toBeNull();
  });
});
