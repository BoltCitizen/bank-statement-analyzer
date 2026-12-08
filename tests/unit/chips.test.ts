import { describe, expect, it } from 'vitest';
import { check, condLabel, fuzzy, parseAmountInput, firstValue, suggest, suggestedName, toTokens, whenLabel, whenParts, type Token } from '../../src/lib/rules/chips';
import { normalizeCondition } from '../../src/lib/rules/parse';

const cond = (field: 'verwendungszweck' | 'betrag', op: string, ...values: string[]): Token =>
  ({ t: 'cond', c: { field, op, values } }) as Token;
const and: Token = { t: 'and' };
const or: Token = { t: 'or' };

describe('chip line', () => {
  it('round-trips stored conditions, alternatives as one chip', () => {
    for (const src of [
      'verwendungszweck contains "Contract" AND betrag < 0',
      'v c ("a" OR "b") AND NOT (b > 10 OR d >= 2026-01-01)',
      'v dnc ("a" OR "b")',
      'f exists OR (zp is "X" AND abs <= 2.5)',
    ]) {
      const canonical = normalizeCondition(src);
      expect(check(toTokens(canonical)).when).toBe(canonical);
    }
    const t = toTokens(normalizeCondition('v c ("Miete" OR "Strom" OR "Gas")'));
    expect(t).toHaveLength(1);
    expect(condLabel((t[0] as Extract<Token, { t: 'cond' }>).c)).toBe('Verwendungszweck enthält "Miete", "Strom" oder "Gas"');
  });

  it('writes amounts typed the German way with a dot decimal', () => {
    expect(check([cond('betrag', '<', '-2.200,20')]).when).toBe('betrag < -2200.2');
    expect(parseAmountInput('15')).toBe(15);
    expect(parseAmountInput('abc')).toBeNull();
  });

  it('marks open (grey) and wrong (red) tokens', () => {
    expect(check([]).message).toBe('Bedingung fehlt.');
    const open = check([cond('verwendungszweck', 'contains', 'x'), and]);
    expect(open.states).toEqual(['ok', 'open']);
    expect(open.when).toBeNull();
    expect(check([cond('verwendungszweck', 'contains')]).states).toEqual(['open']);
    const mixed = check([cond('verwendungszweck', 'contains', 'a'), and, cond('verwendungszweck', 'contains', 'b'), or, cond('betrag', '<', '0')]);
    expect(mixed.states).toEqual(['ok', 'ok', 'ok', 'bad', 'ok']);
    expect(mixed.message).toBe('UND und ODER auf einer Ebene: Klammern setzen.');
    expect(check([cond('verwendungszweck', 'contains', 'a'), cond('betrag', '<', '0')]).states).toEqual(['ok', 'bad']);
    expect(check([{ t: '(' }, cond('betrag', '<', '0')]).states).toEqual(['open', 'ok']);
    expect(check([cond('betrag', '<', '0'), { t: ')' }]).states).toEqual(['ok', 'bad']);
    expect(check([cond('betrag', '<', 'zehn')]).states).toEqual(['bad']);
  });

  it('suggests what fits at the cursor, also with letters missing', () => {
    expect(fuzzy('Verwendungszweck', 'vwz')).toBe(true);
    expect(suggest('', false).map((s) => s.label)).toEqual(['UND', 'ODER', ')']);
    expect(suggest('vwz', true)[0]!.label).toBe('Verwendungszweck …');
    expect(suggest('Miete', true).map((s) => s.label)).toContain('Verwendungszweck enthält "Miete"');
    expect(suggest('od', false)[0]!.label).toBe('ODER');
  });

  it('shows a whole condition as text', () => {
    expect(whenLabel('verwendungszweck contains "Contract" AND betrag < 0')).toBe('Verwendungszweck enthält "Contract" UND Betrag < 0');
    // Values are the highlighted parts (Vincent, 2026-12-07).
    expect(whenParts('verwendungszweck contains "Contract" AND NOT betrag < 0')).toEqual([
      { text: 'Verwendungszweck enthält ' },
      { text: '"Contract"', value: true },
      { text: ' UND NICHT Betrag < ' },
      { text: '0', value: true },
    ]);
  });
});

describe('suggested rule name', () => {
  it('is what the rule looks for in Empfänger*in, Zahlungspflichtige*r or Partei', () => {
    // Synthetic: "Max Muster" is the account holder; on an expense he is the Zahlungspflichtige*r, on income the Empfänger*in.
    const out = (payee: string) => ({ amountCents: -1500, payer: 'Max Muster', payee, purpose: 'Einkauf' });
    const inc = (payer: string) => ({ amountCents: 250000, payer, payee: 'Max Muster', purpose: 'Lohn' });
    const shop = [out('Søstrene Grene'), out('Søstrene Grene')];
    // Never the holder: the shared Name (other party) wins over a payer condition (Vincent, 2026-12-07).
    expect(suggestedName(toTokens('zahlungspflichtiger is "Max Muster" AND zahlungsempfaenger is "Søstrene Grene"'), shop)).toBe('Søstrene Grene');
    expect(suggestedName(toTokens('zahlungspflichtiger is "Max Muster"'), shop)).toBe('Søstrene Grene');
    // Names differ: expenses take what the Empfänger*in condition looks for, income the Zahlungspflichtige*r one.
    const shops = [out('Søstrene Grene Berlin'), out('Søstrene Grene Hamburg')];
    expect(suggestedName(toTokens('zahlungspflichtiger is "Max Muster" AND zahlungsempfaenger contains "Grene"'), shops)).toBe('Grene');
    expect(suggestedName(toTokens('zahlungspflichtiger is "Max Muster"'), shops)).toBeNull();
    const pay = [inc('Muster GmbH Lohn'), inc('Muster GmbH Bonus')];
    expect(suggestedName(toTokens('zahlungsempfaenger is "Max Muster" AND zahlungspflichtiger contains "Muster GmbH"'), pay)).toBe('Muster GmbH');
    // Mixed directions with different names: no guess.
    expect(suggestedName(toTokens('zahlungsempfaenger contains "Grene"'), [out('Grene A'), inc('Grene B')])).toBeNull();
    // A "Partei" condition names the other party in either direction.
    expect(suggestedName(toTokens('verwendungszweck contains "Abo" AND zahlungspartei contains ("Netflix" OR "Spotify")'), [])).toBe('Netflix / Spotify');
    expect(suggestedName(toTokens('NOT zahlungspartei is "Bank" AND zahlungsempfaenger contains "Rewe"'), [out('Rewe Markt 1'), out('Rewe Markt 2')])).toBe('Rewe');
    // A Partei condition on the account holder (a payment and its refund) is not the Name: the other party is (Vincent, 2026-12-08).
    const refund = { amountCents: 1500, payer: 'Zahldienst AG', payee: 'Max Muster', purpose: 'Erstattung' };
    const paid = { amountCents: -1500, payer: 'Max Muster', payee: 'Zahldienst AG', purpose: 'Einkauf' };
    expect(suggestedName(toTokens('zahlungspartei is "Max Muster" AND zahlungspartei is "Zahldienst AG"'), [paid, refund])).toBe('Zahldienst AG');
    expect(suggestedName(toTokens('verwendungszweck contains "Miete"'), [])).toBeNull();
    // The group's Kriterium as fallback: only its value.
    expect(firstValue('verwendungszweck contains "eutin"')).toBe('eutin');
  });
});
