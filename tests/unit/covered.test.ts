import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { previewImport } from '../../src/lib/importer';
import { ruleNoteKey } from '../../src/lib/log/merge';
import { compileRules } from '../../src/lib/rules/apply';
import { coveredDeleteEffect, coveredDeleteText, coveringRules, manualCovered } from '../../src/lib/rules/covered';
import { normalizeCondition } from '../../src/lib/rules/parse';
import { MemoryStore } from '../../src/lib/store/memory';

// Synthetic statement: two payments to a shop, a drugstore, the rent.
const HEAD = `"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
const line = (payee: string, purpose: string, amount: string) =>
  `"01.03.26";"01.03.26";"Gebucht";"Muster";"${payee}";"${purpose}";"Ausgang";"DE00";"${amount}";"";"";""\n`;
const rule = (id: string, when: string, category: string, pos: number, extra: { note?: string; followUp?: string } = {}) => ({
  type: 'rule' as const,
  rule: id,
  when: normalizeCondition(when),
  category,
  comment: '',
  pos,
  ...extra,
});

async function setup() {
  const f = new DataFolder(new MemoryStore(), 'handy');
  await f.load();
  const bytes = new TextEncoder().encode(
    HEAD + line('Muster Markt', 'Einkauf', '-20') + line('Muster Markt', 'Wocheneinkauf', '-35') + line('Beispiel Drogerie', 'Seife', '-4') + line('Vermieter', 'Miete März', '-900'),
  );
  await f.import((await previewImport(bytes, 'a.csv', f.state.transactions, f.state.files)).plan);
  await f.record([rule('r_1', 'v Miete', 'Wohnen', 0), rule('r_2', 'ze "Muster Markt"', 'Lebensmittel', 1, { note: 'Wocheneinkauf' }), rule('r_3', 'v Seife', 'Drogerie', 2)]);
  const id = (purpose: string) => [...f.state.transactions.values()].find((t) => t.purpose === purpose)!.id;
  const covered = () =>
    manualCovered(f.state.transactions.values(), f.state.tx, compileRules(f.state.rules), { comments: f.state.comments, followUps: f.state.followUps });
  // r_2 gets its Nachverfolgen after the manual categories, so it gives the note to none of them (rules/followup.ts).
  const followR2 = () => f.record([rule('r_2', 'ze "Muster Markt"', 'Lebensmittel', 1, { note: 'Wocheneinkauf', followUp: 'Beleg suchen' })]);
  return { f, id, covered, followR2 };
}

describe('Bereinigen: manual categorizations a rule covers (Vincent, 2026-12-09)', () => {
  it('lists a manual category only when the rule deciding without it gives the same one', async () => {
    const { f, id, covered } = await setup();
    await f.categorize(id('Einkauf'), 'Lebensmittel');
    await f.categorize(id('Wocheneinkauf'), 'Haushalt');
    await f.categorize(id('Seife'), 'drogerie'); // same category, other spelling
    expect(covered().map((c) => [c.tx, c.rule])).toEqual([
      [id('Einkauf'), 'r_2'],
      [id('Seife'), 'r_3'],
    ]);
  });

  it('counts only the first matching rule: a later one with the same category does not decide', async () => {
    const { f, id, covered } = await setup();
    await f.record([rule('r_4', 'v Einkauf', 'Haushalt', 3)]);
    await f.record([rule('r_2', 'ze "Muster Markt"', 'Haushalt', 1)]); // r_2 now gives Haushalt, before r_4
    await f.record([rule('r_4', 'v Einkauf', 'Lebensmittel', 0)]); // r_4 first: it decides Einkauf
    await f.categorize(id('Einkauf'), 'Lebensmittel');
    await f.categorize(id('Wocheneinkauf'), 'Lebensmittel'); // only r_2 (Haushalt) matches: not covered
    expect(covered().map((c) => c.tx)).toEqual([id('Einkauf')]);
  });

  it('marks the Kommentar and Nachverfolgen that differ between the manual entry and the rule', async () => {
    const { f, id, covered, followR2 } = await setup();
    await f.record([{ type: 'categorize', tx: id('Einkauf'), category: 'Lebensmittel', prev: null, comment: 'Wocheneinkauf' }]);
    await f.record([{ type: 'followup', tx: id('Einkauf'), note: 'Beleg suchen' }]);
    await f.record([{ type: 'categorize', tx: id('Wocheneinkauf'), category: 'Lebensmittel', prev: null, comment: 'Feier' }]);
    await f.categorize(id('Seife'), 'Drogerie');
    await f.record([{ type: 'followup', tx: id('Seife'), note: 'Quittung' }]);
    await followR2();
    const byTx = new Map(covered().map((c) => [c.tx, c]));
    expect(byTx.get(id('Einkauf'))!.differs).toEqual({ comment: false, followUp: false });
    expect(byTx.get(id('Wocheneinkauf'))!).toMatchObject({
      manual: { comment: 'Feier', followUp: '' },
      byRule: { comment: 'Wocheneinkauf', followUp: 'Beleg suchen' },
      differs: { comment: true, followUp: true },
    });
    expect(byTx.get(id('Seife'))!).toMatchObject({ manual: { comment: '', followUp: 'Quittung' }, byRule: { comment: '', followUp: '' }, differs: { comment: false, followUp: true } });
  });

  it('leaves out transactions with a Konflikt between devices', async () => {
    const { f, id, covered } = await setup();
    const tx = id('Einkauf');
    await f.categorize(tx, 'Lebensmittel');
    expect(covered().map((c) => c.tx)).toEqual([tx]);
    // Two devices changed it without seeing each other's change.
    const manual = new Map(f.state.tx);
    manual.set(tx, { ...manual.get(tx)!, conflict: { winner: 'laptop:2', loser: 'handy:9', loserCategory: 'Haushalt' } });
    expect(manualCovered(f.state.transactions.values(), manual, compileRules(f.state.rules))).toEqual([]);
  });

  it('says before what deleting does: other Kommentar, the rule\'s Nachverfolgen added (once per rule)', async () => {
    const { f, id, covered, followR2 } = await setup();
    await f.record([{ type: 'categorize', tx: id('Einkauf'), category: 'Lebensmittel', prev: null, comment: 'Wocheneinkauf' }]);
    await f.record([{ type: 'followup', tx: id('Einkauf'), note: 'Beleg suchen' }]); // has the rule's note already
    await f.record([{ type: 'categorize', tx: id('Wocheneinkauf'), category: 'Lebensmittel', prev: null, comment: 'Feier' }]);
    await f.categorize(id('Seife'), 'Drogerie');
    await followR2();
    const items = covered();
    const rules = compileRules(f.state.rules);
    const notes = { comments: f.state.comments, followUps: f.state.followUps };
    const all = [...f.state.transactions.values()];
    const effect = coveredDeleteEffect(items, all, rules, notes, f.state.ruleNotes);
    expect(effect).toEqual({ count: 3, same: 3, other: 0, none: 0, comment: 1, followUp: 1 });
    expect(coveredDeleteText(effect)).toBe('Löschen: 3 manuell, danach 3 mit Regel, gleiche Kategorie; 1 mit anderem Kommentar, 1 bekommt das Nachverfolgen der Regel.');
    // The rule gave Wocheneinkauf its note before: it never comes again.
    expect(coveredDeleteEffect(items, all, rules, notes, new Set([ruleNoteKey(id('Wocheneinkauf'), 'r_2')])).followUp).toBe(0);
    // Deleted in the same step as r_3, Seife ends without category; the rule's Kommentar of r_2 is what Einkauf had.
    const without3 = rules.filter((r) => r.entry.rule !== 'r_3');
    const both = coveredDeleteEffect(items, all, without3, notes, f.state.ruleNotes);
    expect(both).toEqual({ count: 3, same: 2, other: 0, none: 1, comment: 1, followUp: 1 });
    expect(coveredDeleteText(both, true)).toBe('Dazu 3 manuell, danach 2 mit Regel, gleiche Kategorie, 1 ohne Kategorie; 1 mit anderem Kommentar, 1 bekommt das Nachverfolgen der Regel.');
    expect(coveringRules(items, compileRules(f.state.rules)).map((r) => r.entry.rule)).toEqual(['r_2', 'r_3']);
    // Deleting them does what was said: same categories, the transaction's own Nachverfolgen stays, the rule's comes once.
    await f.record(items.map((c) => ({ type: 'categorize' as const, tx: c.tx, category: null, prev: f.state.tx.get(c.tx)!.by })));
    expect(f.state.followUps.get(id('Einkauf'))).toBe('Beleg suchen');
    expect(f.state.followUps.get(id('Wocheneinkauf'))).toBe('Beleg suchen');
    expect(f.state.followUps.has(id('Seife'))).toBe(false);
    expect(covered()).toEqual([]);
  });
});
