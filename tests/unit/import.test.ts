import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { legacyUid } from '../../src/lib/dkb/identity';
import { FormatError, parseStatement } from '../../src/lib/dkb/statement';
import { DataFolder } from '../../src/lib/folder';
import { previewImport, resolveOpen } from '../../src/lib/importer';
import { MemoryStore } from '../../src/lib/store/memory';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url), 'utf8');
const UIDS = [
  '622bcab6c83600899fe20f4996d431adeee80112e3b368d9d94e989e6440caa3',
  '104f21e6baf9702231602b02303c8464b02bd833573ffb9db9807eaf15a51b7a',
  '22d1e8fbe130bec4497be22c03a999625e2f1a02f9d10461ecd6bb93345bcc10',
  'c6520ea6615c1b834422af189452c1c42d690ce074ec0f392450f76b6b5682f2',
  '450a22e913b27e6b5eadee93248aed51d8e52e92275392e3385b8feb3153fcaf',
];

const HEAD = `"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
const line = (date: string, payee: string, purpose: string, amount: string, iban = 'DE00', status = 'Gebucht', kref = '') =>
  `"${date}";"${date}";"${status}";"Muster";"${payee}";"${purpose}";"Ausgang";"${iban}";"${amount}";"";"";"${kref}"\n`;
const csv = (...lines: string[]) => new TextEncoder().encode(HEAD + lines.join(''));

async function folder() {
  const f = new DataFolder(new MemoryStore(), 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  return f;
}

async function importBytes(f: DataFolder, bytes: Uint8Array, choices?: (string | null)[]) {
  const p = await previewImport(bytes, 'DKB.csv', f.state.transactions, f.state.files);
  if (!p.duplicateFile) await f.import(choices ? resolveOpen(p.plan, p.open, choices) : p.plan);
  return p;
}

describe('DKB statement', () => {
  it('reads the synthetic statement and reproduces the Python uids byte for byte', async () => {
    const st = parseStatement(FIXTURE);
    expect(st).toMatchObject({ format: 'dkb-giro-2023', account: 'DE123', from: '2024-01-01', to: '2026-12-31' });
    expect(await Promise.all(st.rows.map(legacyUid))).toEqual(UIDS);
  });

  it('hashes NaN-like cells as empty, like pandas', async () => {
    const [row] = parseStatement(HEAD + line('01.01.26', 'X', 'Y', '-1', 'DE1', 'Gebucht', '')).rows;
    const na = parseStatement(HEAD + line('01.01.26', 'X', 'Y', '-1', 'DE1', 'Gebucht', 'NA')).rows[0]!;
    expect(await legacyUid(na)).toBe(await legacyUid(row!));
  });

  it('refuses an unknown format and shows its columns', () => {
    const wrong = FIXTURE.replace('"Betrag (€)"', '"Betrag (EUR)"');
    expect(() => parseStatement(wrong)).toThrow(FormatError);
    expect(() => parseStatement(wrong)).toThrow(/Unbekanntes CSV-Format\. Spalten: Buchungsdatum · .*Betrag \(EUR\)/);
  });
});

describe('import', () => {
  it('imports every row once; the same file again is recognized', async () => {
    const f = await folder();
    const bytes = new TextEncoder().encode(FIXTURE);
    const p = await importBytes(f, bytes);
    expect(p.plan.rows).toHaveLength(5);
    expect(f.state.transactions.size).toBe(5);
    expect([...f.state.transactions.values()].map((t) => t.uids[0])).toEqual(UIDS);
    expect((await importBytes(f, bytes)).duplicateFile).toBe(true);
  });

  it('overlapping files only add new rows', async () => {
    const f = await folder();
    await importBytes(f, csv(line('01.03.26', 'A', 'a', '-1'), line('02.03.26', 'B', 'b', '-2')));
    const p = await importBytes(f, csv(line('02.03.26', 'B', 'b', '-2'), line('03.03.26', 'C', 'c', '-3')));
    expect(p.known).toBe(1);
    expect(p.plan.rows.map((r) => r.cells[4])).toEqual(['C']);
    expect(f.state.transactions.size).toBe(3);
  });

  it('whitespace, case and number format do not make a new transaction', async () => {
    const f = await folder();
    await importBytes(f, csv(line('01.03.26', 'Bäcker', 'Brot  und Butter', '-2.200,20')));
    const p = await importBytes(f, csv(line('01.03.2026', 'BÄCKER ', 'brot und butter', '-2200,20'), line('04.03.26', 'X', 'x', '-1')));
    expect(p.known).toBe(1);
    expect(f.state.transactions.size).toBe(2);
  });

  it('identical bookings on one day stay two transactions', async () => {
    const f = await folder();
    await importBytes(f, csv(line('01.03.26', 'Café', 'Kaffee', '-3,50'), line('01.03.26', 'Café', 'Kaffee', '-3,50')));
    expect(f.state.transactions.size).toBe(2);
    // Next month's overlapping file lists them again: still two.
    await importBytes(f, csv(line('01.03.26', 'Café', 'Kaffee', '-3,50'), line('01.03.26', 'Café', 'Kaffee', '-3,50'), line('02.03.26', 'Y', 'y', '-1')));
    expect(f.state.transactions.size).toBe(3);
  });

  it('a reformatted booking keeps its id (re-link) when the match is unique', async () => {
    const f = await folder();
    await importBytes(f, csv(line('01.03.26', 'Landlord', 'Contract Nr. 123.456, Mar 26', '-2200,20', 'DE987')));
    const [before] = [...f.state.transactions.values()];
    f.categorize; // categorization refers to the id, so it survives the re-link
    await f.categorize(before!.id, 'Miete');
    const p = await importBytes(f, csv(line('01.03.26', 'Landlord GmbH', 'Contract 123456 Mar 26', '-2200,20', 'DE987')));
    expect(p.plan.relinked).toHaveLength(1);
    expect(f.state.transactions.size).toBe(1);
    const after = f.state.transactions.get(before!.id)!;
    expect(after.payee).toBe('Landlord GmbH');
    expect(after.keys).toHaveLength(2);
    expect(f.state.tx.get(before!.id)?.category).toBe('Miete');
  });

  it('several or weak candidates are left to the user, never guessed', async () => {
    const f = await folder();
    await importBytes(f, csv(line('01.03.26', 'A', 'a', '-5', 'DE1'), line('01.03.26', 'B', 'b', '-5', 'DE2')));
    const p = await previewImport(csv(line('01.03.26', 'C', 'c', '-5', 'DE3')), 'x.csv', f.state.transactions, f.state.files);
    expect(p.open).toHaveLength(1);
    expect(p.open[0]!.candidates.map((c) => c.payee).sort()).toEqual(['A', 'B']);
    expect(p.plan.rows).toHaveLength(0);
    const target = p.open[0]!.candidates.find((c) => c.payee === 'B')!;
    await f.import(resolveOpen(p.plan, p.open, [target.id]));
    expect(f.state.transactions.size).toBe(2);
    expect(f.state.transactions.get(target.id)!.payee).toBe('C');
  });

  it('a pending booking is marked booked when a later file lists it as booked', async () => {
    const f = await folder();
    await importBytes(f, csv(line('01.03.26', 'A', 'a', '-5', 'DE1', 'Vorgemerkt')));
    expect([...f.state.transactions.values()][0]!.pending).toBe(true);
    await importBytes(f, csv(line('01.03.26', 'A', 'a', '-5', 'DE1', 'Gebucht'), line('02.03.26', 'B', 'b', '-1')));
    expect([...f.state.transactions.values()][0]!.pending).toBe(false);
  });

  it('two devices importing the same file before syncing end up with the same transactions', async () => {
    const store = new MemoryStore();
    const a = new DataFolder(store, 'handy');
    const b = new DataFolder(store, 'laptop');
    await a.load();
    await b.load();
    const bytes = new TextEncoder().encode(FIXTURE);
    await a.import((await previewImport(bytes, 'a.csv', a.state.transactions, a.state.files)).plan);
    await b.import((await previewImport(bytes, 'b.csv', b.state.transactions, b.state.files)).plan);
    const c = new DataFolder(store, 'tablet');
    await c.load();
    expect(c.state.transactions.size).toBe(5);
  });

  it('undo takes a whole import back', async () => {
    const f = await folder();
    await importBytes(f, new TextEncoder().encode(FIXTURE));
    await f.undo();
    expect(f.state.transactions.size).toBe(0);
    expect(f.state.files.size).toBe(0);
  });
});

// Same bookings in DKB's older export: one party column, "Betrag (EUR)", four-digit years, Windows-1252.
const OLD_HEAD = `"Kontonummer:";"DE123 / Girokonto";\n\n"Von:";"01.01.2026";\n"Bis:";"31.03.2026";\n"Kontostand vom 31.03.2026:";"9.999,99 EUR";\n\n"Buchungstag";"Wertstellung";"Buchungstext";"Auftraggeber / Begünstigter";"Verwendungszweck";"Kontonummer";"BLZ";"Betrag (EUR)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz";\n`;
const oldLine = (date: string, party: string, purpose: string, amount: string) =>
  `"${date}";"${date}";"Lastschrift";"${party}";"${purpose}";"DE00";"";"${amount}";"";"";"";\n`;
const win1252 = (s: string) => Uint8Array.from([...s].map((ch) => ({ 'ä': 0xe4, 'ö': 0xf6, 'ü': 0xfc, 'Ä': 0xc4, 'ß': 0xdf, '€': 0x80 })[ch] ?? ch.charCodeAt(0)));

describe('formats and broken files', () => {
  it('the same bookings exported in the old and the new format are one set of transactions', async () => {
    const f = await folder();
    await importBytes(f, csv(line('01.03.26', 'Bäckerei Müller', 'Brötchen', '-4,20'), line('02.03.26', 'Stadtwerke', 'Abschlag März', '-80,00')));
    const old = win1252(OLD_HEAD + oldLine('01.03.2026', 'BÄCKEREI MÜLLER', 'Brötchen', '-4,20') + oldLine('02.03.2026', 'Stadtwerke', 'Abschlag  März', '-80,00') + oldLine('03.03.2026', 'Neu GmbH', 'Neu', '-1,00'));
    const p = await importBytes(f, old);
    expect(p.plan.format).toBe('dkb-giro-alt');
    expect(p.known).toBe(2);
    expect(p.plan.rows).toHaveLength(1);
    expect(f.state.transactions.size).toBe(3);
  });

  it('income: the payer is the counterparty in both formats', async () => {
    const f = await folder();
    const income = `"05.03.26";"05.03.26";"Gebucht";"Arbeitgeber AG";"Muster";"Gehalt";"Eingang";"DE01";"3.000,00";"";"";""\n`;
    await importBytes(f, csv(income));
    const p = await importBytes(f, win1252(OLD_HEAD + oldLine('05.03.2026', 'Arbeitgeber AG', 'Gehalt', '3.000,00')));
    expect(p.known).toBe(1);
    expect(f.state.transactions.size).toBe(1);
  });

  it.each([
    ['an empty file', ''],
    ['a header with a missing column', HEAD.replace(';"Kundenreferenz"', '')],
    ['a row with too few cells', HEAD + '"01.03.26";"01.03.26";"Gebucht"\n'],
    ['a row with an unreadable amount', HEAD + line('01.03.26', 'A', 'a', 'zwölf')],
    ['a row with an unreadable date', HEAD + line('2026-03-01', 'A', 'a', '-1')],
  ])('refuses %s without importing anything', async (_what, text) => {
    const f = await folder();
    await expect(previewImport(new TextEncoder().encode(text), 'x.csv', f.state.transactions, f.state.files)).rejects.toThrow(FormatError);
    expect(f.state.transactions.size).toBe(0);
  });

  it('refuses a file that is not text', async () => {
    const f = await folder();
    await expect(previewImport(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0xff]), 'x.zip', f.state.transactions, f.state.files)).rejects.toThrow(FormatError);
  });
});
