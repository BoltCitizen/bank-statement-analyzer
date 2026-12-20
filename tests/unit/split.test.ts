import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { effectiveOf, transactionsOf } from '../../src/lib/rules/followup';

async function folder() {
  const f = new DataFolder(new MemoryStore(), 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  return f;
}
const cells = (amount: string) => ({ Buchungsdatum: '15.06.2026', 'Betrag (€)': amount, 'Zahlungsempfänger*in': 'Muster Markt', Verwendungszweck: 'Einkauf' });

describe('Aufteilen (Vincent, 2026-12-20)', () => {
  it('lists the parts in place of the split one, each with its own id, amount and category', async () => {
    const f = await folder();
    await f.record([{ type: 'virtual', vid: 'v1', cells: cells('-100,00'), comment: '' }]);
    await f.record([{ type: 'split', tx: 'v1', parts: [{ id: 'p1', cents: -30_00 }, { id: 'p2', cents: -70_00 }] }]);
    const list = transactionsOf(f.state);
    expect(list.map((t) => [t.id, t.amountCents, t.part?.n])).toEqual([
      ['p1', -3000, 1],
      ['p2', -7000, 2],
    ]);
    expect(list[0]!.row['Betrag (€)']).toBe('-30,00');
    expect(list[0]!.part).toEqual({ of: 'v1', n: 1, count: 2, total: -10000 });
    expect(list[0]!.payee).toBe('Muster Markt');
    // A part against the sign keeps the party as its Name: payer and payee change places.
    await f.record([{ type: 'split', tx: 'v1', parts: [{ id: 'p1', cents: 20_00 }, { id: 'p2', cents: -120_00 }] }]);
    const plus = transactionsOf(f.state).find((t) => t.id === 'p1')!;
    expect([plus.payer, plus.row['Zahlungspflichtige*r']]).toEqual(['Muster Markt', 'Muster Markt']);
    await f.undo();
    await f.record([{ type: 'categorize', tx: 'p1', category: 'Essen', prev: null }]);
    expect(effectiveOf(f.state).get('p1')?.category).toBe('Essen');
    expect(effectiveOf(f.state).has('p2')).toBe(false);
  });

  it('no rule decides a part, though its fields match', async () => {
    const f = await folder();
    await f.record([
      { type: 'virtual', vid: 'v1', cells: cells('-100,00'), comment: '' },
      { type: 'virtual', vid: 'v2', cells: cells('-50,00'), comment: '' },
      { type: 'rule', rule: 'r1', when: 'v contains "Einkauf"', category: 'Haushalt', comment: '', pos: 1 },
    ]);
    await f.record([{ type: 'split', tx: 'v1', parts: [{ id: 'p1', cents: -30_00 }, { id: 'p2', cents: -70_00 }] }]);
    const eff = effectiveOf(f.state);
    expect(eff.get('v2')?.rule).toBe('r1');
    expect(eff.has('p1')).toBe(false);
    expect(eff.has('p2')).toBe(false);
  });

  it('a 0 € virtual splits into a plus and a minus part; what the whole one had goes with the split (nothing hidden)', async () => {
    const f = await folder();
    await f.record([{ type: 'virtual', vid: 'v0', cells: cells('0,00'), comment: '' }]);
    await f.record([{ type: 'categorize', tx: 'v0', category: 'Umbuchung', prev: null }]);
    await f.record([{ type: 'split', tx: 'v0', parts: [{ id: 'a', cents: 200_00 }, { id: 'b', cents: -200_00 }] }]);
    expect(transactionsOf(f.state).map((t) => [t.id, t.amountCents, t.virtual])).toEqual([
      ['a', 20000, true],
      ['b', -20000, true],
    ]);
    await f.record([{ type: 'split', tx: 'v0', parts: null }]);
    expect(transactionsOf(f.state).map((t) => t.id)).toEqual(['v0']);
    // Vincent, 2026-12-20: nothing lives on unseen; the split took the whole one's category away in its own step.
    expect(effectiveOf(f.state).get('v0')).toBeUndefined();
    await f.undo();
    expect(transactionsOf(f.state).map((t) => t.id)).toEqual(['a', 'b']);
    await f.undo();
    expect(effectiveOf(f.state).get('v0')?.category).toBe('Umbuchung');
  });
});
