import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { previewImport } from '../../src/lib/importer';
import { compileRules, effectiveCategories } from '../../src/lib/rules/apply';
import { alike, findCleanups, mergeEffect, mergeWays, ruleDeleteText, wordsOf, type CheckKey } from '../../src/lib/rules/cleanup';
import { evaluate } from '../../src/lib/rules/evaluate';
import { normalizeCondition, parseCondition } from '../../src/lib/rules/parse';
import { MemoryStore } from '../../src/lib/store/memory';

// Synthetic statement (obviously fake names and IBANs).
const HEAD = `"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
let day = 1;
const line = (payee: string, purpose: string, amount: string, iban = 'DE00 0000 0000') => {
  const d = String((day++ % 28) + 1).padStart(2, '0');
  return `"${d}.03.26";"${d}.03.26";"Gebucht";"Muster";"${payee}";"${purpose}";"Ausgang";"${iban}";"${amount}";"";"";""\n`;
};

type R = [id: string, when: string, category: string, name?: string, extra?: { note?: string; followUp?: string }];

async function setup(lines: string[], rules: R[], manual: [purpose: string, category: string][] = []) {
  const f = new DataFolder(new MemoryStore(), 'handy');
  await f.load();
  const bytes = new TextEncoder().encode(HEAD + lines.join(''));
  await f.import((await previewImport(bytes, 'a.csv', f.state.transactions, f.state.files)).plan);
  let pos = 0;
  for (const [rule, when, category, comment = '', extra = {}] of rules) await f.setRule({ rule, when: normalizeCondition(when), category, comment, pos: pos++, ...extra });
  const id = (purpose: string) => [...f.state.transactions.values()].find((t) => t.purpose === purpose)!.id;
  for (const [purpose, category] of manual) await f.categorize(id(purpose), category);
  const txs = [...f.state.transactions.values()];
  const compiled = compileRules(f.state.rules);
  const input = { transactions: txs, manual: f.state.tx, rules: compiled, notes: { comments: f.state.comments, followUps: f.state.followUps } };
  const found = findCleanups(input);
  const of = (check: CheckKey) => found.filter((x) => x.check === check).map((x) => x.rules);
  return { f, id, input, found, of, compiled };
}

describe('Bereinigen: rules (Vincent, 2026-12-09)', () => {
  it('finds a rule that matches nothing ("Trifft nichts")', async () => {
    const { of } = await setup([line('Muster Markt', 'Einkauf', '-20')], [['r_1', 'v Nirgendwo', 'Haushalt'], ['r_2', 'ze "Muster Markt"', 'Lebensmittel']]);
    expect(of('none')).toEqual([['r_1']]);
  });

  it('finds a rule earlier rules or manual categories take every match from ("Entscheidet nichts")', async () => {
    const { of } = await setup(
      [line('Muster Markt', 'Einkauf', '-20'), line('Muster Markt', 'Wocheneinkauf', '-35'), line('Beispiel Laden', 'Einkauf Laden', '-5')],
      [['r_1', 'ze "Muster Markt"', 'Lebensmittel'], ['r_2', 'v Einkauf', 'Haushalt'], ['r_3', 'ze "Beispiel Laden"', 'Haushalt']],
      [['Einkauf Laden', 'Sonstiges']],
    );
    // r_2 matches "Einkauf" only, which r_1 decides; r_3's only match is categorized by hand (no rule row for that).
    expect(of('shadowed')).toEqual([['r_2', 'r_1'], ['r_3']]);
  });

  it('keeps a rule whose matches are manual ones of its own category out of "Entscheidet nichts": they wait for it', async () => {
    const { of } = await setup(
      [line('Stadtwerke Beispiel', 'Abschlag Strom Jan', '-64'), line('Stadtwerke Beispiel', 'Abschlag Strom Feb', '-60'), line('Beispiel Laden', 'Einkauf Laden', '-5')],
      [['r_1', 'ze "Stadtwerke Beispiel"', 'Wohnen · Strom'], ['r_2', 'ze "Beispiel Laden"', 'Haushalt']],
      [['Abschlag Strom Jan', 'Wohnen · Strom'], ['Abschlag Strom Feb', 'Wohnen · Strom'], ['Einkauf Laden', 'Sonstiges']],
    );
    // r_1 (as "Regel möglich" makes it): both its matches are its own once their manual choice goes; r_2's is another category.
    expect(of('shadowed')).toEqual([['r_2']]);
  });

  it('separates superfluous rules (same category later) from exceptions (other category later)', async () => {
    const { of, found } = await setup(
      [line('Muster Markt', 'Wocheneinkauf', '-35'), line('Muster Markt', 'Pfand', '3'), line('Muster Markt', 'Einkauf', '-20')],
      [
        ['r_1', 'v Wocheneinkauf', 'Lebensmittel', 'Woche', { note: 'Samstag' }],
        ['r_2', 'v Pfand', 'Erstattungen'],
        ['r_3', 'ze "Muster Markt"', 'Lebensmittel', 'Markt', { followUp: 'Beleg suchen' }],
      ],
    );
    expect(of('redundant')).toEqual([['r_1', 'r_3']]);
    expect(of('exception')).toEqual([['r_2', 'r_3']]);
    // Differences to the found rule are marked on the rule that takes over: Kommentar, Nachverfolgen; not its Name (Vincent, 2026-12-29).
    const red = found.find((x) => x.check === 'redundant')!;
    expect([...red.marks.get('r_3')!].sort()).toEqual(['followUp', 'note']);
    expect([...red.marks.get('r_1')!]).toEqual([]);
    const exc = found.find((x) => x.check === 'exception')!;
    expect(exc.marks.get('r_3')!.has('category')).toBe(true);
  });

  it('does not list a rule when deleting it would leave some of its transactions without a category', async () => {
    const { of } = await setup([line('Muster Markt', 'Wocheneinkauf', '-35'), line('Anderer Markt', 'Wocheneinkauf', '-10'), line('Muster Markt', 'Einkauf', '-20')], [['r_1', 'v Wocheneinkauf', 'Lebensmittel'], ['r_2', 'ze "Muster Markt"', 'Lebensmittel']]);
    expect(of('redundant')).toEqual([]);
    expect(of('exception')).toEqual([]);
  });

  it('finds rules of one category that differ in one part only, e.g. a changed IBAN ("Fast gleich")', async () => {
    const { of, found, input, compiled } = await setup(
      [line('Stadtwerke Muster', 'Abschlag Januar', '-50', 'DE00 1111'), line('Stadtwerke Muster', 'Abschlag Februar', '-50', 'DE00 2222'), line('Stadtwerke Muster', 'Abschlag März', '-50', 'DE00 3333')],
      [['r_1', 'ze "Stadtwerke Muster" AND iban is "DE00 1111"', 'Energie'], ['r_2', 'ze "Stadtwerke Muster" AND iban is "DE00 2222"', 'Energie'], ['r_3', 'ze "Stadtwerke" AND iban is "DE00 3333"', 'Wohnen']],
    );
    expect(of('nearly')).toEqual([['r_1', 'r_2']]);
    const g = found.find((x) => x.check === 'nearly')!;
    expect([...g.parts.get('r_1')!]).toEqual([1]);
    expect([...g.parts.get('r_2')!]).toEqual([1]);
    // Two ways (Vincent, 2026-12-09: "Beide Fälle sollen als Option möglich sein"), each with its effect.
    const ways = mergeWays(compiled.filter((r) => r.entry.rule !== 'r_3'));
    expect(ways.map((w) => [w.key, w.label])).toEqual([
      ['without', 'Ohne IBAN'],
      ['both', 'IBAN: alle Werte'],
    ]);
    const matches = (when: string) => input.transactions.filter((t) => evaluate(parseCondition(when), { row: t.row })).map((t) => t.purpose).sort();
    expect(matches(ways[0]!.when)).toEqual(['Abschlag Februar', 'Abschlag Januar', 'Abschlag März']);
    expect(matches(ways[1]!.when)).toEqual(['Abschlag Februar', 'Abschlag Januar']);
    // Without the IBAN the merged rule (in the place of r_1) also takes the March booking from r_3.
    expect(mergeEffect(input, ['r_1', 'r_2'], ways[0]!.when).changed.length).toBe(1);
    expect(mergeEffect(input, ['r_1', 'r_2'], ways[1]!.when)).toEqual({ decides: expect.any(Array), changed: [] });
    expect(mergeEffect(input, ['r_1', 'r_2'], ways[1]!.when).decides.length).toBe(2);
  });

  it('puts a rule that is the shared part of another into its group, with one way only', async () => {
    const { of, compiled } = await setup(
      [line('Stadtwerke Muster', 'Abschlag Januar', '-50', 'DE00 1111'), line('Stadtwerke Muster', 'Abschlag Februar', '-50', 'DE00 2222')],
      [['r_1', 'ze "Stadtwerke Muster" AND iban is "DE00 1111"', 'Energie'], ['r_2', 'ze "Stadtwerke Muster"', 'Energie']],
    );
    expect(of('nearly')).toEqual([['r_1', 'r_2']]);
    expect(mergeWays(compiled).map((w) => w.key)).toEqual(['without']);
  });

  it('finds similar rules by rare words, apart by category ("Ähnlich")', async () => {
    const { of } = await setup(
      [line('Budni Filiale 12', 'Drogerie', '-5'), line('Budnikowski GmbH', 'Einkauf', '-7'), line('Telekom Muster', 'Rechnung', '-30'), line('Telekon Muster', 'Rechnung Mai', '-30'), line('Rewe GmbH', 'Markt', '-9'), line('Aldi GmbH', 'Markt', '-9')],
      [
        ['r_1', 'ze Budni', 'Drogerie', 'Budni'],
        ['r_2', 'ze Budnikowski', 'Drogerie', 'Budnikowski'],
        ['r_3', 'ze "Telekom Muster"', 'Telefon'],
        ['r_4', 'ze "Telekon"', 'Internet'],
        ['r_5', 'ze "Rewe GmbH"', 'Lebensmittel'],
        ['r_6', 'ze "Aldi GmbH"', 'Lebensmittel'],
      ],
    );
    expect(of('similar')).toEqual([['r_1', 'r_2']]);
    // A typo apart, another category; "GmbH" alone makes nothing similar.
    expect(of('similarOther')).toEqual([['r_3', 'r_4']]);
  });

  it('compares words: same, one the start of the other, or a letter apart', () => {
    expect(alike('budni', 'budnikowski')).toBe(true);
    expect(alike('telekom', 'telekon')).toBe(true);
    expect(alike('stadtwerke', 'stadtwerk')).toBe(true);
    expect(alike('aldi', 'lidl')).toBe(false);
    expect(alike('rewe', 'edeka')).toBe(false);
    expect(alike('bau', 'baum')).toBe(false);
    expect(wordsOf('BUDNIKOWSKI GmbH 1234, Fil. 12')).toEqual(['budnikowski', 'gmbh', 'fil']);
  });

  it('merges unrelated rules with ODER only', async () => {
    const { compiled } = await setup([line('Budni Filiale 12', 'Drogerie', '-5'), line('Budnikowski GmbH', 'Einkauf', '-7')], [['r_1', 'ze Budni', 'Drogerie'], ['r_2', 'ze Budnikowski', 'Drogerie']]);
    const ways = mergeWays(compiled);
    expect(ways.map((w) => w.key)).toEqual(['or']);
    const node = parseCondition(ways[0]!.when);
    const rules = compileRules([{ ...compiled[0]!.entry, when: ways[0]!.when }]);
    expect(node.kind).toBe('or');
    expect(effectiveCategories([], new Map(), rules).size).toBe(0);
  });
});

describe('Bereinigen: what Löschen does', () => {
  it('counts same category, other category and none after deleting', async () => {
    const { input } = await setup(
      [line('Muster Markt', 'Wocheneinkauf', '-35'), line('Muster Markt', 'Pfand', '3'), line('Anderer Markt', 'Pfand zurück', '2')],
      [['r_1', 'v Wocheneinkauf', 'Lebensmittel'], ['r_2', 'v Pfand', 'Erstattungen'], ['r_3', 'ze "Muster Markt"', 'Lebensmittel']],
    );
    const { deleteEffect } = await import('../../src/lib/rules/cleanup');
    expect(deleteEffect(input, new Set(['r_1']))).toEqual({ same: 1, other: 0, none: 0 });
    expect(deleteEffect(input, new Set(['r_2']))).toEqual({ same: 0, other: 1, none: 1 });
  });

  it('says what deleting does in the same words in every list of rules', () => {
    expect(ruleDeleteText(1, { same: 0, other: 0, none: 0 })).toBe('Löschen entfernt 1 Regel.');
    expect(ruleDeleteText(1, { same: 0, other: 0, none: 4 })).toBe('Löschen entfernt 1 Regel; danach 4 ohne Kategorie.');
    expect(ruleDeleteText(2, { same: 3, other: 0, none: 0 })).toBe('Löschen entfernt 2 Regeln; danach 3 mit anderer Regel, gleiche Kategorie.');
    expect(ruleDeleteText(2, { same: 1, other: 1, none: 3 })).toBe('Löschen entfernt 2 Regeln; danach 3 ohne Kategorie, 2 mit anderer Regel, davon 1 mit anderer Kategorie.');
    expect(ruleDeleteText(1, { same: 0, other: 2, none: 0 })).toBe('Löschen entfernt 1 Regel; danach 2 mit anderer Regel und anderer Kategorie.');
  });
});
