import { describe, expect, it } from 'vitest';
import { canonicalName, nameKey, normalizeName } from '../../src/lib/names';

describe('normalizeName', () => {
  it.each([
    ['lebensmittel', 'Lebensmittel'],
    ['ÖPNV abo', 'Öpnv-Abo'],
    ['kh_salat', 'Kh-Salat'],
    ['  auto -  versicherung ', 'Auto-Versicherung'],
    ['straße', 'Straße'],
  ])('%s → %s', (input, out) => expect(normalizeName(input)).toBe(out));

  it('compares ignoring case', () => expect(nameKey('ÖPNV-ABO')).toBe(nameKey('öpnv abo')));

  it('takes the spelling of an existing name', () =>
    expect(canonicalName('öpnv abo', ['Lebensmittel', 'Öpnv-Abo'])).toBe('Öpnv-Abo'));
});

import { canonicalCategory, normalizeCategory } from '../../src/lib/names';

describe('categories', () => {
  it('normalizes every level', () => expect(normalizeCategory('ausgaben ·  öpnv abo')).toBe('Ausgaben · Öpnv-Abo'));
  it('keeps the spelling of an existing one', () =>
    expect(canonicalCategory('AUSGABEN·öpnv-abo', ['Ausgaben · Öpnv-Abo'])).toBe('Ausgaben · Öpnv-Abo'));
  it('drops empty levels', () => expect(normalizeCategory(' · Miete · ')).toBe('Miete'));
});
