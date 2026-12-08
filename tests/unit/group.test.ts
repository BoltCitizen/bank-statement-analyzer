import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { DEFAULT_GROUP_SETTINGS, groupWords, ignoreKey, suggestCondition, topGroup } from '../../src/lib/group';
import { previewImport } from '../../src/lib/importer';
import { MemoryStore } from '../../src/lib/store/memory';
import { exclusionKey } from '../../src/lib/suggest';

const FIXTURE = new Uint8Array(readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url)));

async function transactions() {
  const f = new DataFolder(new MemoryStore(), 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  await f.import((await previewImport(FIXTURE, 'DKB.csv', f.state.transactions, f.state.files)).plan);
  return { f, txs: [...f.state.transactions.values()].sort((a, b) => (a.date < b.date ? 1 : -1)) };
}

describe('grouping for "Kategorisieren"', () => {
  it('splits cells into words like the Python app: casefolded, unique, short words and numbers left out', () => {
    expect(groupWords('Contract Nr. 123.456, Jan 26 STRAẞE straße')).toEqual(['contract', 'nr', '123', '456', 'jan', 'strasse']);
    expect(groupWords('a 12 ab 123')).toEqual(['ab', '123']);
  });

  it('shows the group with the largest total; on a tie the earlier column wins', async () => {
    const { txs } = await transactions();
    const g = topGroup(txs, 'volume')!;
    expect(g.when).toBe('zahlungspflichtiger contains "usher"');
    expect(g.members.map((t) => t.date)).toEqual(['2026-04-01', '2026-03-01', '2026-02-01', '2026-01-01']);
  });

  it('never groups by an ignored word or value', async () => {
    const { txs } = await transactions();
    const ignored = new Set([ignoreKey('Zahlungspflichtige*r', 'Usher'), ignoreKey('Zahlungsempfänger*in', 'landlord')]);
    expect(topGroup(txs, 'volume', ignored)!.when).toBe('verwendungszweck contains "123"');
  });

  it('by income or expenses only when there are any', async () => {
    const { txs } = await transactions();
    expect(topGroup(txs, 'income')).toBeNull();
    expect(topGroup(txs, 'expenses')!.members).toHaveLength(4);
  });

  it('most transactions: the group with the most members (candidates are sorted by total, so ties go to the larger total)', async () => {
    const { txs } = await transactions();
    const g = topGroup(txs, 'count')!;
    expect(g.members).toHaveLength(4);
    expect(g.when).toBe('zahlungspflichtiger contains "usher"');
  });

  it('a whole reference value groups with "is"', async () => {
    const { txs } = await transactions();
    const ignored = new Set(['Zahlungspflichtige*r', 'Zahlungsempfänger*in'].map((c) => ignoreKey(c, c === 'Zahlungspflichtige*r' ? 'usher' : 'landlord')));
    for (const w of ['contract', 'nr', '123', '456']) ignored.add(ignoreKey('Verwendungszweck', w));
    expect(topGroup(txs, 'volume', ignored)!.when).toBe('iban is "DE987"');
  });

  it('groups only by the active columns (Python "Active columns") and with its word lengths', async () => {
    const { txs } = await transactions();
    const only = (columns: string[], more = {}) => ({ ...DEFAULT_GROUP_SETTINGS, columns, ...more }) as typeof DEFAULT_GROUP_SETTINGS;
    expect(topGroup(txs, 'volume', new Set(), only(['IBAN']))!.when).toBe('iban is "DE987"');
    expect(topGroup(txs, 'count', new Set(), only(['Zahlungsempfänger*in', 'Verwendungszweck']))!.when).toBe('zahlungsempfaenger contains "landlord"');
    expect(topGroup(txs, 'volume', new Set([ignoreKey('Verwendungszweck', 'contract')]), only(['Verwendungszweck'], { groupMinDigits: 4 }))!.when).toBe('verwendungszweck contains "nr"');
    expect(groupWords('ab 123 abc', { groupMinLetters: 3, groupMinDigits: 4 })).toEqual(['abc']);
  });

  it('a rule from examples: every fragment they share, joined with AND (Python suggest_condition)', async () => {
    const { txs } = await transactions();
    // Without the Umsatztyp unless Einstellungen ask for it (Vincent, 2026-12-07).
    expect(suggestCondition(txs.slice(1, 3))).toBe(
      'zahlungspflichtiger is "usher" AND zahlungsempfaenger is "LaNdLoRd" AND verwendungszweck contains "Contract Nr. 123.456" AND iban is "DE987" AND glaeubiger_id is "DE876" AND mandatsreferenz is "MREF-1010101"',
    );
    const withType = { ...DEFAULT_GROUP_SETTINGS, ruleUmsatztyp: true };
    expect(suggestCondition(txs.slice(1, 3), [], withType)).toBe(
      'zahlungspflichtiger is "usher" AND zahlungsempfaenger is "LaNdLoRd" AND verwendungszweck contains "Contract Nr. 123.456" AND umsatztyp is "Ausgang" AND iban is "DE987" AND glaeubiger_id is "DE876" AND mandatsreferenz is "MREF-1010101"',
    );
    // Different IBANs become alternatives; nothing else is shared.
    expect(suggestCondition(txs, [], withType)).toBe('umsatztyp is "Ausgang" AND (iban is "DE111" OR iban is "DE987")');
    expect(suggestCondition(txs)).toBe('(iban is "DE111" OR iban is "DE987")');
    // A shared word run stays one condition; where one example writes it differently, the longest runs with the same text are used.
    const plate = (purpose: string) =>
      ({ ...txs[1]!, id: purpose, purpose, row: { ...txs[1]!.row, Verwendungszweck: purpose } }) as (typeof txs)[number];
    expect(suggestCondition([plate('Parken AB CD 1234 Garage'), plate('AB CD 1234 Tankstelle')])).toContain('verwendungszweck contains "AB CD 1234"');
    expect(suggestCondition([plate('Parken AB-CD 1234 Garage'), plate('AB CD 1234 Tankstelle')])).toContain('verwendungszweck contains "AB" AND verwendungszweck contains "CD 1234"');
    // A payment to a shop and its refund: the shop is "Partei" (on either side), the account holder never is (Vincent, 2026-12-08).
    const pay = (id: string, cents: number, payer: string, payee: string) =>
      ({ ...txs[1]!, id, amountCents: cents, payer, payee, row: { ...txs[1]!.row, 'Zahlungspflichtige*r': payer, 'Zahlungsempfänger*in': payee, Verwendungszweck: `Bestellung ${id}` } }) as (typeof txs)[number];
    const both = suggestCondition([pay('a', -2500, 'Kim Muster', 'Zahldienst Europa S.à r.l.'), pay('b', 2500, 'Zahldienst Europa S.à r.l.', 'Kim Muster')]);
    expect(both).toContain('zahlungspartei is "Zahldienst Europa S.à r.l."');
    expect(both).not.toContain('Kim');
    // "Nie vorschlagen" fragments are left out.
    expect(suggestCondition(txs.slice(1, 3), [exclusionKey('verwendungszweck', 'contract'), exclusionKey('umsatztyp', 'ausgang')], withType)).toBe(
      'zahlungspflichtiger is "usher" AND zahlungsempfaenger is "LaNdLoRd" AND verwendungszweck contains "Nr. 123.456" AND iban is "DE987" AND glaeubiger_id is "DE876" AND mandatsreferenz is "MREF-1010101"',
    );
  });
});
