import { describe, expect, it } from 'vitest';
import { canonicalCategory, canonicalName, categoryKey, legacyNormalizeCategory, nameKey, normalizeCategory, normalizeName, pythonCategory } from '../../src/lib/names';

describe('normalizeName (Vincent, 2026-12-08: case and spaces as typed)', () => {
  it.each([
    ['lebensmittel', 'Lebensmittel'],
    ['BVE', 'BVE'],
    ['Sport & Gesundheit', 'Sport & Gesundheit'],
    ['  sport  &   Gesundheit ', 'Sport & Gesundheit'],
    ['ÖPNV abo', 'ÖPNV abo'],
    ['KH-Salat', 'KH-Salat'],
    ['straße', 'Straße'],
  ])('%s → %s', (input, out) => expect(normalizeName(input)).toBe(out));

  it('compares ignoring case', () => expect(nameKey('ÖPNV-ABO')).toBe(nameKey('öpnv abo')));
  it('a space, a hyphen and an underscore compare the same', () => {
    expect(nameKey('Sport & Gesundheit')).toBe(nameKey('Sport-&-Gesundheit'));
    expect(nameKey('kh_salat')).toBe(nameKey('KH-Salat'));
    expect(nameKey('Sport')).not.toBe(nameKey('Sportgesundheit'));
  });

  it('takes the spelling of an existing name', () => expect(canonicalName('öpnv abo', ['Lebensmittel', 'ÖPNV-Abo'])).toBe('ÖPNV-Abo'));
});

describe('categories', () => {
  it('tidies every level', () => expect(normalizeCategory('ausgaben ›  Sport  &  Gesundheit')).toBe('Ausgaben › Sport & Gesundheit'));
  it('keeps the spelling of an existing one', () => expect(canonicalCategory('AUSGABEN›bve', ['Ausgaben › BVE'])).toBe('Ausgaben › BVE'));
  it('the old hyphenated spelling is the same category', () =>
    expect(categoryKey('Freizeit › Sport & Gesundheit')).toBe(categoryKey('Freizeit › Sport-&-Gesundheit')));
  it('drops empty levels', () => expect(normalizeCategory(' › Miete › ')).toBe('Miete'));
});

describe('"›" between the levels (Vincent, 2026-12-16)', () => {
  it('a Name may hold "." and "·"', () => expect(normalizeCategory('Ausgaben › dr. Muster · Praxis')).toBe('Ausgaben › Dr. Muster · Praxis'));
  it('the Python app\'s "·" becomes "›"', () => expect(pythonCategory('Expenses ·  Card purchase')).toBe('Expenses › Card purchase'));
});

describe('legacyNormalizeCategory (log format 1, never changes)', () => {
  it.each([
    ['ausgaben ·  öpnv abo', 'Ausgaben · Öpnv-Abo'],
    ['kh_salat', 'Kh-Salat'],
    ['  auto -  versicherung ', 'Auto-Versicherung'],
    ['Freizeit · Sport & Gesundheit', 'Freizeit · Sport-&-Gesundheit'],
    ['BVE', 'Bve'],
    ['Expenses · Card purchase', 'Expenses · Card-Purchase'],
  ])('%s → %s', (input, out) => expect(legacyNormalizeCategory(input)).toBe(out));
});
