import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { previewImport } from '../../src/lib/importer';
import { compileRules, effectiveCategories } from '../../src/lib/rules/apply';
import { MemoryStore } from '../../src/lib/store/memory';
import { vorgangLevel } from '../../src/lib/vorgang';
import { adoptEffect, adoptText, exclusionKey, parseSuggestMin, suggestRules } from '../../src/lib/suggest';

const FIXTURE = new Uint8Array(readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url)));
const HEAD =
  '"Girokonto";"DE00"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 30.11.2026:";"1,00 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
/** A synthetic expense: day of 2026, the other party, purpose; the holder is "Kim Muster". */
const row = (i: number, payee: string, purpose: string, extra: { iban?: string; gid?: string; mref?: string } = {}) => {
  const d = new Date(Date.UTC(2026, 0, 1) + (i % 330) * 86400000);
  const ds = `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.26`;
  return `"${ds}";"${ds}";"Gebucht";"Kim Muster";"${payee}";"${purpose}";"Ausgang";"${extra.iban ?? ''}";"-${(i % 90) + 1},${String(i % 100).padStart(2, '0')}";"${extra.gid ?? ''}";"${extra.mref ?? ''}";"KR${i}"`;
};

async function folder(csv: Uint8Array = FIXTURE) {
  const f = new DataFolder(new MemoryStore(), 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  await f.import((await previewImport(csv, 'DKB.csv', f.state.transactions, f.state.files)).plan);
  return f;
}
const csvOf = (rows: string[]) => new TextEncoder().encode(HEAD + rows.join('\n') + '\n');
const txs = (f: DataFolder) => [...f.state.transactions.values()];
const byDate = (f: DataFolder, d: string) => txs(f).find((t) => t.date === d)!.id;
const byKr = (f: DataFolder, i: number) => txs(f).find((t) => t.row['Kundenreferenz'] === `KR${i}`)!.id;

function suggestions(f: DataFolder, min = 1) {
  const st = f.state;
  const rules = compileRules(st.rules);
  const list = txs(f);
  const effective = effectiveCategories(list, st.tx, rules, { comments: st.comments, followUps: st.followUps });
  return suggestRules({ transactions: list, manual: st.tx, rules, effective, exclusions: st.exclusions, followUps: st.followUps, closed: (c) => !!vorgangLevel(c, st.vorgaenge), min });
}

describe('rule suggestions ("Regel möglich" in Bereinigen)', () => {
  it('proposes the most stable shared field for manual categorizations', async () => {
    const f = await folder();
    await f.categorize(byDate(f, '2026-01-01'), 'Wohnen');
    await f.categorize(byDate(f, '2026-02-01'), 'Wohnen');
    const [s, ...rest] = suggestions(f);
    expect(rest).toEqual([]);
    expect(s).toMatchObject({ when: 'mandatsreferenz is "MREF-1010101"', category: 'Wohnen', field: 'mandatsreferenz', value: 'MREF-1010101' });
    expect(s!.covered).toHaveLength(2);
    expect(s!.adds).toHaveLength(2);
    expect(s!.matches).toHaveLength(4);
  });

  it('never proposes a rule that hits a different manual category, or one that only repeats a single choice', async () => {
    const f = await folder();
    await f.categorize(byDate(f, '2026-01-01'), 'Wohnen');
    await f.categorize(byDate(f, '2026-02-01'), 'Miete');
    await f.categorize(byDate(f, '2026-05-29'), 'Karte');
    expect(suggestions(f)).toEqual([]);
  });

  it('skips excluded fragments and manual categorizations a rule decides, with its category or another one', async () => {
    const f = await folder();
    await f.categorize(byDate(f, '2026-01-01'), 'Wohnen');
    await f.record([{ type: 'exclusion', field: 'mandatsreferenz', value: 'mref-1010101' }]);
    expect(f.state.exclusions.has(exclusionKey('mandatsreferenz', 'MREF-1010101'))).toBe(true);
    expect(suggestions(f)[0]).toMatchObject({ field: 'glaeubiger_id', value: 'DE876' });
    // The same category: "Manuell wie Regel"; another one: an exception. Neither is proposed.
    await f.setRule({ rule: 'r1', when: 'iban is "DE987"', category: 'Wohnen', comment: '', pos: 0 });
    expect(suggestions(f)).toEqual([]);
    await f.setRule({ rule: 'r1', when: 'iban is "DE987"', category: 'Miete', comment: '', pos: 0 });
    expect(suggestions(f)).toEqual([]);
  });

  it('covers every manual one of a category, one proposal per kind, the most covered first', async () => {
    const rows = [
      ...[0, 1, 2, 3].map((i) => row(i, 'Muster Markt', 'Einkauf Filiale 12')),
      ...[4, 5].map((i) => row(i, 'Bäckerei Korn', 'Kartenzahlung')),
      ...[6, 7, 8].map((i) => row(i, 'Stadtwerke Beispiel', `Abschlag ${i}`, { iban: 'DE00 11', gid: 'DE00ZZZ1', mref: 'MREF-0815' })),
      row(9, 'Lichtspiel Kino', 'Kinokarte'),
      row(10, 'Lichtspiel Kino', 'Kinokarte'),
      row(11, 'Lichtspiel Kino', 'Gutschein'),
    ];
    const f = await folder(csvOf(rows));
    for (const i of [0, 1, 2, 4, 5]) await f.categorize(byKr(f, i), 'Lebensmittel');
    for (const i of [6, 7, 8]) await f.categorize(byKr(f, i), 'Wohnen › Strom');
    for (const i of [9, 10]) await f.categorize(byKr(f, i), 'Freizeit › Kino');
    await f.categorize(byKr(f, 11), 'Geschenke');
    const got = suggestions(f).map((s) => [s.when, s.category, s.covered.length, s.adds.length]);
    expect(got).toEqual([
      ['zahlungspartei contains "Muster Markt"', 'Lebensmittel', 3, 1],
      ['mandatsreferenz is "MREF-0815"', 'Wohnen › Strom', 3, 0],
      // The party also paid the Gutschein, which is "Geschenke": the purpose word is proposed instead.
      ['verwendungszweck contains "Kinokarte"', 'Freizeit › Kino', 2, 0],
      ['zahlungspartei contains "Bäckerei Korn"', 'Lebensmittel', 2, 0],
    ]);
  });

  it('proposes only from as many manual ones of one category as Einstellungen says; ones without category do not count', async () => {
    const f = await folder(csvOf(Array.from({ length: 14 }, (_, i) => row(i, 'Muster Markt', 'Einkauf'))));
    for (let i = 0; i < 9; i++) await f.categorize(byKr(f, i), 'Lebensmittel');
    expect(suggestions(f, 10)).toEqual([]);
    expect(suggestions(f, 9)).toHaveLength(1);
    await f.categorize(byKr(f, 9), 'Lebensmittel');
    expect(suggestions(f, 10).map((s) => [s.when, s.covered.length, s.adds.length])).toEqual([['zahlungspartei contains "Muster Markt"', 10, 4]]);
  });

  it('reads the number typed in Einstellungen: empty is the default, only whole numbers from 1', () => {
    expect(['', ' ', '1', ' 25 ', '010'].map(parseSuggestMin)).toEqual([null, null, 1, 25, 10]);
    expect(['0', '-3', '2,5', 'zehn'].map(parseSuggestMin)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('proposes nothing into a closed Vorgang, where no rule may lead', async () => {
    const f = await folder();
    await f.categorize(byDate(f, '2026-01-01'), 'Urlaub › Teneriffa');
    await f.categorize(byDate(f, '2026-02-01'), 'Urlaub › Teneriffa');
    expect(suggestions(f)).toHaveLength(1);
    await f.record([{ type: 'categoryVorgang', category: 'Urlaub › Teneriffa', state: 'closed' }]);
    expect(suggestions(f)).toEqual([]);
  });

  it('says before "Übernehmen" what it does', async () => {
    const f = await folder();
    await f.categorize(byDate(f, '2026-01-01'), 'Wohnen');
    await f.categorize(byDate(f, '2026-02-01'), 'Wohnen');
    expect(adoptText(adoptEffect(suggestions(f)))).toBe('Übernehmen: 1 neue Regel am Ende. 2 manuell kategorisierte stehen danach unter „Manuell wie Regel“, 2 ohne Kategorie bekommen eine.');
    expect(adoptText({ rules: 2, covered: 1, adds: 0 })).toBe('Übernehmen: 2 neue Regeln am Ende. 1 manuell kategorisierter steht danach unter „Manuell wie Regel“.');
    expect(adoptText({ rules: 1, covered: 3, adds: 1 })).toBe('Übernehmen: 1 neue Regel am Ende. 3 manuell kategorisierte stehen danach unter „Manuell wie Regel“, 1 ohne Kategorie bekommt eine.');
  });

  it('stays quick on thousands of transactions and manual categorizations', async () => {
    const rows = Array.from({ length: 5300 }, (_, i) => row(i, `Laden ${i % 150}`, `Einkauf ${i} Kasse ${i % 7}`, i % 3 ? {} : { iban: `DE00 ${i % 40}`, mref: `MR-${i % 60}` }));
    const f = await folder(csvOf(rows));
    const ids = txs(f).map((t) => t.id);
    await f.record(ids.slice(0, 2500).map((tx, i) => ({ type: 'categorize' as const, tx, category: `Kategorie ${(i % 150) % 30}`, prev: null })));
    const t0 = performance.now();
    const list = suggestions(f);
    const ms = performance.now() - t0;
    expect(list.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(5000);
  });
});
