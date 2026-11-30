import { describe, expect, it } from 'vitest';
import { computeStats, period, rangePeriod } from '../../src/lib/stats';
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

  it('a running period counts up to today; "Alles" from first to last booking', () => {
    expect(computeStats(T, eff, period('month', '2026-02-01'), '2026-02-14').months).toBe(1);
    expect(computeStats(T, eff, period('year', '2026-01-01'), '2026-03-31').months).toBe(3);
    const all = computeStats(T, eff, period('all', '2026-01-01'), '2026-12-31');
    expect(all.count).toBe(5);
    expect(all.months).toBe(1 + 20 / 28);
  });
});
