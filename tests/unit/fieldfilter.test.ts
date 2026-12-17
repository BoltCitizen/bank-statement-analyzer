import { describe, expect, it } from 'vitest';
import { COLUMN, fieldFilter, type NotePart, type RowContext } from '../../src/lib/table';
import type { Transaction } from '../../src/lib/transactions';

// "Filtern nach …" (Vincent, 2026-12-17): the column's filter filled in from one transaction's field.
const ctx = (cat = '', notes: NotePart[] = []): RowContext => ({ category: () => cat, rule: () => '', comment: () => notes.map((n) => n.text).join('\n'), notes: () => notes, checked: () => 'Nein' });
const tx = { id: 't1', date: '2026-12-16', amountCents: -1250, purpose: 'Einkauf 0', row: { 'Gläubiger-ID': '', 'Zahlungsempfänger*in': 'Frischmarkt Heide', 'Zahlungspflichtige*r': 'Kim Muster', Umsatztyp: 'Ausgang' } } as unknown as Transaction;
const def = (k: Parameters<typeof COLUMN.get>[0]) => COLUMN.get(k)!;

describe('fieldFilter', () => {
  it('fills text, amount, date and choice from the value', () => {
    expect(fieldFilter(def('purpose'), tx, ctx())).toEqual({ kind: 'text', text: 'Einkauf 0' });
    expect(fieldFilter(def('amount'), tx, ctx())).toEqual({ kind: 'amount', abs: false, min: -1250, max: -1250 });
    expect(fieldFilter(def('date'), tx, ctx())).toEqual({ kind: 'date', from: '2026-12-16', to: '2026-12-16' });
    expect(fieldFilter(def('category'), tx, ctx('Ausgaben › Lebensmittel'))).toEqual({ kind: 'choice', values: ['Ausgaben › Lebensmittel'], none: false });
  });
  it('takes an empty choice as "Ohne" and has nothing for an empty text', () => {
    expect(fieldFilter(def('category'), tx, ctx())).toEqual({ kind: 'choice', values: [], none: true });
    expect(fieldFilter(def('gid'), tx, ctx())).toBeNull();
  });
  it('ticks the notes of Kommentar, only the asked sources from the details', () => {
    const notes: NotePart[] = [{ source: 'own', text: 'Mit Anna' }, { source: 'followUp', text: 'Beleg fehlt' }];
    expect(fieldFilter(def('comment'), tx, ctx('', notes))).toEqual({ kind: 'text', text: '', values: ['Mit Anna', 'Beleg fehlt'] });
    expect(fieldFilter(def('comment'), tx, ctx('', notes), ['followUp'])).toEqual({ kind: 'text', text: '', sources: ['followUp'], values: ['Beleg fehlt'] });
    expect(fieldFilter(def('comment'), tx, ctx())).toEqual({ kind: 'text', text: '', without: ['own', 'rule', 'followUp'] });
  });
});
