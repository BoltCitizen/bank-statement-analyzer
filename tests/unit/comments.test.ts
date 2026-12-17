import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { previewImport } from '../../src/lib/importer';
import { compileRules } from '../../src/lib/rules/apply';
import { coveredDeleteEffect, manualCovered } from '../../src/lib/rules/covered';
import { manualDeleteEffect } from '../../src/lib/rules/conflicts';
import { normalizeCondition } from '../../src/lib/rules/parse';
import { MemoryStore } from '../../src/lib/store/memory';

// Synthetic statement: one payment to a landlord, one to a shop.
const HEAD = `"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
const row = (payee: string, purpose: string, amount: string) =>
  `"01.03.26";"01.03.26";"Gebucht";"Muster";"${payee}";"${purpose}";"Ausgang";"DE00";"${amount}";"";"";""\n`;

async function setup() {
  const f = new DataFolder(new MemoryStore(), 'handy');
  await f.load();
  const bytes = new TextEncoder().encode(HEAD + row('Vermieter', 'Miete März', '-900') + row('Muster Markt', 'Einkauf', '-20'));
  await f.import((await previewImport(bytes, 'a.csv', f.state.transactions, f.state.files)).plan);
  const id = (purpose: string) => [...f.state.transactions.values()].find((t) => t.purpose === purpose)!.id;
  const set = (tx: string, category: string | null, comment?: string) =>
    f.record([{ type: 'categorize', tx, category, prev: f.state.tx.get(tx)?.by ?? null, ...(comment === undefined ? {} : { comment }) }]);
  return { f, id, set };
}

describe('The Kommentar is the transaction\'s own (Vincent, 2026-12-17)', () => {
  it('an empty Kommentar takes it away; a line without one keeps it, as before', async () => {
    const { f, id, set } = await setup();
    const tx = id('Miete März');
    await set(tx, 'Wohnen', 'Kaution');
    await set(tx, 'Wohnen · Miete'); // older lines never wrote an empty one
    expect(f.state.comments.get(tx)).toBe('Kaution');
    await set(tx, 'Wohnen · Miete', '');
    expect(f.state.comments.has(tx)).toBe(false);
  });

  it('deleting the manual category keeps the Kommentar; a "comment" line sets it on any transaction', async () => {
    const { f, id, set } = await setup();
    const tx = id('Miete März');
    await set(tx, 'Wohnen', 'Kaution');
    await set(tx, null);
    expect(f.state.comments.get(tx)).toBe('Kaution');
    const other = id('Einkauf');
    await f.record([{ type: 'comment', tx: other, comment: 'Vorrat' }]);
    expect(f.state.comments.get(other)).toBe('Vorrat');
    await f.record([{ type: 'comment', tx: other, comment: '' }]);
    expect(f.state.comments.has(other)).toBe(false);
  });

  it('lines before format 5 keep their meaning: deleting the manual category deleted its Kommentar', async () => {
    const { f, id } = await setup();
    const tx = id('Miete März');
    const base = { device: 'laptop', ts: '2026-03-02T10:00:00.000Z', v: 4 };
    const old = [
      { id: 'laptop:1', seq: 1, action: 'laptop:1', type: 'device', name: 'Laptop', ...base },
      { id: 'laptop:2', seq: 2, action: 'laptop:2', type: 'categorize', tx, category: 'Wohnen', prev: null, comment: 'Kaution', ...base },
      { id: 'laptop:3', seq: 3, action: 'laptop:3', type: 'categorize', tx, category: null, prev: 'laptop:2', ...base, ts: '2026-03-02T10:00:01.000Z' },
    ];
    const g = new DataFolder(new MemoryStore({ ...Object.fromEntries((f as unknown as { store: MemoryStore }).store.files), 'log/laptop.jsonl': old.map((l) => JSON.stringify(l) + '\n').join('') }), 'handy');
    await g.load();
    expect(g.state.tx.get(tx)?.category ?? null).toBe(null);
    expect(g.state.comments.has(tx)).toBe(false);
  });

  it('a virtual one\'s Kommentar of its own line and one from "Manuell" show joined (Vincent, 2026-12-17, Frage 10 A)', async () => {
    const { f } = await setup();
    await f.record([{ type: 'virtual', vid: 'v_1', cells: { Buchungsdatum: '02.03.2026', Verwendungszweck: 'Bar', 'Betrag (€)': '-5,00', 'Zahlungsempfänger*in': 'Kiosk' }, comment: 'Zeitung' }]);
    expect(f.state.comments.get('v_1')).toBe('Zeitung');
    await f.record([{ type: 'categorize', tx: 'v_1', category: 'Freizeit', prev: null, comment: 'Wochenende' }]);
    expect(f.state.comments.get('v_1')).toBe('Zeitung · Wochenende');
  });

  it('"Rückgängig" brings the Kommentar back with the category', async () => {
    const { f, id, set } = await setup();
    const tx = id('Miete März');
    await set(tx, 'Wohnen', 'Kaution');
    await set(tx, null);
    await f.undo();
    expect(f.state.tx.get(tx)?.category).toBe('Wohnen');
    expect(f.state.comments.get(tx)).toBe('Kaution');
    await set(tx, 'Wohnen', '');
    await f.undo();
    expect(f.state.comments.get(tx)).toBe('Kaution');
  });

  it('rules on the Kommentar see it after the manual category goes, as it stays', async () => {
    const { f, id, set } = await setup();
    const tx = id('Miete März');
    await f.record([{ type: 'rule', rule: 'r_1', when: normalizeCondition('cm Kaution'), category: 'Rücklagen', comment: '', pos: 0 }]);
    await set(tx, 'Wohnen', 'Kaution');
    const rules = compileRules(f.state.rules);
    const t = f.state.transactions.get(tx)!;
    const notes = { comments: f.state.comments, followUps: f.state.followUps };
    // "Löschen" says before what follows: the rule decides it then, as its Kommentar stays.
    expect(manualDeleteEffect([t], rules, notes)).toEqual({ rule: 1, none: 0 });
    await set(tx, null);
    expect(f.state.comments.get(tx)).toBe('Kaution');
  });

  it('Bereinigen judges the rule that decides afterwards without the manual Kommentar', async () => {
    const { f, id, set } = await setup();
    const tx = id('Einkauf');
    await f.record([
      { type: 'rule', rule: 'r_1', when: normalizeCondition('cm Vorrat'), category: 'Vorrat', comment: '', pos: 0 },
      { type: 'rule', rule: 'r_2', when: normalizeCondition('ze "Muster Markt"'), category: 'Lebensmittel', comment: '', pos: 1 },
    ]);
    await set(tx, 'Lebensmittel', 'Vorrat'); // with its Kommentar r_1 would match; it goes with the category, so r_2 decides
    const rules = compileRules(f.state.rules);
    const notes = { comments: f.state.comments, followUps: f.state.followUps };
    const covered = manualCovered(f.state.transactions.values(), f.state.tx, rules, notes);
    expect(covered.map((c) => [c.tx, c.rule, c.manual.comment])).toEqual([[tx, 'r_2', 'Vorrat']]);
    const e = coveredDeleteEffect(covered, f.state.transactions.values(), rules, notes, new Set());
    expect([e.same, e.other, e.none, e.comment]).toEqual([1, 0, 0, 1]);
  });
});
