import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { previewImport } from '../../src/lib/importer';
import { compileRules, effectiveCategories } from '../../src/lib/rules/apply';
import { decidedAt, manualDeleteEffect, placesFor, ruleDeleteEffect, rulesDeciding } from '../../src/lib/rules/conflicts';
import { evaluate } from '../../src/lib/rules/evaluate';
import { normalizeCondition, parseCondition } from '../../src/lib/rules/parse';
import { MemoryStore } from '../../src/lib/store/memory';

// Synthetic statement: two payments to a shop, one refund from it, the rent.
const HEAD = `"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
const line = (payee: string, purpose: string, amount: string) =>
  `"01.03.26";"01.03.26";"Gebucht";"Muster";"${payee}";"${purpose}";"Ausgang";"DE00";"${amount}";"";"";""\n`;
const rule = (id: string, when: string, category: string, pos: number) => ({ rule: id, when: normalizeCondition(when), category, comment: '', pos });

async function setup() {
  const f = new DataFolder(new MemoryStore(), 'handy');
  await f.load();
  const bytes = new TextEncoder().encode(HEAD + line('Muster Markt', 'Einkauf', '-20') + line('Muster Markt', 'Wocheneinkauf', '-35') + line('Muster Markt', 'Pfand', '3') + line('Vermieter', 'Miete März', '-900'));
  await f.import((await previewImport(bytes, 'a.csv', f.state.transactions, f.state.files)).plan);
  await f.setRule(rule('r_1', 'v Miete', 'Wohnen', 0));
  await f.setRule(rule('r_2', 'ze "Muster Markt"', 'Lebensmittel', 1));
  await f.setRule(rule('r_3', 'b > 0', 'Erstattungen', 2));
  const id = (purpose: string) => [...f.state.transactions.values()].find((t) => t.purpose === purpose)!.id;
  const tx = (purpose: string) => f.state.transactions.get(id(purpose))!;
  const now = () => {
    const rules = compileRules(f.state.rules);
    return { rules, effective: effectiveCategories(f.state.transactions.values(), f.state.tx, rules) };
  };
  const matching = (when: string) => {
    const node = parseCondition(normalizeCondition(when));
    return [...f.state.transactions.values()].filter((t) => evaluate(node, { row: t.row }));
  };
  return { f, id, tx, now, matching };
}

describe('rule conflicts (Vincent, 2026-12-08)', () => {
  it('lists the rules that decide chosen transactions, in their order', async () => {
    const { id, now } = await setup();
    const { rules, effective } = now();
    expect(rulesDeciding([id('Pfand'), id('Einkauf')], effective, rules).map((r) => r.entry.rule)).toEqual(['r_2']);
    expect(rulesDeciding([id('Miete März'), id('Einkauf')], effective, rules).map((r) => r.entry.rule)).toEqual(['r_1', 'r_2']);
    // A part of a rule split belongs to its rule even without a category from it.
    expect(rulesDeciding(['x~r_1~1'], effective, rules, new Map([['x~r_1~1', 'r_1']])).map((r) => r.entry.rule)).toEqual(['r_1']);
  });

  it('says what deleting rules does: another rule decides, or none', async () => {
    const { f, now } = await setup();
    const { rules, effective } = now();
    // Without r_2 the two payments have no category and the refund goes to r_3.
    expect(ruleDeleteEffect(f.state.transactions.values(), effective, rules, new Set(['r_2']))).toEqual({ other: 1, none: 2 });
    expect(ruleDeleteEffect(f.state.transactions.values(), effective, rules, new Set(['r_1']))).toEqual({ other: 0, none: 1 });
  });

  it('says what deleting manual categories does: a rule decides, or none', async () => {
    const { f, id, tx, now } = await setup();
    await f.categorize(id('Einkauf'), 'Drogerie');
    await f.setRule({ ...rule('r_1', 'v Miete', 'Wohnen', 0), deleted: true });
    await f.categorize(id('Miete März'), 'Wohnen');
    expect(manualDeleteEffect([tx('Einkauf'), tx('Miete März')], now().rules)).toEqual({ rule: 1, none: 1 });
  });

  it('a new rule with the same condition as an older one only decides something before it (the BVE case)', async () => {
    const { id, now, matching } = await setup();
    const { rules, effective } = now();
    const chosen = new Set([id('Einkauf'), id('Wocheneinkauf'), id('Pfand')]);
    expect(placesFor(matching('ze "Muster Markt"'), chosen, effective, rules)).toEqual([
      { before: 'r_2', decides: 3, unchosen: 0 },
      { before: null, decides: 0, unchosen: 0 },
    ]);
  });

  it('counts what a place takes from other rules beyond the chosen ones, and leaves manual ones out', async () => {
    const { f, id, now, matching } = await setup();
    await f.categorize(id('Wocheneinkauf'), 'Haushalt');
    const { rules, effective } = now();
    // Made from the refund only: before r_2 it also takes the payment r_2 decides; the manual one stays manual.
    expect(placesFor(matching('ze "Muster Markt"'), new Set([id('Pfand')]), effective, rules)).toEqual([
      { before: 'r_2', decides: 2, unchosen: 1 },
      { before: null, decides: 0, unchosen: 0 },
    ]);
  });

  it('offers no place when no rule decides the chosen ones: the new rule goes at the end', async () => {
    const { f, id, now, matching } = await setup();
    await f.setRule({ ...rule('r_2', 'ze "Muster Markt"', 'Lebensmittel', 1), deleted: true });
    const { rules, effective } = now();
    expect(placesFor(matching('v Einkauf'), new Set([id('Einkauf')]), effective, rules)).toEqual([]);
  });

  it('without chosen ones, looks at everything the condition matches', async () => {
    const { now, matching } = await setup();
    const { rules, effective } = now();
    expect(placesFor(matching('b < 0'), null, effective, rules).map((p) => [p.before, p.decides])).toEqual([
      ['r_1', 3],
      ['r_2', 2],
      [null, 0],
    ]);
  });

  // "Nur diese Regel" (Vincent, 2026-12-11): every rule preview can keep to what the rule decides at its place.
  it('a saved rule decides what it matches unless it is manual or an earlier rule decides it', async () => {
    const { f, id, now, matching } = await setup();
    await f.categorize(id('Wocheneinkauf'), 'Haushalt');
    const { rules, effective } = now();
    const names = (ids: Set<string>) => [...ids].map((x) => f.state.transactions.get(x)!.purpose).sort();
    expect(names(decidedAt(matching('ze "Muster Markt"'), effective, rules, 1, new Set(['r_2'])))).toEqual(['Einkauf', 'Pfand']);
    // r_3 matches the refund, but r_2 before it decides it.
    expect(names(decidedAt(matching('b > 0'), effective, rules, 2, new Set(['r_3'])))).toEqual([]);
  });

  it('an edited or new rule would decide what the rules after its place decide now, and what has no category', async () => {
    const { f, now, matching } = await setup();
    const { rules, effective } = now();
    const names = (ids: Set<string>) => [...ids].map((x) => f.state.transactions.get(x)!.purpose).sort();
    // r_1 edited to also match the shop, at its place: it takes what r_2 after it decides.
    expect(names(decidedAt(matching('v Miete OR ze "Muster Markt"'), effective, rules, 0, new Set(['r_1'])))).toEqual(['Einkauf', 'Miete März', 'Pfand', 'Wocheneinkauf']);
    // A new rule for every payment: at the end nothing, before r_2 the two payments, not the rent r_1 decides.
    expect(names(decidedAt(matching('b < 0'), effective, rules, rules.length))).toEqual([]);
    expect(names(decidedAt(matching('b < 0'), effective, rules, 1))).toEqual(['Einkauf', 'Wocheneinkauf']);
    // Without rules, at the end: what has no category.
    await f.setRule({ ...rule('r_2', 'ze "Muster Markt"', 'Lebensmittel', 1), deleted: true });
    const after = now();
    expect(names(decidedAt(matching('b < 0'), after.effective, after.rules, after.rules.length))).toEqual(['Einkauf', 'Wocheneinkauf']);
  });
});
