import { afterEach, describe, expect, it } from 'vitest';
import { dates } from '../../src/lib/dates.svelte';
import type { NotePart, RowContext } from '../../src/lib/table';
import type { Transaction } from '../../src/lib/transactions';
import { searchMatches, searchText, searchWords } from '../../src/lib/txsearch';

// The search over all fields of a transaction list (Vincent, 2026-12-26).
const ctx = (cat = '', rule = '', notes: NotePart[] = []): RowContext => ({ category: () => cat, rule: () => rule, comment: () => notes.map((n) => n.text).join('\n'), notes: () => notes, checked: () => 'Ja' });
const tx = {
  id: 't1',
  date: '2026-12-16',
  amountCents: -123450,
  purpose: 'Flug nach Málaga',
  row: { 'Zahlungsempfänger*in': 'Reisebüro Muster', 'Zahlungspflichtige*r': 'Kim Muster', Umsatztyp: 'Ausgang', Status: 'Gebucht', IBAN: 'DE00000000001234', Wertstellung: '17.12.26', Kundenreferenz: 'KR-77' },
} as unknown as Transaction;
const finds = (q: string, c = ctx()) => searchMatches(searchText(tx, c), searchWords(q));

afterEach(() => void (dates.yearFirst = false));

describe('searchText', () => {
  it('finds a date as it shows: year first only while dates show so (Vincent, 2026-12-27)', () => {
    expect(finds('2026-12-16')).toBe(false);
    dates.yearFirst = true;
    expect(finds('2026-12-16')).toBe(true);
    expect(finds('2026-12-17')).toBe(true); // Wertstellung
    expect(finds('16.12.2026')).toBe(true);
  });
  it('finds a word in any field, hidden columns included', () => {
    for (const q of ['flug', 'Kim', '00001234', 'kr-77', 'gebucht']) expect(finds(q), q).toBe(true);
    expect(finds('iberia')).toBe(false);
    expect(finds('iberia', ctx('Reisen › Iberia'))).toBe(true);
    expect(finds('iberia', ctx('', 'Iberia-Regel'))).toBe(true);
    expect(finds('iberia', ctx('', '', [{ source: 'followUp', text: 'Iberia fragen', due: '2027-01-05' }]))).toBe(true);
    expect(finds('05.01.2027', ctx('', '', [{ source: 'followUp', text: 'x', due: '2027-01-05' }]))).toBe(true);
  });
  it('needs every word, each in any field; case and accents are ignored', () => {
    expect(finds('MALAGA reiseburo')).toBe(true);
    expect(finds('malaga iberia')).toBe(false);
    expect(finds('  ')).toBe(true);
  });
  it('finds amounts and dates as shown and as typed', () => {
    for (const q of ['1.234,50', '1234,50', '-1234,5', '−1.234,50', '16.12.2026', '16.12.26', '16.12.', '17.12.2026']) expect(finds(q), q).toBe(true);
  });
  it('leaves out the fixed marks of Geprüft and Art', () => {
    expect(finds('ja')).toBe(false);
    expect(finds('bank')).toBe(false);
  });
});
