import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { previewImport } from '../../src/lib/importer';
import { isStateFile, planMigration, type PickedFile } from '../../src/lib/migration';
import { MemoryStore } from '../../src/lib/store/memory';
import { compileRules, effectiveCategories } from '../../src/lib/rules/apply';

const DIR = new URL('../fixtures/agent-scope/', import.meta.url);
const file = (path: string): PickedFile => ({ name: path.split('/').pop()!, bytes: new Uint8Array(readFileSync(new URL(path, DIR))) });
const stateFiles = () => readdirSync(new URL('demo_run/state/', DIR)).map((n) => file(`demo_run/state/${n}`));
const edit = (f: PickedFile, fn: (s: string) => string): PickedFile => ({ name: f.name, bytes: new TextEncoder().encode(fn(new TextDecoder().decode(f.bytes))) });

async function folder(imported = true) {
  const f = new DataFolder(new MemoryStore(), 'laptop', undefined, async () => {});
  await f.load();
  await f.register('Laptop');
  if (imported) {
    const st = file('synthetic_data/DKB.csv');
    await f.import((await previewImport(st.bytes, 'DKB.csv', f.state.transactions, f.state.files)).plan);
  }
  return f;
}

describe('migration of the Python app state files', () => {
  it('takes over everything after the statement was imported', async () => {
    const f = await folder();
    const m = await planMigration(stateFiles(), f.state);
    expect(m.differences).toEqual([]);
    expect(m.skipped).toEqual([]);
    await f.record(m.entries);
    const st = f.state;
    expect(st.migrated).toBe(true);
    expect([...st.exclusions]).toEqual(['verwendungszweck\u001fcontract']);
    expect([...st.groupIgnored.values()]).toEqual([{ column: 'Zahlungspflichtige*r', value: 'usher' }]);
    expect(st.transactions.size).toBe(5);
    expect(st.rules.map((r) => [r.rule, r.when, r.category])).toEqual([
      ['r_0001', 'verwendungszweck contains "Contract" AND betrag < 0', 'Expenses › Housing'],
    ]);
    const card = [...st.transactions.values()].find((t) => t.date === '2026-05-29')!;
    expect(st.tx.get(card.id)?.category).toBe('Expenses › Card purchase');
    expect(st.comments.get(card.id)).toBe('Synthetic manual category');
    const april = [...st.transactions.values()].find((t) => t.date === '2026-04-01')!;
    expect(st.followUps.get(april.id)).toBe('Review synthetic April payment');
    expect([...st.virtual.values()].map((v) => [v.cells['Betrag (€)'], v.comment])).toEqual([['-15,00', 'Synthetic virtual transaction']]);
    const eff = effectiveCategories(st.transactions.values(), st.tx, compileRules(st.rules));
    expect([...eff.values()].filter((e) => e.rule === 'r_0001')).toHaveLength(4);
  });

  it('applies "Nie gruppieren" and settings.json from the stored files, also for a migration from before the app used them', async () => {
    const f = await folder();
    const m = await planMigration(stateFiles(), f.state);
    // Older versions wrote only the migration entry for these two files.
    expect(m.entries.filter((e) => e.type === 'groupIgnore')).toEqual([]);
    await f.record(m.entries);
    expect([...f.state.groupIgnored.keys()]).toEqual(['Zahlungspflichtige*r\u001fusher']);
    expect(f.state.groupSettings).toEqual({
      columns: ['Zahlungspflichtige*r', 'Zahlungsempfänger*in', 'Verwendungszweck'],
      mode: 'volume',
      groupMinLetters: 2,
      groupMinDigits: 3,
      ruleMinLetters: 2,
      ruleMinDigits: 3,
      ruleUmsatztyp: false,
      suggestMin: null,
    });
    // Einstellungen → "Neue Regel": the newest choice wins.
    await f.record([{ type: 'ruleSettings', umsatztyp: true }]);
    expect(f.state.groupSettings.ruleUmsatztyp).toBe(true);
    // The number for "Regel möglich" comes on the same line; a line without it (an older app version's) keeps it, null is the default.
    await f.record([{ type: 'ruleSettings', umsatztyp: true, suggestMin: 4 }]);
    await f.record([{ type: 'ruleSettings', umsatztyp: false }]);
    expect(f.state.groupSettings).toMatchObject({ ruleUmsatztyp: false, suggestMin: 4 });
    await f.record([{ type: 'ruleSettings', umsatztyp: true, suggestMin: null }]);
    expect(f.state.groupSettings).toMatchObject({ ruleUmsatztyp: true, suggestMin: null });
    // Taken back into grouping by hand, and "Gruppieren nach" changed: both stay.
    await f.record([{ type: 'groupIgnore', column: 'Zahlungspflichtige*r', value: 'usher', deleted: true }]);
    await f.record([{ type: 'groupColumns', columns: ['IBAN', 'Verwendungszweck', 'Unbekannt'] }]);
    expect(f.state.groupIgnored.size).toBe(0);
    expect(f.state.groupSettings.columns).toEqual(['Verwendungszweck', 'IBAN']);
  });

  it('settings.json: first group and word lengths; no or an empty list of columns means all', async () => {
    const f = await folder();
    const settings = edit(stateFiles().find((x) => x.name === 'settings.json')!, (s) => {
      const j = JSON.parse(s);
      j.visible_columns = [];
      j.default_transactions_view.shown_group = 'highest_positive_volume';
      j.suggestion_thresholds = { rule_min_letters: 3, rule_min_digits: 4, group_min_letters: 4, group_min_digits: 5 };
      return JSON.stringify(j);
    });
    const m = await planMigration([...stateFiles().filter((x) => x.name !== 'settings.json'), settings], f.state);
    await f.record(m.entries);
    expect(f.state.groupSettings).toEqual({
      columns: ['Zahlungspflichtige*r', 'Zahlungsempfänger*in', 'Verwendungszweck', 'IBAN', 'Gläubiger-ID', 'Mandatsreferenz', 'Kundenreferenz'],
      mode: 'income',
      groupMinLetters: 4,
      groupMinDigits: 5,
      ruleMinLetters: 3,
      ruleMinDigits: 4,
      ruleUmsatztyp: false,
      suggestMin: null,
    });
  });

  it('lists "Nie gruppieren" rows of columns the app has no groups for', async () => {
    const f = await folder();
    const ignored = edit(file('demo_run/state/ignored_volume_entries.csv'), (s) => `${s.trimEnd()}\nvirtual,full_cell,__virtual__\n`);
    const m = await planMigration([...stateFiles().filter((x) => x.name !== 'ignored_volume_entries.csv'), ignored], f.state);
    expect(m.summary).toContain('1 Einträge „Nie gruppieren“ übernommen.');
    expect(m.skipped).toEqual(['Nie gruppieren: virtual „__virtual__“ (Spalte gibt es in der App nicht)']);
  });

  it('does not need category_results.csv, and takes its notes when given', async () => {
    const f = await folder();
    const m = await planMigration([...stateFiles(), file('demo_run/workspace/category_results.csv')], f.state);
    expect(m.differences).toEqual([]);
    expect(m.summary).toContain('3 Notizen zu Kategorien übernommen.');
    await f.record(m.entries);
    expect(f.state.categoryNotes.get('Expenses')).toBe('Synthetic category summary');
    expect(f.state.categoryNotes.get('Expenses › Card purchase')).toBe('Synthetic manual category');
  });

  it('works without any statement: categorizations bring their own columns, the rest is listed', async () => {
    const f = await folder(false);
    const m = await planMigration(stateFiles(), f.state);
    expect(m.differences).toEqual([]);
    expect(m.skipped).toEqual(['Nachverfolgung „Review synthetic April payment“: Buchung nicht gefunden. Den Auszug mit dieser Buchung zuerst importieren.']);
    await f.record(m.entries);
    const card = [...f.state.transactions.values()].find((t) => t.date === '2026-05-29')!;
    expect(f.state.tx.get(card.id)?.category).toBe('Expenses › Card purchase');
    expect(f.state.rules).toHaveLength(1);
  });

  it('matches stored columns to a transaction imported later in another format by key', async () => {
    const f = await folder();
    const older = '15.12.25,15.12.25,Gebucht,Muster,Bäckerei,Brötchen,Ausgang,DE222,"-3,50",,,,' + 'a'.repeat(64) + ',Expenses · Food,\n';
    const m = await planMigration(stateFiles().map((x) => (x.name === 'manual_categories.csv' ? edit(x, (s) => s + older) : x)), f.state);
    expect(m.differences).toEqual([]);
    await f.record(m.entries);
    const old = [...f.state.transactions.values()].find((t) => t.date === '2025-12-15')!;
    expect(old.purpose).toBe('Brötchen');
    expect(f.state.tx.get(old.id)?.category).toBe('Expenses › Food');
    expect(f.state.transactions.size).toBe(6);
  });

  it('is one action that Rückgängig takes back', async () => {
    const f = await folder();
    await f.record((await planMigration(stateFiles(), f.state)).entries);
    await f.undo();
    expect(f.state.migrated).toBe(false);
    expect(f.state.transactions.size).toBe(5);
    expect(f.state.rules).toEqual([]);
  });

  it('refuses a second migration', async () => {
    const f = await folder();
    await f.record((await planMigration(stateFiles(), f.state)).entries);
    expect((await planMigration(stateFiles(), f.state)).differences).toEqual(['Die Python-App wurde schon übernommen.']);
  });

  it('stops when a required file is missing, and sends statements to Importieren', async () => {
    const f = await folder();
    const m = await planMigration([...stateFiles().filter((x) => x.name !== 'rules.toml'), file('synthetic_data/DKB.csv'), { name: 'notes.txt', bytes: new Uint8Array() }], f.state);
    expect(m.differences).toEqual([
      'DKB.csv ist keine Zustandsdatei. Auszüge bitte über „Importieren“ einlesen.',
      'Unbekannte Datei: notes.txt',
      'rules.toml fehlt.',
    ]);
  });

  it('knows the state files by name', () => {
    expect(isStateFile('rules.toml')).toBe(true);
    expect(isStateFile('category_results.csv')).toBe(true);
    expect(isStateFile('DKB.csv')).toBe(false);
  });
});

describe('data folder guard', () => {
  it('finds a CSV anywhere in the folder by name only', async () => {
    const { findCsv } = await import('../../src/lib/store/csvguard');
    const clean = new MemoryStore();
    await clean.write('log/laptop.jsonl', '');
    expect(await findCsv(clean)).toBeNull();
    const dirty = new MemoryStore();
    await dirty.write('log/laptop.jsonl', '');
    await dirty.write('archiv/2025/DKB.CSV', 'x');
    expect(await findCsv(dirty)).toBe('archiv/2025/DKB.CSV');
  });
});

describe('data folder guard', () => {
  it('finds a CSV anywhere in the folder by name only', async () => {
    const { findCsv } = await import('../../src/lib/store/csvguard');
    const clean = new MemoryStore();
    await clean.write('log/laptop.jsonl', '');
    expect(await findCsv(clean)).toBeNull();
    const dirty = new MemoryStore();
    await dirty.write('log/laptop.jsonl', '');
    await dirty.write('archiv/2025/DKB.CSV', 'x');
    expect(await findCsv(dirty)).toBe('archiv/2025/DKB.CSV');
  });
});
