// Ported from the Python app's tests/test_rule_parser.py, so migrated rules mean exactly the same.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evaluate, type RuleInput } from '../../src/lib/rules/evaluate';
import { normalizeCondition, parseCondition, RuleSyntaxError } from '../../src/lib/rules/parse';
import { parseRulesToml } from '../../src/lib/rules/toml';

const ev = (cond: string, x: RuleInput) => evaluate(parseCondition(cond), x);
const row = (r: RuleInput['row']): RuleInput => ({ row: r });

describe('rule parser (Python tests)', () => {
  it('text alternative shorthand expands to complete conditions', () => {
    expect(normalizeCondition('u is "Eingang" AND i is ("DE001" OR "DE002")')).toBe(
      'umsatztyp is "Eingang" AND (iban is "DE001" OR iban is "DE002")',
    );
  });

  it('text alternative shorthand matches any value', () => {
    expect(ev('i is ("DE001" OR "DE002")', row({ IBAN: 'DE002' }))).toBe(true);
    expect(ev('i is ("DE001" OR "DE002")', row({ IBAN: 'DE003' }))).toBe(false);
  });

  it('negated text alternative shorthand excludes every value', () => {
    expect(ev('i isn ("DE001" OR "DE002")', row({ IBAN: 'DE001' }))).toBe(false);
    expect(ev('i isn ("DE001" OR "DE002")', row({ IBAN: 'DE003' }))).toBe(true);
  });

  it('text value preserves umlauts', () => {
    expect(normalizeCondition('v contains "Förster"')).toBe('verwendungszweck contains "Förster"');
  });

  it('contains matches only with non-letter boundaries', () => {
    expect(normalizeCondition('ze c "obi"')).toBe('zahlungsempfaenger contains "obi"');
    for (const v of ['5Obi-', ' Obi!', ',Obi', ' Obi']) expect(ev('ze c "obi"', row({ 'Zahlungsempfänger*in': v }))).toBe(true);
    expect(ev('ze c "obi"', row({ 'Zahlungsempfänger*in': 'Mobile' }))).toBe(false);
  });

  it('does not contain uses the same boundaries', () => {
    expect(ev('ze dnc "obi"', row({ 'Zahlungsempfänger*in': 'Mobile' }))).toBe(true);
    expect(ev('ze dnc "obi"', row({ 'Zahlungsempfänger*in': '5Obi-' }))).toBe(false);
  });

  it('absolute amount alias matches abs', () => {
    expect(normalizeCondition('abs > 10')).toBe('abs > 10');
    expect(ev('abs > 10', row({ 'Betrag (€)': '-12' }))).toBe(true);
    expect(ev('abs > 10', row({ 'Betrag (€)': '12' }))).toBe(true);
    expect(ev('abs > 10', row({ 'Betrag (€)': '9' }))).toBe(false);
  });

  it('raw search input becomes text contains', () => {
    expect(normalizeCondition('REWE card payment')).toBe('text contains "REWE card payment"');
  });

  it('text pseudo field excludes umsatztyp', () => {
    expect(ev('t c "Ausgang"', row({ Umsatztyp: 'Ausgang' }))).toBe(false);
    expect(ev('t c "Ausgang"', row({ Verwendungszweck: 'Ausgang' }))).toBe(true);
  });

  it('zahlungspartei matches payer or recipient', () => {
    expect(ev('p c "ACME"', row({ 'Zahlungsempfänger*in': 'ACME GmbH' }))).toBe(true);
    expect(ev('p c "ACME"', row({ 'Zahlungspflichtige*r': 'ACME GmbH' }))).toBe(true);
  });

  it('date alias maps to Buchungsdatum', () => {
    expect(normalizeCondition('d = 2025-01-02')).toBe('datum = "2025-01-02"');
    expect(ev('d = 2025-01-02', row({ Buchungsdatum: '02.01.25' }))).toBe(true);
    expect(ev('d = 2025-01-02', row({ Buchungsdatum: '03.01.25', Wertstellung: '02.01.25' }))).toBe(false);
  });

  it('date comparisons support all operators except <>', () => {
    for (const c of ['d = 2025-01-02', 'd != 2025-01-03', 'd < 2025-01-03', 'd <= 2025-01-02', 'd > 2025-01-01', 'd >= 2025-01-02']) {
      expect(ev(c, row({ Buchungsdatum: '02.01.25' })), c).toBe(true);
    }
    expect(() => parseCondition('d <> 2025-01-03')).toThrow(RuleSyntaxError);
  });

  it('unquoted text and omitted AND are canonicalized', () => {
    expect(normalizeCondition('ze c ACME GmbH i is DE001')).toBe('zahlungsempfaenger contains "ACME GmbH" AND iban is "DE001"');
  });

  it('explicit OR is preserved', () => {
    expect(normalizeCondition('i is DE001 OR i is DE002')).toBe('iban is "DE001" OR iban is "DE002"');
  });

  it('mixed AND and OR without parentheses is rejected', () => {
    expect(() => parseCondition('i is DE001 OR i is DE002 AND b < 0')).toThrow(RuleSyntaxError);
  });

  it('canonical storage expands aliases, operators and quotes', () => {
    expect(normalizeCondition('NOT (ze dnc ACME v nrgx invoice)')).toBe(
      'NOT (zahlungsempfaenger doesnt contain "ACME" AND verwendungszweck doesnt regex "invoice")',
    );
  });

  it('numeric not-equal operator', () => {
    expect(ev('b != 0', row({ 'Betrag (€)': '1' }))).toBe(true);
    expect(ev('b != 0', row({ 'Betrag (€)': '0' }))).toBe(false);
  });

  it.each([
    ['Person A', 'text contains "Person A"'],
    ['ze Amazon', 'zahlungsempfaenger contains "Amazon"'],
    ['cm Example trip', 'comment contains "Example trip"'],
    ['f Review item', 'f contains "Review item"'],
    ['f exists', 'f exists'],
    ['f !exists', 'f !exists'],
    ['abs 100', 'abs = 100'],
    ['datum 2025-01-01', 'datum = "2025-01-01"'],
    ['ze Amazon abs >= 20', 'zahlungsempfaenger contains "Amazon" AND abs >= 20'],
    ['p rewe OR p edeka', 'zahlungspartei contains "rewe" OR zahlungspartei contains "edeka"'],
  ])('compact shortcut %s', (input, out) => expect(normalizeCondition(input)).toBe(out));

  it('text search includes the comment and excludes amount and dates', () => {
    const x: RuleInput = { row: { Buchungsdatum: '02.01.25', Wertstellung: '03.01.25', 'Betrag (€)': '100,00' }, comment: 'Example trip receipt' };
    expect(ev('t Example trip', x)).toBe(true);
    expect(ev('t 100', x)).toBe(false);
    expect(ev('t 02.01.25', x)).toBe(false);
  });

  it('follow-up condition matches the follow-up note', () => {
    const x: RuleInput = { row: {}, followUp: 'Review receipt' };
    expect(ev('f contains receipt', x)).toBe(true);
    expect(ev('f exists', x)).toBe(true);
    expect(ev('f exists', { row: {} })).toBe(false);
  });

  it('removed follow-up aliases are rejected', () => {
    for (const c of ['fu contains receipt', 'follow_up isnt ""']) expect(() => parseCondition(c)).toThrow(/„f“ verwenden/);
  });
});

