import { describe, expect, it } from 'vitest';
import { computeStats, lastMonthsPeriod, measureValue, period, wholeYears, rangePeriod } from '../../src/lib/stats';
import type { Effective } from '../../src/lib/rules/apply';
import type { Transaction } from '../../src/lib/transactions';

const tx = (id: string, date: string, cents: number): Transaction =>
  ({ id, date, amountCents: cents, keys: [], payer: '', payee: id, purpose: '', pending: false, row: {}, uids: [], files: [] }) as unknown as Transaction;
const T = [tx('a', '2026-01-01', -200000), tx('b', '2026-02-01', -200000), tx('c', '2026-02-10', -2829), tx('d', '2026-02-15', 350000), tx('e', '2025-12-24', -5000)];
const eff = new Map<string, Effective>([
  ['a', { category: 'Ausgaben · Wohnen', rule: 'r1' }],
  ['b', { category: 'Ausgaben · Wohnen', rule: 'r1' }],
  ['c', { category: 'Ausgaben · Karte' }],
]);

describe('periods', () => {
  it('steps months and years across the year end', () => {
    expect(period('month', '2026-01-15', -1)).toMatchObject({ from: '2025-12-01', to: '2025-12-31', label: 'Dez 2025' });
    expect(period('month', '2024-02-03')).toMatchObject({ to: '2024-02-29', label: 'Feb 2024' });
    expect(period('year', '2026-05-01', 1)).toMatchObject({ from: '2027-01-01', to: '2027-12-31' });
  });
});

describe('last full months', () => {
  it('ends before the running month, or with the newest booking when that is earlier, and steps by its length', () => {
    // Vincent, 2026-12-08: "die letzten x vollen Monate", 60 by default.
    expect(lastMonthsPeriod(60, '2026-12-05', '2026-12-08')).toMatchObject({ kind: 'last', from: '2021-12-01', to: '2026-11-30', label: 'Dez 2021–Nov 2026' });
    expect(lastMonthsPeriod(3, '2026-05-29', '2026-12-08')).toMatchObject({ from: '2026-03-01', to: '2026-05-31' });
    expect(lastMonthsPeriod(3, '2026-12-05', '2026-12-08', -1)).toMatchObject({ from: '2026-06-01', to: '2026-08-31' });
    expect(lastMonthsPeriod(1, '2026-03-10', '2026-03-10')).toMatchObject({ from: '2026-02-01', to: '2026-02-28', label: 'Feb 2026' });
    expect(computeStats(T, eff, lastMonthsPeriod(12, '2026-12-05', '2026-12-08'), '2026-12-08').months).toBe(12);
    // Almost 3 years of bookings (Vincent's case): "5 Jahre" takes the 2 whole years there are.
    expect(wholeYears('2024-01-15', '2026-12-05', '2026-12-08')).toBe(2);
    expect(wholeYears('2023-12-01', '2026-12-05', '2026-12-08')).toBe(3);
    expect(wholeYears('2026-06-01', '2026-12-05', '2026-12-08')).toBe(1);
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
      ['Wohnen', -400000, -33333],
      ['Karte', -2829, -236],
    ]);
    expect(s.rows[1]!.children[0]).toMatchObject({ path: 'Ohne Kategorie · Einnahmen', depth: 1 });
    expect(s.rows[0]!.children[0]!.transactions.map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('bookings on a category with sub-categories go to its own "Ohne Unterkategorie", so the children add up', () => {
    // Vincent, 2026-12-08: a booking put on a node ("soll nicht, aber passiert").
    const onNode = new Map<string, Effective>([...eff, ['e', { category: 'Ausgaben' }]]);
    const s = computeStats(T, onNode, period('all', '2026-01-01'), '2026-12-31');
    const ausgaben = s.rows.find((r) => r.path === 'Ausgaben')!;
    expect(ausgaben).toMatchObject({ cents: -407829, count: 4, transactions: [] });
    expect(ausgaben.children.map((r) => [r.path, r.cents, r.count, !!r.rest])).toEqual([
      ['Ausgaben · Wohnen', -400000, 2, false],
      ['Ausgaben · Ohne Unterkategorie', -5000, 1, true],
      ['Ausgaben · Karte', -2829, 1, false],
    ]);
    expect(ausgaben.children.reduce((sum, r) => sum + r.cents, 0)).toBe(ausgaben.cents);
    expect(ausgaben.children[1]!.transactions.map((t) => t.id)).toEqual(['e']);
    // A leaf keeps its bookings; no "Ohne Unterkategorie" without sub-categories.
    expect(ausgaben.children[0]!.children).toEqual([]);
    expect(ausgaben.children[0]!.transactions.map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('a running period counts up to today; "Alles" from first to last booking', () => {
    expect(computeStats(T, eff, period('month', '2026-02-01'), '2026-02-14').months).toBe(1);
    expect(computeStats(T, eff, period('year', '2026-01-01'), '2026-03-31').months).toBe(3);
    const all = computeStats(T, eff, period('all', '2026-01-01'), '2026-12-31');
    expect(all.count).toBe(5);
    expect(all.months).toBe(1 + 20 / 28);
  });

  it('shows each category as the total, per year, month, week or day, or as a share (Vincent, 2026-12-08)', () => {
    // February 2026: 28 days, one month. Wohnen −2000, Karte −28.29, income +3500.
    const s = computeStats(T, eff, period('month', '2026-02-01'), '2026-12-31');
    expect([s.months, s.days]).toEqual([1, 28]);
    const ausgaben = s.rows.find((r) => r.path === 'Ausgaben')!;
    const wohnen = ausgaben.children.find((r) => r.name === 'Wohnen')!;
    const v = (m: Parameters<typeof measureValue>[3]) => measureValue(wohnen, ausgaben, s, m);
    expect([v('total'), v('year'), v('month'), v('week'), v('day')]).toEqual([-200000, -2400000, -200000, -50000, -7143]);
    // Shares are netted and per side (Vincent chose it): of the category above, or of all expenses / all income.
    expect(v('parent')).toBeCloseTo((200000 / 202829) * 100);
    expect(v('share')).toBeCloseTo((200000 / 202829) * 100);
    expect(measureValue(ausgaben, null, s, 'parent')).toBe(100); // a top category: of its side
    const income = s.rows.find((r) => r.cents > 0)!;
    expect(measureValue(income, null, s, 'share')).toBe(100);
  });
});
