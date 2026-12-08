import { describe, expect, it } from 'vitest';
import { crc32, statsSheet, toCsv, toOds, toXlsx, zip } from '../../src/lib/export';
import { computeStats, period } from '../../src/lib/stats';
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
    expect(sheet[5]).toEqual(['Kategorie', 'Ebene', 'Pfad', 'Summe', 'Ø/Monat', 'Umsätze']);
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
    const closed = statsSheet(stats, 'Nominal', () => false);
    expect(closed.slice(6).map((r) => r.slice(0, 4))).toEqual([
      ['Ohne Kategorie', '1', 'Ohne Kategorie', { euros: 3000 }],
      ['Ausgaben', '1', 'Ausgaben', { euros: -1210.49 }],
    ]);
    const some = statsSheet(stats, 'Nominal', (r) => r.path === 'Ausgaben');
    expect(some.slice(6).map((r) => r[2])).toEqual(['Ohne Kategorie', 'Ausgaben', 'Ausgaben · Wohnen', 'Ausgaben · Essen; Bio']);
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
