import { describe, expect, it } from 'vitest';
import { computeStats, period } from '../../src/lib/stats';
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
