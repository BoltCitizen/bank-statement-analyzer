import { describe, expect, it } from 'vitest';
import { crc32, daysOf, exportName, statsSheet, toCsv, toOds, toXlsx, txSheet, zip } from '../../src/lib/export';
import { computeStats, period, type HideVorgaenge } from '../../src/lib/stats';
import type { Effective } from '../../src/lib/rules/apply';
import type { Transaction } from '../../src/lib/transactions';
import { COLUMN, type RowContext } from '../../src/lib/table';
import { dates } from '../../src/lib/dates.svelte';

const tx = (id: string, date: string, cents: number): Transaction =>
  ({ id, date, amountCents: cents, keys: [], payer: '', payee: id, purpose: '', pending: false, row: {}, uids: [], files: [] }) as unknown as Transaction;
const T = [tx('a', '2026-01-05', -120050), tx('b', '2026-01-06', -999), tx('c', '2026-01-07', 300000)];
const eff = new Map<string, Effective>([
  ['a', { category: 'Ausgaben › Wohnen' }],
  ['b', { category: 'Ausgaben › Essen; Bio' }],
]);

describe('export', () => {
  it('names a file by the day of the export, what it holds and the days of its data, year first (Vincent, 2027-01-01)', () => {
    expect(exportName('Auswertung', { from: '2026-01-01', to: '2026-12-31' }, '2027-01-01')).toBe('2027-01-01 · Auswertung · 2026-01-01 bis 2026-12-31');
    // Whatever the order of the list, and only characters Chrome takes.
    expect(exportName('Umsätze Ausgaben › Essen; Bio', daysOf([T[1]!, T[2]!, T[0]!]), '2027-01-01')).toBe('2027-01-01 · Umsätze Ausgaben Essen Bio · 2026-01-05 bis 2026-01-07');
    expect(daysOf([])).toBeNull();
  });

  it('lists the whole tree with level and path', () => {
    const sheet = statsSheet(computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31'), 'Nominal');
    expect(sheet[0]).toEqual(['Zeitraum', '2026']);
    expect(sheet.map((r) => r[0])).not.toContain('Saldo'); // Vincent, 2026-12-08
    expect(sheet[5]).toEqual(['Kategorie', 'Ebene', 'Pfad', 'Summe', '% Oberkategorie', '% Einnahmen', 'Ø/Monat', 'Umsätze', 'Unterste Ebene']);
    expect(sheet.slice(6).map((r) => r.slice(0, 3))).toEqual([
      ['Ausgaben', '1', 'Ausgaben'],
      ['Essen; Bio', '2', 'Ausgaben › Essen; Bio'],
      ['Wohnen', '2', 'Ausgaben › Wohnen'],
      ['Ohne Kategorie', '1', 'Ohne Kategorie'],
      ['Einnahmen', '2', 'Ohne Kategorie › Einnahmen'],
    ]);
  });

  it('has both shares beside the sum, as percent cells; empty for a top category (Vincent, 2027-01-02)', () => {
    const sheet = statsSheet(computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31'), 'Nominal');
    expect(sheet.slice(6, 9).map((r) => r.slice(3, 6))).toEqual([
      [{ euros: -1210.49 }, '', { percent: -40.3 }],
      [{ euros: -9.99 }, { percent: -0.8 }, { percent: -0.3 }],
      [{ euros: -1200.5 }, { percent: -99.2 }, { percent: -40 }],
    ]);
    expect(toCsv(sheet)).toContain(';-1200,50;-99,2 %;-40,0 %;');
    const text = (b: Uint8Array) => new TextDecoder().decode(b);
    expect(text(toXlsx(sheet))).toContain('s="3"><v>-0.992</v>');
    expect(text(toOds(sheet))).toContain('office:value-type="percentage" office:value="-0.992"><text:p>-99,2 %</text:p>');
  });

  it('leaves out the sub-categories of a closed category (Vincent, 2026-12-08: what is shown)', () => {
    const stats = computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31');
    const closed = statsSheet(stats, 'Nominal', { open: () => false });
    expect(closed.slice(6).map((r) => r.slice(0, 4))).toEqual([
      ['Ausgaben', '1', 'Ausgaben', { euros: -1210.49 }],
      ['Ohne Kategorie', '1', 'Ohne Kategorie', { euros: 3000 }],
    ]);
    const some = statsSheet(stats, 'Nominal', { open: (r) => r.path === 'Ausgaben' });
    expect(some.slice(6).map((r) => r[2])).toEqual(['Ausgaben', 'Ausgaben › Essen; Bio', 'Ausgaben › Wohnen', 'Ohne Kategorie']);
  });

  it('marks every row whether it is a leaf, a closed category with sub-categories too (Vincent, 2026-12-11)', () => {
    const stats = computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31');
    const all = statsSheet(stats, 'Nominal');
    expect(all.slice(6).map((r) => [r[2], r.at(-1)])).toEqual([
      ['Ausgaben', { bool: false }],
      ['Ausgaben › Essen; Bio', { bool: true }],
      ['Ausgaben › Wohnen', { bool: true }],
      ['Ohne Kategorie', { bool: false }],
      ['Ohne Kategorie › Einnahmen', { bool: true }],
    ]);
    const closed = statsSheet(stats, 'Nominal', { open: () => false });
    expect(closed.slice(6).map((r) => r.at(-1))).toEqual([{ bool: false }, { bool: false }]);
  });

  it('"Nur unterste Ebene" exports only the leaves, whatever is open, and they add up (Vincent, 2026-12-11)', () => {
    // Mixed depths: Wohnen has sub-categories and bookings of its own, Essen has none. In the tree's order.
    const T2 = [...T, tx('d', '2026-01-08', -50000), tx('e', '2026-01-09', -7000)];
    const eff2 = new Map<string, Effective>([...eff, ['d', { category: 'Ausgaben › Wohnen › Miete' }], ['e', { category: 'Ausgaben › Wohnen › Strom' }]]);
    const stats = computeStats(T2, eff2, period('year', '2026-01-01'), '2026-12-31');
    const sheet = statsSheet(stats, 'Nominal', { open: () => false, leaves: true });
    expect(sheet.slice(0, 7)).toEqual([
      ['Zeitraum', '2026'],
      ['Beträge', 'Nominal'],
      ['Kategorien', 'Nur unterste Ebene'],
      ['Einnahmen', { euros: 3000 }],
      ['Ausgaben', { euros: -1780.49 }],
      [],
      ['Kategorie', 'Ebene', 'Pfad', 'Summe', '% Oberkategorie', '% Einnahmen', 'Ø/Monat', 'Umsätze', 'Unterste Ebene'],
    ]);
    const rows = sheet.slice(7);
    expect(rows.map((r) => [r[2], r[1], r.at(-1)])).toEqual([
      ['Ausgaben › Essen; Bio', '2', { bool: true }],
      ['Ausgaben › Wohnen › Miete', '3', { bool: true }],
      ['Ausgaben › Wohnen › Strom', '3', { bool: true }],
      ['Ausgaben › Wohnen › Ohne Unterkategorie', '3', { bool: true }],
      ['Ohne Kategorie › Einnahmen', '2', { bool: true }],
    ]);
    const sum = rows.reduce((s, r) => s + Math.round((r[3] as { euros: number }).euros * 100), 0);
    expect(sum).toBe(stats.income + stats.expense);
  });

  it('"Nur unterste Ebene": a shown Vorgang is a leaf, a hidden one counts into its Oberkategorie (Vincent, 2026-12-11)', () => {
    const T3 = [tx('u', '2026-02-01', -10000), tx('t', '2026-02-02', -40000)];
    const eff3 = new Map<string, Effective>([
      ['u', { category: 'Ausgaben › Urlaub' }],
      ['t', { category: 'Ausgaben › Urlaub › Teneriffa' }],
    ]);
    const leafPaths = (hide?: HideVorgaenge) =>
      statsSheet(computeStats(T3, eff3, period('year', '2026-01-01'), '2026-12-31', undefined, undefined, hide), 'Nominal', { leaves: true })
        .slice(7)
        .map((r) => [r[2], r[3]]);
    // Shown: the Vorgang is a leaf, and Urlaub's own booking stands beside it as "Ohne Unterkategorie".
    expect(leafPaths()).toEqual([
      ['Ausgaben › Urlaub › Teneriffa', { euros: -400 }],
      ['Ausgaben › Urlaub › Ohne Unterkategorie', { euros: -100 }],
    ]);
    // Hidden by "Vorgänge": it counts into Urlaub, which then has nothing below and is the leaf.
    const hide: HideVorgaenge = { level: (c) => (c.startsWith('Ausgaben › Urlaub › Teneriffa') ? 'Ausgaben › Urlaub › Teneriffa' : null), kind: 'closed' };
    expect(leafPaths(hide)).toEqual([['Ausgaben › Urlaub', { euros: -500 }]]);
  });

  it('"Nur unterste Ebene" with a flat list takes the rows without any below (Nur Vorgänge)', () => {
    const stats = computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31');
    const sheet = statsSheet(stats, 'Nominal', { flat: true, leaves: true });
    // The top rows have sub-categories, so none of them is a leaf, and a flat list does not walk into them.
    expect(sheet.slice(7)).toEqual([]);
    const flat = statsSheet({ ...stats, rows: stats.rows.flatMap((r) => r.children) }, 'Nominal', { flat: true, leaves: true });
    expect(flat.slice(7).map((r) => r[2])).toEqual(['Ausgaben › Essen; Bio', 'Ausgaben › Wohnen', 'Ohne Kategorie › Einnahmen']);
  });

  it('truth values: TRUE/FALSE in the CSV, boolean cells in ODS and XLSX', () => {
    const sheet = [['Miete', { bool: true }, { bool: false }]];
    expect(toCsv(sheet)).toBe('\uFEFFMiete;TRUE;FALSE\r\n');
    const ods = new TextDecoder().decode(toOds(sheet));
    expect(ods).toContain('office:value-type="boolean" office:boolean-value="true"');
    expect(ods).toContain('office:boolean-value="false"');
    expect(ods).toContain('<number:boolean-style style:name="N2"><number:boolean/></number:boolean-style>');
    const xlsx = new TextDecoder().decode(toXlsx(sheet));
    expect(xlsx).toContain('<c r="B1" t="b"><v>1</v></c><c r="C1" t="b"><v>0</v></c>');
  });

  it('CSV uses semicolons, decimal commas and quotes where needed', () => {
    const csv = toCsv([['Essen; Bio', { euros: -1200.5 }], ['Sag "Hallo"', { euros: 3 }]]);
    expect(csv).toBe('﻿"Essen; Bio";-1200,50\r\n"Sag ""Hallo""";3,00\r\n');
  });

  it('zips with correct checksums', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const z = zip([{ name: 'a.txt', text: 'abc' }]);
    expect([...z.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(new DataView(z.buffer).getUint32(14, true)).toBe(crc32(new TextEncoder().encode('abc')));
  });

  it('ODS starts with its stored mimetype, XLSX holds the numbers', () => {
    const sheet = [['Wohnen & Co', { euros: -1200.5 }]];
    const ods = new TextDecoder().decode(toOds(sheet));
    expect(ods.slice(30, 38)).toBe('mimetype');
    expect(ods).toContain('application/vnd.oasis.opendocument.spreadsheet');
    expect(ods).toContain('office:value="-1200.5"');
    expect(ods).toContain('Wohnen &amp; Co');
    const xlsx = new TextDecoder().decode(toXlsx(sheet));
    expect(xlsx).toContain('<c r="B1" s="1"><v>-1200.5</v></c>');
  });

  it("a category's bookings: the list's rows, order and columns, with what narrows them named above (Vincent, 2026-12-27)", () => {
    const ctx = { category: () => 'Ausgaben › Wohnen', rule: () => '', comment: () => '', checked: () => 'Ja', notes: (t: Transaction) => (t.id === 'a' ? [{ source: 'own', text: 'Notiz' }, { source: 'followUp', text: 'Fehlt', due: '2026-02-01' }] : []) } as RowContext;
    const columns = (['checked', 'date', 'amount', 'category', 'comment'] as const).map((k) => COLUMN.get(k)!);
    const filters = [{ def: COLUMN.get('date')!, filter: { kind: 'date', from: '2026-01-01', to: null } as const }];
    const sheet = txSheet('Ausgaben › Wohnen', { rows: [T[1]!, T[0]!], columns, filters, search: 'miete' }, ctx);
    expect(sheet).toEqual([
      ['Kategorie', 'Ausgaben › Wohnen'],
      ['Filter', 'Datum: ab 01.01.2026'],
      ['Suche', 'miete'],
      ['Umsätze', '2'],
      ['Summe', { euros: -1210.49 }],
      [],
      ['Geprüft', 'Datum', 'Betrag', 'Kategorie', 'Kommentar'],
      ['Ja', { date: '2026-01-06' }, { euros: -9.99 }, 'Ausgaben › Wohnen', ''],
      ['Ja', { date: '2026-01-05' }, { euros: -1200.5 }, 'Ausgaben › Wohnen', 'Notiz\n01.02.2026 · Fehlt'],
    ]);
    // Nothing narrows it: nothing said.
    expect(txSheet('A', { rows: [], columns, filters: [], search: '' }, ctx).slice(0, 2)).toEqual([['Kategorie', 'A'], ['Umsätze', '0']]);
  });

  it('dates: as the app shows them in the CSV, real dates in ODS and XLSX', () => {
    const sheet = [[{ date: '2026-03-05' }]];
    const read = (b: Uint8Array) => new TextDecoder().decode(b);
    expect(toCsv(sheet)).toBe('\uFEFF05.03.2026\r\n');
    expect(read(toXlsx(sheet, 'Umsätze'))).toContain('<c r="A1" s="2"><v>46086</v></c>');
    expect(read(toXlsx(sheet, 'Umsätze'))).toContain('<sheet name="Umsätze"');
    expect(read(toXlsx(sheet))).toContain('formatCode="dd\\.mm\\.yyyy"');
    expect(read(toOds(sheet))).toContain('office:date-value="2026-03-05"');
    dates.yearFirst = true;
    try {
      expect(toCsv(sheet)).toBe('\uFEFF2026-03-05\r\n');
      expect(read(toXlsx(sheet))).toContain('formatCode="yyyy\\-mm\\-dd"');
    } finally {
      dates.yearFirst = false;
    }
  });

  it('bank text is never a formula in the CSV and never breaks the XML', () => {
    expect(toCsv([['=1+1', '-', { euros: -1 }]])).toBe("\uFEFF'=1+1;-;-1,00\r\n");
    expect(new TextDecoder().decode(toXlsx([['a\u0002b']]))).toContain('>ab</t>');
  });
});
