import { describe, expect, it } from 'vitest';
import { hiddenLevel, vorgangLevel, vorgangSplit, type Vorgang, type VorgangShow } from '../../src/lib/vorgang';
import { mergeLogs } from '../../src/lib/log/merge';
import type { LogEntry } from '../../src/lib/log/types';
import { HIDDEN_ROW, NO_SUBCATEGORY, computeStats, period, rangePeriod, realDeflate, type HideVorgaenge } from '../../src/lib/stats';
import type { Effective } from '../../src/lib/rules/apply';
import type { Transaction } from '../../src/lib/transactions';

// Vincent's case (2026-12-08): "Ausgaben · Urlaub · Teneriffa 2026" is a closed Vorgang, "Mallorca 2027" an open one.
const TRIP = 'Ausgaben · Urlaub · Teneriffa 2026';
const NEXT = 'Ausgaben · Urlaub · Mallorca 2027';
const vorgaenge = new Map<string, Vorgang>([
  ['ausgaben · urlaub · teneriffa 2026', { category: TRIP, closed: true }],
  ['ausgaben · urlaub · mallorca 2027', { category: NEXT, closed: false }],
]);

describe('Vorgänge', () => {
  it('finds the closed level of a category and of what is below it', () => {
    expect(vorgangLevel(TRIP, vorgaenge)).toBe(TRIP);
    expect(vorgangLevel(`${TRIP} · Flug`, vorgaenge)).toBe(TRIP);
    // Compared like every category name: case and spaces.
    expect(vorgangLevel('ausgaben · urlaub · teneriffa  2026', vorgaenge)).toBe('ausgaben · urlaub · teneriffa  2026');
    expect(vorgangLevel('Ausgaben · Urlaub', vorgaenge)).toBeNull();
    // An open one is no closed level, but a Vorgang.
    expect(vorgangLevel(NEXT, vorgaenge)).toBeNull();
    expect(vorgangLevel(NEXT, vorgaenge, () => true)).toBe(NEXT);
  });

  it('splits a category where its Vorgang starts, closed or open', () => {
    expect(vorgangSplit(`${TRIP} · Flug`, vorgaenge)).toEqual({ head: 'Ausgaben · Urlaub · ', tail: 'Teneriffa 2026 · Flug', closed: true });
    expect(vorgangSplit(NEXT, vorgaenge)).toEqual({ head: 'Ausgaben · Urlaub · ', tail: 'Mallorca 2027', closed: false });
    expect(vorgangSplit('Ausgaben · Urlaub', vorgaenge)).toBeNull();
  });

  it('never counts a top-level category as a Vorgang: it has nothing to count into', () => {
    expect(vorgangLevel('Urlaub · Flug', new Map([['urlaub', { category: 'Urlaub', closed: true }]]))).toBeNull();
  });

  it('hides by "Vorgänge": Nur offene hides the closed, Nur abgeschlossene the open, Keine both, Alle none', () => {
    const at = (show: VorgangShow) => [hiddenLevel(TRIP, vorgaenge, show), hiddenLevel(NEXT, vorgaenge, show)];
    expect(at('open')).toEqual([TRIP, null]);
    expect(at('closed')).toEqual([null, NEXT]);
    expect(at('none')).toEqual([TRIP, NEXT]);
    expect(at('all')).toEqual([null, null]);
  });

  it('keeps the newest line per category; state null takes the mark away, undo too', () => {
    let seq = 0;
    const line = (e: Record<string, unknown>) => {
      seq++;
      return { device: 'pc', ts: `2026-12-08T10:00:0${seq}.000Z`, id: `pc:${seq}`, seq, action: `pc:${seq}`, v: 3, ...e } as unknown as LogEntry;
    };
    const log = [
      line({ type: 'device', name: 'PC' }),
      line({ type: 'categoryVorgang', category: TRIP, state: 'open' }),
      line({ type: 'categoryVorgang', category: TRIP, state: 'closed' }),
      line({ type: 'categoryVorgang', category: 'Ausgaben · Urlaub · Mallorca 2025', state: 'open' }),
      line({ type: 'categoryVorgang', category: 'ausgaben · urlaub · mallorca 2025', state: null }),
      line({ type: 'categoryVorgang', category: 'Ausgaben · Arzt · Brille', state: 'open' }),
      line({ type: 'undo', undoes: 'pc:6' }),
    ];
    expect([...mergeLogs([log]).vorgaenge.values()]).toEqual([{ category: TRIP, closed: true }]);
  });
});

