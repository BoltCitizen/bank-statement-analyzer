import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { previewImport } from '../../src/lib/importer';
import type { NewEntry } from '../../src/lib/log/types';
import { MemoryStore } from '../../src/lib/store/memory';

// Vincent, 2026-12-26: a closed Vorgang keeps its rules; a new transaction one of them puts there opens it again.
const TRIP = 'Ausgaben › Urlaub › Teneriffa 2026';
const HEAD =
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const row = (day: string, purpose: string) => `"${day}.03.26";"${day}.03.26";"Gebucht";"Kim Muster";"Muster GmbH";"${purpose}";"Ausgang";"DE1";"-5,00";"";"";""\n`;
const OLD = row('01', 'Hotel alt');

const rule = (category: string, more: object = {}): NewEntry => ({ type: 'rule', rule: 'r_a', when: 'verwendungszweck contains "Hotel"', category, comment: '', pos: 0, ...more });
const mark = (category: string, state: 'open' | 'closed'): NewEntry => ({ type: 'categoryVorgang', category, state });

async function folder(entries: NewEntry[]) {
  let t = Date.parse('2026-04-01T10:00:00.000Z');
  const f = new DataFolder(new MemoryStore(), 'pc', () => new Date((t += 1000)));
  await f.load();
  await f.register('PC');
  await add(f, OLD);
  for (const e of entries) await f.record([e]);
  return f;
}
async function add(f: DataFolder, rows: string) {
  const p = await previewImport(new TextEncoder().encode(HEAD + rows), 'a.csv', f.state.transactions, f.state.files);
  return f.import(p.plan);
}
const closed = (f: DataFolder) => [...f.state.vorgaenge.values()].filter((v) => v.closed).map((v) => v.category);

describe('a closed Vorgang and new transactions', () => {
  it('opens with the import when a rule puts a new one there, one step for "Rückgängig"', async () => {
    const f = await folder([rule(TRIP), mark(TRIP, 'closed')]);
    expect(closed(f)).toEqual([TRIP]);
    expect(await add(f, OLD + row('02', 'Hotel neu') + row('03', 'Hotel neu 2') + row('04', 'Kiosk'))).toEqual([{ category: TRIP, count: 2 }]);
    expect(closed(f)).toEqual([]);
    expect(f.state.rules).toHaveLength(1);
    await f.undo();
    expect(closed(f)).toEqual([TRIP]);
    expect(f.state.transactions.size).toBe(1);
  });

  it('stays closed when nothing new comes there: known ones, others, or a category beside it', async () => {
    const f = await folder([rule(TRIP), mark(TRIP, 'closed')]);
    expect(await add(f, OLD + row('04', 'Kiosk'))).toEqual([]);
    expect(closed(f)).toEqual([TRIP]);
    const beside = await folder([rule(`${TRIP} Süd`), { type: 'categorize', tx: 'x', category: TRIP, prev: null }, mark(TRIP, 'closed')]);
    expect(await add(beside, OLD + row('02', 'Hotel neu'))).toEqual([]);
    expect(closed(beside)).toEqual([TRIP]);
  });

  it('opens for a sub-category of it too, and every closed one of older nested Vorgänge', async () => {
    const f = await folder([rule(`${TRIP} › Flug`), mark(`${TRIP} › Flug`, 'closed'), mark(TRIP, 'closed')]);
    expect(await add(f, OLD + row('02', 'Hotel neu'))).toHaveLength(2);
    expect(closed(f)).toEqual([]);
  });

  it('counts a transaction its rule splits once, by the category of its parts', async () => {
    const f = await folder([rule('Ausgaben › Sonstiges', { split: [{ id: 1, cents: -100, category: TRIP }, { id: 2, cents: -200, category: TRIP }] }), mark(TRIP, 'closed')]);
    expect(await add(f, OLD + row('02', 'Hotel neu'))).toEqual([{ category: TRIP, count: 1 }]);
    expect(closed(f)).toEqual([]);
  });
});
