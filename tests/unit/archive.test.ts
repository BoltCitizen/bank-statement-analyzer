import { describe, expect, it } from 'vitest';
import { archivedLevel, archivedSplit } from '../../src/lib/archive';
import { mergeLogs } from '../../src/lib/log/merge';
import type { LogEntry } from '../../src/lib/log/types';
import { ARCHIVED_ROW, NO_SUBCATEGORY, computeStats, period } from '../../src/lib/stats';
import type { Effective } from '../../src/lib/rules/apply';
import type { Transaction } from '../../src/lib/transactions';

// Vincent's case (2026-12-08): "Ausgaben · Urlaub · Teneriffa 2026" is finished and archived.
const archived = new Map([['ausgaben · urlaub · teneriffa 2026', 'Ausgaben · Urlaub · Teneriffa 2026']]);

describe('archived categories', () => {
  it('finds the archived level of a category and of what is below it', () => {
    expect(archivedLevel('Ausgaben · Urlaub · Teneriffa 2026', archived)).toBe('Ausgaben · Urlaub · Teneriffa 2026');
    expect(archivedLevel('Ausgaben · Urlaub · Teneriffa 2026 · Flug', archived)).toBe('Ausgaben · Urlaub · Teneriffa 2026');
    // Compared like every category name: case and spaces.
    expect(archivedLevel('ausgaben · urlaub · teneriffa  2026', archived)).toBe('ausgaben · urlaub · teneriffa  2026');
    expect(archivedLevel('Ausgaben · Urlaub', archived)).toBeNull();
    expect(archivedLevel('Ausgaben · Urlaub · Teneriffa 2027', archived)).toBeNull();
    expect(archivedSplit('Ausgaben · Urlaub · Teneriffa 2026 · Flug', archived)).toEqual(['Ausgaben · Urlaub · ', 'Teneriffa 2026 · Flug']);
  });

  it('never counts a top-level category as archived: it has nothing to count into', () => {
    expect(archivedLevel('Urlaub · Flug', new Map([['urlaub', 'Urlaub']]))).toBeNull();
  });

  it('keeps the newest line per category; archived false takes it back, undo too', () => {
    let seq = 0;
    const line = (e: Record<string, unknown>) => {
      seq++;
      return { device: 'pc', ts: `2026-12-08T10:00:0${seq}.000Z`, id: `pc:${seq}`, seq, action: `pc:${seq}`, v: 3, ...e } as unknown as LogEntry;
    };
    const log = [
      line({ type: 'device', name: 'PC' }),
      line({ type: 'categoryArchive', category: 'Ausgaben · Urlaub · Teneriffa 2026', archived: true }),
      line({ type: 'categoryArchive', category: 'Ausgaben · Urlaub · Mallorca 2025', archived: true }),
      line({ type: 'categoryArchive', category: 'ausgaben · urlaub · mallorca 2025', archived: false }),
      line({ type: 'categoryArchive', category: 'Ausgaben · Arzt · Brille', archived: true }),
      line({ type: 'undo', undoes: 'pc:5' }),
    ];
    expect([...mergeLogs([log]).archived.values()]).toEqual(['Ausgaben · Urlaub · Teneriffa 2026']);
  });
});

describe('Auswertung with archived categories hidden (Vincent, 2026-12-08: they count into the Oberkategorie)', () => {
  const tx = (id: string, cents: number): Transaction =>
    ({ id, date: '2026-03-01', amountCents: cents, keys: [], payer: '', payee: id, purpose: '', pending: false, row: {}, uids: [], files: [] }) as unknown as Transaction;
  const T = [tx('flug', -40000), tx('hotel', -60000), tx('erstattung', 10000), tx('mallorca', -30000), tx('direkt', -5000)];
  const eff = new Map<string, Effective>([
    ['flug', { category: 'Ausgaben · Urlaub · Teneriffa 2026 · Flug' }],
    ['hotel', { category: 'Ausgaben · Urlaub · Teneriffa 2026' }],
    ['erstattung', { category: 'Ausgaben · Urlaub · Teneriffa 2026' }],
    ['mallorca', { category: 'Ausgaben · Urlaub · Mallorca 2027' }],
  ]);
  const hide = (c: string) => archivedLevel(c, archived);
  const all = period('all', '2026-01-01');

  it('a category whose sub-categories are all archived shows their bookings as its own', () => {
    const s = computeStats(T.slice(0, 3), eff, all, '2026-12-31', undefined, undefined, hide);
    const urlaub = s.rows[0]!.children[0]!;
    // Netted: the refund counts against the trip.
    expect(urlaub).toMatchObject({ path: 'Ausgaben · Urlaub', cents: -90000, count: 3, children: [] });
    expect(urlaub.transactions.map((t) => t.id).sort()).toEqual(['erstattung', 'flug', 'hotel']);
  });

  it('beside other sub-categories they stand together in one row "Archiviert", so the children add up', () => {
    const withDirect = new Map([...eff, ['direkt', { category: 'Ausgaben · Urlaub' }]]);
    const s = computeStats(T, withDirect, all, '2026-12-31', undefined, undefined, hide);
    const urlaub = s.rows[0]!.children[0]!;
    expect(urlaub.cents).toBe(-125000);
    expect(urlaub.children.map((r) => [r.name, r.cents, r.count, !!r.rest, !!r.archived])).toEqual([
      ['Archiviert', -90000, 3, true, true],
      ['Mallorca 2027', -30000, 1, false, false],
      [NO_SUBCATEGORY, -5000, 1, true, false],
    ]);
    expect(urlaub.children[0]!.path).toBe(`Ausgaben · Urlaub · ${ARCHIVED_ROW}`);
    expect(urlaub.children.reduce((sum, r) => sum + r.cents, 0)).toBe(urlaub.cents);
  });

  it('with "Archivierte" on they stand in the tree as before', () => {
    const s = computeStats(T, eff, all, '2026-12-31');
    expect(s.rows[0]!.children[0]!.children.map((r) => r.name)).toEqual(['Teneriffa 2026', 'Mallorca 2027']);
  });
});
