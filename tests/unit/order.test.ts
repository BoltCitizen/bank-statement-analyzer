import { describe, expect, it } from 'vitest';
import { moveTo } from '../../src/lib/order';
import { ruleMatches } from '../../src/lib/rules/search';
import { ruleNameSuggestion, toTokens } from '../../src/lib/rules/chips';

const list = ['a', 'b', 'c', 'd', 'e'];
const id = (s: string) => s;

describe('rule order', () => {
  it('moves rules as one block before or after another rule', () => {
    expect(moveTo(list, id, new Set(['d']), 'b', 'before')).toEqual(['a', 'd', 'b', 'c', 'e']);
    expect(moveTo(list, id, new Set(['d']), 'b', 'after')).toEqual(['a', 'b', 'd', 'c', 'e']);
    expect(moveTo(list, id, new Set(['a']), 'e', 'after')).toEqual(['b', 'c', 'd', 'e', 'a']);
    // Several keep their order among themselves, wherever they stood.
    expect(moveTo(list, id, new Set(['e', 'b']), 'a', 'before')).toEqual(['b', 'e', 'a', 'c', 'd']);
    expect(moveTo(list, id, new Set(['a', 'c']), 'd', 'after')).toEqual(['b', 'd', 'a', 'c', 'e']);
  });

  it('does nothing when the target is one of the moved rules or missing', () => {
    expect(moveTo(list, id, new Set(['b', 'c']), 'c', 'before')).toEqual(list);
    expect(moveTo(list, id, new Set(['b']), 'x', 'before')).toEqual(list);
  });
});

describe('rule search', () => {
  const r = { nr: 12, name: 'Søstrene Grene', condition: 'Empfänger*in enthält "Grene"', category: 'Haushalt · Deko', note: 'Kerzen' };
  it('finds every word in Name, condition, Kategorie or Kommentar, case and accents ignored', () => {
    expect(ruleMatches(r, '')).toBe(true);
    expect(ruleMatches(r, 'SØSTRENE')).toBe(true);
    expect(ruleMatches(r, 'empfanger')).toBe(true);
    expect(ruleMatches(r, 'deko grene')).toBe(true);
    expect(ruleMatches(r, 'KERZEN')).toBe(true);
    expect(ruleMatches(r, 'empfänger')).toBe(true);
    expect(ruleMatches(r, 'deko miete')).toBe(false);
  });
  it('finds a rule by its number', () => {
    expect(ruleMatches(r, '12')).toBe(true);
    expect(ruleMatches(r, ' 12 ')).toBe(true);
    expect(ruleMatches(r, '1')).toBe(false);
  });
});

describe('suggested Name of a saved rule', () => {
  // Synthetic: "Max Muster" is the account holder.
  const out = (payee: string, purpose = 'Einkauf') => ({ amountCents: -1500, payer: 'Max Muster', payee, purpose });
  it('is the one a new rule gets, from the transactions it matches', () => {
    expect(ruleNameSuggestion('verwendungszweck contains "Deko"', [out('Søstrene Grene'), out('Søstrene Grene')])).toBe('Søstrene Grene');
    expect(ruleNameSuggestion('zahlungsempfaenger contains "Grene"', [out('Grene Berlin'), out('Grene Hamburg')])).toBe('Grene');
  });
  it('else what its first text condition looks for, never the account holder', () => {
    expect(ruleNameSuggestion('betrag < 0 AND verwendungszweck contains "Miete"', [out('Haus GmbH'), out('Wohnen AG')])).toBe('Miete');
    expect(ruleNameSuggestion('zahlungspflichtiger is "Max Muster" AND verwendungszweck contains "Miete"', [out('Haus GmbH'), out('Wohnen AG')])).toBe('Miete');
    expect(ruleNameSuggestion('iban is "DE00 0000 0000 0000 0000 00"', [out('Haus GmbH'), out('Wohnen AG')])).toBeNull();
    expect(ruleNameSuggestion('NOT verwendungszweck contains "Miete"', [out('Haus GmbH'), out('Wohnen AG')])).toBeNull();
    expect(ruleNameSuggestion('verwendungszweck contains', [])).toBeNull();
  });
  // Vincent, 2026-12-11: a new rule from transactions with different parties (e.g. ones an older rule decides) had no
  // Name, while "Vorschlagen" of a saved rule with the same condition gave one.
  it('is the same for a new rule: from the condition as it is typed, after the group\'s Kriterium', () => {
    const when = toTokens('zahlungspflichtiger is "Max Muster" AND verwendungszweck contains "Miete" AND verwendungszweck contains "Wohnung 1"');
    expect(ruleNameSuggestion(when, [out('Haus GmbH'), out('Wohnen AG')])).toBe('Miete');
    expect(ruleNameSuggestion(when, [out('Haus GmbH'), out('Wohnen AG')], 'wohnung')).toBe('wohnung');
    expect(ruleNameSuggestion(when, [out('Haus GmbH'), out('Haus GmbH')], 'wohnung')).toBe('Haus GmbH');
    expect(ruleNameSuggestion(toTokens('iban is "DE00 0000 0000 0000 0000 00"'), [out('Haus GmbH'), out('Wohnen AG')], ' ')).toBeNull();
    expect(ruleNameSuggestion([], [])).toBeNull();
  });
});
