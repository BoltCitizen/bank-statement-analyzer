import { describe, expect, it } from 'vitest';
import { ignoreKey } from '../../src/lib/group';
import { exclusionKey } from '../../src/lib/suggest';
import { whenLabel } from '../../src/lib/rules/chips';
import { neverGroupItems, neverMatches, neverSuggestItems } from '../../src/lib/never';

const ignored = (...rows: [string, string][]) => new Map(rows.map(([column, value]) => [ignoreKey(column, value), { column, value }]));
const labels = (items: { when: string }[]) => items.map((it) => whenLabel(it.when));

describe('"Nie gruppieren" and "Nie vorschlagen" on their own pages (Vincent, 2026-12-11)', () => {
  it('"Nie gruppieren" lists in the order of "Gruppieren nach", then by text; columns the app has no groups for are left out', () => {
    const items = neverGroupItems(
      ignored(['IBAN', 'DE987'], ['Verwendungszweck', 'visa'], ['Zahlungspflichtige*r', 'usher'], ['Verwendungszweck', 'Abschluss'], ['Betrag (€)', '12']),
    );
    expect(labels(items)).toEqual(['Zahlungspflichtige*r enthält "usher"', 'Verwendungszweck enthält "Abschluss"', 'Verwendungszweck enthält "visa"', 'IBAN ist "DE987"']);
    expect(items[0]!.key).toBe(ignoreKey('Zahlungspflichtige*r', 'usher'));
  });

  it('"Nie vorschlagen" lists in the order proposals use the fields, then by text, each as the condition it kept out', () => {
    const items = neverSuggestItems([exclusionKey('verwendungszweck', 'miete'), exclusionKey('iban', 'DE111'), exclusionKey('verwendungszweck', 'beitrag'), exclusionKey('mandatsreferenz', 'MREF-1')]);
    expect(labels(items)).toEqual(['Mandatsreferenz ist "mref-1"', 'IBAN ist "de111"', 'Verwendungszweck enthält "beitrag"', 'Verwendungszweck enthält "miete"']);
  });

  it('the search finds every word of the query in the Kriterium as shown, case and accents ignored', () => {
    const [it1] = neverGroupItems(ignored(['Zahlungsempfänger*in', 'Café']));
    expect(neverMatches(it1!, '')).toBe(true);
    expect(neverMatches(it1!, 'cafe')).toBe(true);
    expect(neverMatches(it1!, 'EMPFÄNGER cafe')).toBe(true);
    expect(neverMatches(it1!, 'cafe iban')).toBe(false);
  });
});