describe('Auswertung with Vorgänge hidden (Vincent, 2026-12-08: they count into the Oberkategorie)', () => {
  const tx = (id: string, cents: number): Transaction =>
    ({ id, date: '2026-03-01', amountCents: cents, keys: [], payer: '', payee: id, purpose: '', pending: false, row: {}, uids: [], files: [] }) as unknown as Transaction;
  const T = [tx('flug', -40000), tx('hotel', -60000), tx('erstattung', 10000), tx('mallorca', -30000), tx('direkt', -5000)];
  const eff = new Map<string, Effective>([
    ['flug', { category: `${TRIP} · Flug` }],
    ['hotel', { category: TRIP }],
    ['erstattung', { category: TRIP }],
    ['mallorca', { category: NEXT }],
  ]);
  const hide = (show: VorgangShow, kind: HideVorgaenge['kind']): HideVorgaenge => ({ level: (c) => hiddenLevel(c, vorgaenge, show), kind });
  const all = period('all', '2026-01-01');

  it('a category whose sub-categories are all hidden shows their bookings as its own', () => {
    const s = computeStats(T.slice(0, 3), eff, all, '2026-12-31', undefined, undefined, hide('open', 'closed'));
    const urlaub = s.rows[0]!.children[0]!;
    // Netted: the refund counts against the trip.
    expect(urlaub).toMatchObject({ path: 'Ausgaben · Urlaub', cents: -90000, count: 3, children: [] });
    expect(urlaub.transactions.map((t) => t.id).sort()).toEqual(['erstattung', 'flug', 'hotel']);
  });

  it('beside other sub-categories they stand together in one row named by their kind, so the children add up', () => {
    const withDirect = new Map([...eff, ['direkt', { category: 'Ausgaben · Urlaub' }]]);
    const s = computeStats(T, withDirect, all, '2026-12-31', undefined, undefined, hide('open', 'closed'));
    const urlaub = s.rows[0]!.children[0]!;
    expect(urlaub.cents).toBe(-125000);
    expect(urlaub.children.map((r) => [r.name, r.cents, r.count, !!r.rest, r.hidden ?? null])).toEqual([
      [HIDDEN_ROW.closed, -90000, 3, true, 'closed'],
      ['Mallorca 2027', -30000, 1, false, null],
      [NO_SUBCATEGORY, -5000, 1, true, null],
    ]);
    expect(urlaub.children[0]!.path).toBe(`Ausgaben · Urlaub · ${HIDDEN_ROW.closed}`);
    expect(urlaub.children.reduce((sum, r) => sum + r.cents, 0)).toBe(urlaub.cents);
  });

  it('"Keine" puts every Vorgang into its Oberkategorie, "Alle" shows them all', () => {
    const none = computeStats(T.slice(0, 4), eff, all, '2026-12-31', undefined, undefined, hide('none', 'both'));
    expect(none.rows[0]!.children[0]).toMatchObject({ path: 'Ausgaben · Urlaub', cents: -120000, children: [] });
    const both = computeStats(T, eff, all, '2026-12-31');
    expect(both.rows[0]!.children[0]!.children.map((r) => r.name)).toEqual(['Teneriffa 2026', 'Mallorca 2027']);
  });
});

describe('Real with Vorgänge (Vincent, 2026-12-11: a Vorgang that adds up to 0 showed a negative sum)', () => {
  const tx = (id: string, date: string, cents: number): Transaction =>
    ({ id, date, amountCents: cents, keys: [], payer: '', payee: id, purpose: '', pending: false, row: {}, uids: [], files: [] }) as unknown as Transaction;
  // A bill paid in March and refunded in October; prices rose, so March counts 2 % more in today's prices.
  const CASE = 'Ausgaben · Arzt · Fall A';
  const marks = new Map<string, Vorgang>([['ausgaben · arzt · fall a', { category: CASE, closed: false }]]);
  const T = [tx('rechnung', '2026-03-05', -48000), tx('erstattung', '2026-10-20', 48000), tx('brille', '2026-03-10', -10000)];
  const eff = new Map<string, Effective>([
    ['rechnung', { category: CASE }],
    ['erstattung', { category: `${CASE} · Erstattung` }],
    ['brille', { category: 'Ausgaben · Arzt · Brille' }],
  ]);
  const byMonth = (date: string) => ({ factor: date < '2026-07' ? 1.02 : 1, estimated: false });
  const arzt = (s: ReturnType<typeof computeStats>) => s.rows[0]!.children[0]!;

  it('converts every booking of a Vorgang with its first month, so expense and refund still cancel out', () => {
    const s = computeStats(T, eff, period('all', '2026-01-01'), '2026-12-31', realDeflate(byMonth, T, eff, marks));
    expect(arzt(s).children.map((r) => [r.name, r.cents])).toEqual([
      ['Brille', -10200],
      ['Fall A', 0],
    ]);
    expect(arzt(s).cents).toBe(-10200);
    // Converted by its own month, the refund would leave a loss nobody can see in the bookings.
    const own = computeStats(T, eff, period('all', '2026-01-01'), '2026-12-31', (t) => byMonth(t.date));
    expect(arzt(own).children.find((r) => r.name === 'Fall A')!.cents).toBe(-960);
  });

  it('takes the Vorgang\'s first booking even when the Zeitraum leaves it out', () => {
    const s = computeStats(T, eff, rangePeriod('2026-07-01', '2026-12-31'), '2026-12-31', realDeflate(byMonth, T, eff, marks));
    expect(arzt(s).children.find((r) => r.name === 'Fall A')!.cents).toBe(48960);
  });

  it('leaves bookings outside every Vorgang with their own month', () => {
    const none = realDeflate(byMonth, T, eff, new Map());
    expect(none(T[1]!).factor).toBe(1);
    expect(realDeflate(byMonth, T, eff, marks)(T[1]!).factor).toBe(1.02);
  });
});