describe('more rule cases', () => {
  it('a decimal comma asks for the dot', () => {
    expect(() => parseCondition('b < -2,5')).toThrow(/Dezimalpunkt verwenden: -2.5 gemeint\?/);
  });
  it('quoted values keep escapes', () => {
    expect(normalizeCondition('v is "a \\"b\\" c"')).toBe('verwendungszweck is "a \\"b\\" c"');
    expect(ev('v is "a \\"b\\" c"', row({ Verwendungszweck: 'A "B" C' }))).toBe(true);
  });
  it('casefold treats ß like ss', () => expect(ev('v c strasse', row({ Verwendungszweck: 'Lange Straße 1' }))).toBe(true));
  it('regex is case-insensitive', () => expect(ev('v rgx "^vis[a]"', row({ Verwendungszweck: 'VISA Debit' }))).toBe(true));
  it('canonical text parses back to the same', () => {
    for (const c of ['NOT (ze dnc ACME v nrgx invoice)', 'u is "Eingang" AND i is ("DE001" OR "DE002")', 'f !exists']) {
      const once = normalizeCondition(c);
      expect(normalizeCondition(once)).toBe(once);
    }
  });
});

describe('rules.toml', () => {
  it('reads the synthetic demo rules', () => {
    const src = readFileSync(new URL('../fixtures/agent-scope/demo_run/state/rules.toml', import.meta.url), 'utf8');
    expect(parseRulesToml(src)).toEqual([
      { id: 'r_0001', rule_comment: 'Synthetic housing payment', when: 'verwendungszweck contains "Contract" AND betrag < 0', category: 'Expenses · Housing' },
    ]);
  });
  it('refuses unknown keys and versions', () => {
    expect(() => parseRulesToml('version = 1\n[[rules]]\nid = "r"\nfoo = "x"\n')).toThrow(/unbekannter Schlüssel „foo“/);
    expect(() => parseRulesToml('version = 2\n')).toThrow(/version = 1/);
  });
});
