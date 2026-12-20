import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { effectiveOf, transactionsOf } from '../../src/lib/rules/followup';
import { numberParts, partCents, rulePartId } from '../../src/lib/rules/split';
import { knownCategoriesOf } from '../../src/lib/categorynumbers';

async function folder() {
  const f = new DataFolder(new MemoryStore(), 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  return f;
}
const cells = (amount: string, purpose = 'Lohn/Gehalt') => ({ Buchungsdatum: '28.11.2026', 'Betrag (€)': amount, 'Zahlungspflichtige*r': 'Musterfirma GmbH', Verwendungszweck: purpose });
const salary = (vid: string, amount = '2.950,00') => ({ type: 'virtual' as const, vid, cells: cells(amount), comment: '' });
const gehalt = (extra: object = {}) => ({
  type: 'rule' as const,
  rule: 'r1',
  when: 'zahlungspflichtiger contains "Musterfirma"',
  category: 'Einnahmen › Gehalt',
  comment: 'Gehalt',
  split: [{ cents: -50_00, category: 'Ausgaben › Fahrrad', note: 'Leasing' }],
  pos: 0,
  ...extra,
});
const p1 = rulePartId('v1', 'r1', 1);
const p2 = rulePartId('v1', 'r1', 'rest');

describe('Aufteilen per Regel (Vincent, 2026-12-20)', () => {
  it('fixed amounts, shares and the rest; always, also 0 € or against the sign', () => {
    expect(partCents([{ cents: -5000 }], 295000)).toEqual([-5000, 300000]);
    expect(partCents([{ pct: 30 }], -10000)).toEqual([-3000, -7000]);
    expect(partCents([{ cents: -5000 }], 3000)).toEqual([-5000, 8000]);
    expect(partCents([{ cents: 5000 }], 5000)).toEqual([5000, 0]);
  });

  it('the rule decides the whole one and lists it as its parts, each with its own category; the rest has the rule’s', async () => {
    const f = await folder();
    await f.record([salary('v1'), gehalt()]);
    const list = transactionsOf(f.state);
    expect(list.map((t) => [t.id, t.amountCents, t.part?.n])).toEqual([
      [p2, 300000, 2],
      [p1, -5000, 1],
    ]);
    const eff = effectiveOf(f.state);
    expect(eff.get(p1)).toEqual({ category: 'Ausgaben › Fahrrad', rule: 'r1' });
    expect(eff.get(p2)).toEqual({ category: 'Einnahmen › Gehalt', rule: 'r1' });
    expect(list[1]!.part?.rule?.note).toBe('Leasing');
    expect(knownCategoriesOf(f.state)).toContain('Ausgaben › Fahrrad');
  });

  it('a manual category on the whole one wins: no split', async () => {
    const f = await folder();
    await f.record([salary('v1'), gehalt()]);
    await f.record([{ type: 'categorize', tx: 'v1', category: 'Sonstiges', prev: null }]);
    expect(transactionsOf(f.state).map((t) => t.id)).toEqual(['v1']);
  });

  it('a part’s Nachverfolgen comes once, with the step that makes the part', async () => {
    const f = await folder();
    await f.record([salary('v1'), gehalt({ split: [{ cents: -50_00, category: 'Ausgaben › Fahrrad', followUp: 'Vertrag prüfen' }] })]);
    expect(f.state.followUps.get(p1)).toBe('Vertrag prüfen');
    expect(f.state.followUps.has(p2)).toBe(false);
  });

  it('when the rule goes, its split goes, and what was set on its parts goes with it in the same step (Frage 3 B)', async () => {
    const f = await folder();
    await f.record([salary('v1'), gehalt()]);
    await f.record([{ type: 'categorize', tx: p1, category: 'Ausgaben › Leasing', prev: null }, { type: 'comment', tx: p1, comment: 'Vertrag 2025' }]);
    expect(effectiveOf(f.state).get(p1)?.category).toBe('Ausgaben › Leasing');
    await f.record([{ ...gehalt(), deleted: true }]);
    expect(transactionsOf(f.state).map((t) => t.id)).toEqual(['v1']);
    expect(f.state.tx.get(p1)?.category ?? null).toBeNull();
    expect(f.state.comments.has(p1)).toBe(false);
    // "Rückgängig" brings the rule, its split and the part's category back.
    await f.undo();
    expect(effectiveOf(f.state).get(p1)?.category).toBe('Ausgaben › Leasing');
    expect(f.state.comments.get(p1)).toBe('Vertrag 2025');
  });

  it('a changed amount keeps the parts and what is set on them; "Geprüft" goes', async () => {
    const f = await folder();
    await f.record([salary('v1'), gehalt()]);
    await f.record([{ type: 'comment', tx: p1, comment: 'x' }]);
    await f.record([{ type: 'check', tx: p1, checked: true, category: 'Ausgaben › Fahrrad' }, { type: 'check', tx: p2, checked: true, category: 'Einnahmen › Gehalt' }]);
    await f.record([gehalt({ split: [{ cents: -55_00, category: 'Ausgaben › Fahrrad', note: 'Leasing' }] })]);
    expect(transactionsOf(f.state).map((t) => t.amountCents)).toEqual([300500, -5500]);
    expect(f.state.comments.get(p1)).toBe('x');
    expect(f.state.checks.size).toBe(0);
  });

  it('"Geprüft" goes with a new Kommentar, but not with a category renamed', async () => {
    const f = await folder();
    await f.record([salary('v1'), gehalt()]);
    await f.record([{ type: 'check', tx: p1, checked: true, category: 'Ausgaben › Fahrrad' }, { type: 'check', tx: p2, checked: true, category: 'Einnahmen › Gehalt' }]);
    await f.record([{ type: 'comment', tx: p1, comment: 'neu' }]);
    expect(f.state.checks.has(p1)).toBe(false);
    expect(f.state.checks.has(p2)).toBe(true);
  });

  it('rules never match parts: a later rule doesn’t decide them', async () => {
    const f = await folder();
    await f.record([salary('v1'), gehalt({ split: [{ cents: -50_00 }] }), { type: 'rule', rule: 'r2', when: 'verwendungszweck contains "Lohn"', category: 'X', comment: '', pos: 1 }]);
    expect(effectiveOf(f.state).has(p1)).toBe(false); // waits in Kategorisieren
    expect(effectiveOf(f.state).get(p2)?.rule).toBe('r1');
  });

  it('each part keeps its own id when the rule gains or loses another part; what was set on it stays (Vincent, 2026-12-20)', async () => {
    const f = await folder();
    await f.record([salary('v1'), gehalt()]);
    await f.record([{ type: 'comment', tx: p1, comment: 'Vertrag' }]);
    await f.record([{ type: 'categorize', tx: p2, category: 'Einnahmen › Lohn', prev: null }]);
    // A second part comes: part 1 and the rest keep their ids, so their Kommentar and category stay.
    const two = numberParts([{ id: 1, cents: -50_00, category: 'Ausgaben › Fahrrad' }, { cents: -8_00, category: 'Ausgaben › Gastro' }], gehalt().split);
    expect(two.map((p) => p.id)).toEqual([1, 2]);
    await f.record([gehalt({ split: two })]);
    expect(f.state.comments.get(p1)).toBe('Vertrag');
    expect(f.state.tx.get(p2)?.category).toBe('Einnahmen › Lohn');
    expect(transactionsOf(f.state).map((t) => t.id).sort()).toEqual([p1, rulePartId('v1', 'r1', 2), p2].sort());
    // Part 1 goes: part 2 and the rest keep theirs; what was on part 1 goes with it, in the same step.
    await f.record([gehalt({ split: [two[1]!] })]);
    expect(f.state.tx.get(p2)?.category).toBe('Einnahmen › Lohn');
    expect(f.state.comments.get(p1) ?? '').toBe('');
    // A new part never takes the number of one the rule had.
    expect(numberParts([{ cents: -1 }], two).map((p) => p.id)).toEqual([3]);
  });

  it('a rule may only split, with no category at all: its parts wait in Kategorisieren (Vincent, 2026-12-20)', async () => {
    const f = await folder();
    await f.record([salary('v1'), gehalt({ category: '', split: [{ id: 1, cents: -50_00 }] })]);
    expect(transactionsOf(f.state).map((t) => t.id).sort()).toEqual([p1, p2].sort());
    const eff = effectiveOf(f.state);
    expect(eff.get(p1)).toBeUndefined();
    expect(eff.get(p2)).toBeUndefined();
    expect(knownCategoriesOf(f.state)).not.toContain('');
  });
});
