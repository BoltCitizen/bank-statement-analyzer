import { describe, expect, it } from 'vitest';
import { crc32, statsSheet, toCsv, toOds, toXlsx, zip } from '../../src/lib/export';
import { computeStats, period, type HideVorgaenge } from '../../src/lib/stats';
import type { Effective } from '../../src/lib/rules/apply';
import type { Transaction } from '../../src/lib/transactions';

const tx = (id: string, date: string, cents: number): Transaction =>
  ({ id, date, amountCents: cents, keys: [], payer: '', payee: id, purpose: '', pending: false, row: {}, uids: [], files: [] }) as unknown as Transaction;
const T = [tx('a', '2026-01-05', -120050), tx('b', '2026-01-06', -999), tx('c', '2026-01-07', 300000)];
const eff = new Map<string, Effective>([
  ['a', { category: 'Ausgaben · Wohnen' }],
  ['b', { category: 'Ausgaben · Essen; Bio' }],
]);

describe('export', () => {
  it('lists the whole tree with level and path', () => {
    const sheet = statsSheet(computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31'), 'Nominal');
    expect(sheet[0]).toEqual(['Zeitraum', '2026']);
    expect(sheet.map((r) => r[0])).not.toContain('Saldo'); // Vincent, 2026-12-08
    expect(sheet[5]).toEqual(['Kategorie', 'Ebene', 'Pfad', 'Summe', 'Ø/Monat', 'Umsätze', 'Unterste Ebene']);
    expect(sheet.slice(6).map((r) => r.slice(0, 3))).toEqual([
      ['Ohne Kategorie', '1', 'Ohne Kategorie'],
      ['Einnahmen', '2', 'Ohne Kategorie · Einnahmen'],
      ['Ausgaben', '1', 'Ausgaben'],
      ['Wohnen', '2', 'Ausgaben · Wohnen'],
      ['Essen; Bio', '2', 'Ausgaben · Essen; Bio'],
    ]);
  });

  it('leaves out the sub-categories of a closed category (Vincent, 2026-12-08: what is shown)', () => {
    const stats = computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31');
    const closed = statsSheet(stats, 'Nominal', { open: () => false });
    expect(closed.slice(6).map((r) => r.slice(0, 4))).toEqual([
      ['Ohne Kategorie', '1', 'Ohne Kategorie', { euros: 3000 }],
      ['Ausgaben', '1', 'Ausgaben', { euros: -1210.49 }],
    ]);
    const some = statsSheet(stats, 'Nominal', { open: (r) => r.path === 'Ausgaben' });
    expect(some.slice(6).map((r) => r[2])).toEqual(['Ohne Kategorie', 'Ausgaben', 'Ausgaben · Wohnen', 'Ausgaben · Essen; Bio']);
  });

  it('marks every row whether it is a leaf, a closed category with sub-categories too (Vincent, 2026-12-11)', () => {
    const stats = computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31');
    const all = statsSheet(stats, 'Nominal');
    expect(all.slice(6).map((r) => [r[2], r.at(-1)])).toEqual([
      ['Ohne Kategorie', { bool: false }],
      ['Ohne Kategorie · Einnahmen', { bool: true }],
      ['Ausgaben', { bool: false }],
      ['Ausgaben · Wohnen', { bool: true }],
      ['Ausgaben · Essen; Bio', { bool: true }],
    ]);
    const closed = statsSheet(stats, 'Nominal', { open: () => false });
    expect(closed.slice(6).map((r) => r.at(-1))).toEqual([{ bool: false }, { bool: false }]);
  });

  it('"Nur unterste Ebene" exports only the leaves, whatever is open, and they add up (Vincent, 2026-12-11)', () => {
    // Mixed depths: Wohnen has sub-categories and bookings of its own, Essen has none. In the tree's order.
    const T2 = [...T, tx('d', '2026-01-08', -50000), tx('e', '2026-01-09', -7000)];
    const eff2 = new Map<string, Effective>([...eff, ['d', { category: 'Ausgaben · Wohnen · Miete' }], ['e', { category: 'Ausgaben · Wohnen · Strom' }]]);
    const stats = computeStats(T2, eff2, period('year', '2026-01-01'), '2026-12-31');
    const sheet = statsSheet(stats, 'Nominal', { open: () => false, leaves: true });
    expect(sheet.slice(0, 7)).toEqual([
      ['Zeitraum', '2026'],
      ['Beträge', 'Nominal'],
      ['Kategorien', 'Nur unterste Ebene'],
      ['Einnahmen', { euros: 3000 }],
      ['Ausgaben', { euros: -1780.49 }],
      [],
      ['Kategorie', 'Ebene', 'Pfad', 'Summe', 'Ø/Monat', 'Umsätze', 'Unterste Ebene'],
    ]);
    const rows = sheet.slice(7);
    expect(rows.map((r) => [r[2], r[1], r.at(-1)])).toEqual([
      ['Ohne Kategorie · Einnahmen', '2', { bool: true }],
      ['Ausgaben · Wohnen · Ohne Unterkategorie', '3', { bool: true }],
      ['Ausgaben · Wohnen · Miete', '3', { bool: true }],
      ['Ausgaben · Wohnen · Strom', '3', { bool: true }],
      ['Ausgaben · Essen; Bio', '2', { bool: true }],
    ]);
    const sum = rows.reduce((s, r) => s + Math.round((r[3] as { euros: number }).euros * 100), 0);
    expect(sum).toBe(stats.income + stats.expense);
  });

  it('"Nur unterste Ebene": a shown Vorgang is a leaf, a hidden one counts into its Oberkategorie (Vincent, 2026-12-11)', () => {
    const T3 = [tx('u', '2026-02-01', -10000), tx('t', '2026-02-02', -40000)];
    const eff3 = new Map<string, Effective>([
      ['u', { category: 'Ausgaben · Urlaub' }],
      ['t', { category: 'Ausgaben · Urlaub · Teneriffa' }],
    ]);
    const leafPaths = (hide?: HideVorgaenge) =>
      statsSheet(computeStats(T3, eff3, period('year', '2026-01-01'), '2026-12-31', undefined, undefined, hide), 'Nominal', { leaves: true })
        .slice(7)
        .map((r) => [r[2], r[3]]);
    // Shown: the Vorgang is a leaf, and Urlaub's own booking stands beside it as "Ohne Unterkategorie".
    expect(leafPaths()).toEqual([
      ['Ausgaben · Urlaub · Teneriffa', { euros: -400 }],
      ['Ausgaben · Urlaub · Ohne Unterkategorie', { euros: -100 }],
    ]);
    // Hidden by "Vorgänge": it counts into Urlaub, which then has nothing below and is the leaf.
    const hide: HideVorgaenge = { level: (c) => (c.startsWith('Ausgaben · Urlaub · Teneriffa') ? 'Ausgaben · Urlaub · Teneriffa' : null), kind: 'closed' };
    expect(leafPaths(hide)).toEqual([['Ausgaben · Urlaub', { euros: -500 }]]);
  });

  it('"Nur unterste Ebene" with a flat list takes the rows without any below (Nur Vorgänge)', () => {
    const stats = computeStats(T, eff, period('year', '2026-01-01'), '2026-12-31');
    const sheet = statsSheet(stats, 'Nominal', { flat: true, leaves: true });
    // The top rows have sub-categories, so none of them is a leaf, and a flat list does not walk into them.
    expect(sheet.slice(7)).toEqual([]);
    const flat = statsSheet({ ...stats, rows: stats.rows.flatMap((r) => r.children) }, 'Nominal', { flat: true, leaves: true });
    expect(flat.slice(7).map((r) => r[2])).toEqual(['Ohne Kategorie · Einnahmen', 'Ausgaben · Wohnen', 'Ausgaben · Essen; Bio']);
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
});
