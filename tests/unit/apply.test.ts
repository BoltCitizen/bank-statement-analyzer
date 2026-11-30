import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { previewImport } from '../../src/lib/importer';
import { compileRules, effectiveCategories } from '../../src/lib/rules/apply';
import { normalizeCondition } from '../../src/lib/rules/parse';
import { MemoryStore } from '../../src/lib/store/memory';

const HEAD = `"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
const line = (payee: string, purpose: string, amount: string) =>
  `"01.03.26";"01.03.26";"Gebucht";"Muster";"${payee}";"${purpose}";"Ausgang";"DE00";"${amount}";"";"";""\n`;

async function setup() {
  const f = new DataFolder(new MemoryStore(), 'handy');
  await f.load();
  const bytes = new TextEncoder().encode(HEAD + line('REWE', 'Einkauf', '-20') + line('Vermieter', 'Miete März', '-900') + line('REWE', 'Pfand', '3'));
  await f.import((await previewImport(bytes, 'a.csv', f.state.transactions, f.state.files)).plan);
  const byPurpose = (p: string) => [...f.state.transactions.values()].find((t) => t.purpose === p)!.id;
  const eff = () => effectiveCategories(f.state.transactions.values(), f.state.tx, compileRules(f.state.rules));
  return { f, byPurpose, eff };
}

const rule = (id: string, when: string, category: string, pos: number) => ({ rule: id, when: normalizeCondition(when), category, comment: '', pos });

describe('applying rules', () => {
  it('first matching rule in order wins; a manual category always beats rules', async () => {
    const { f, byPurpose, eff } = await setup();
    await f.setRule(rule('r_0002', 'ze REWE', 'Lebensmittel', 2));
    await f.setRule(rule('r_0001', 'ze REWE b > 0', 'Pfand', 1));
    expect(eff().get(byPurpose('Einkauf'))).toEqual({ category: 'Lebensmittel', rule: 'r_0002' });
    expect(eff().get(byPurpose('Pfand'))).toEqual({ category: 'Pfand', rule: 'r_0001' });
    expect(eff().has(byPurpose('Miete März'))).toBe(false);
    await f.categorize(byPurpose('Einkauf'), 'Drogerie');
    expect(eff().get(byPurpose('Einkauf'))).toEqual({ category: 'Drogerie' });
  });

  it('a changed rule replaces the old one; a deleted rule stops applying; undo restores it', async () => {
    const { f, byPurpose, eff } = await setup();
    await f.setRule(rule('r_0001', 'v Miete', 'Wohnen', 1));
    await f.setRule(rule('r_0001', 'v Miete', 'Ausgaben · Wohnen', 1));
    expect(f.state.rules).toHaveLength(1);
    expect(eff().get(byPurpose('Miete März'))?.category).toBe('Ausgaben · Wohnen');
    await f.setRule({ ...rule('r_0001', 'v Miete', 'Ausgaben · Wohnen', 1), deleted: true });
    expect(eff().has(byPurpose('Miete März'))).toBe(false);
    await f.undo();
    expect(eff().get(byPurpose('Miete März'))?.category).toBe('Ausgaben · Wohnen');
  });

  it('a broken rule is reported and skipped, not fatal', () => {
    const [c] = compileRules([{ ...rule('r_1', 'v x', 'X', 1), when: 'i is DE1 OR i is DE2 AND b < 0', id: 'a', device: 'd', seq: 1, ts: '', action: 'a', type: 'rule' }]);
    expect(c!.node).toBeNull();
    expect(c!.error).toMatch(/Klammern setzen/);
  });
});
