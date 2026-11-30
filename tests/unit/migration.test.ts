import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { migrationFileKind, planMigration, type PickedFile } from '../../src/lib/migration';
import { MemoryStore } from '../../src/lib/store/memory';
import { compileRules, effectiveCategories } from '../../src/lib/rules/apply';

const DIR = new URL('../fixtures/agent-scope/', import.meta.url);
const file = (path: string, name = path.split('/').pop()!): PickedFile => ({ name, bytes: new Uint8Array(readFileSync(new URL(path, DIR))) });
const stateFiles = () => readdirSync(new URL('demo_run/state/', DIR)).map((n) => file(`demo_run/state/${n}`));
const all = () => [file('synthetic_data/DKB.csv'), ...stateFiles(), file('demo_run/workspace/category_results.csv')];
const edit = (f: PickedFile, fn: (s: string) => string): PickedFile => ({ name: f.name, bytes: new TextEncoder().encode(fn(new TextDecoder().decode(f.bytes))) });

async function folder() {
  const f = new DataFolder(new MemoryStore(), 'laptop', undefined, async () => {});
  await f.load();
  await f.register('Laptop');
  return f;
}

describe('migration from the Python app', () => {
  it('matches the synthetic demo state and its category results exactly', async () => {
    const f = await folder();
    const m = await planMigration(all(), f.state, (e) => f.preview(e));
    expect(m.differences).toEqual([]);
    expect(m.lines.map((l) => [l.label, l.python, l.ok])).toEqual([
      ['Buchungen im Auszug', '5', true],
      ['Kategorisierte Buchungen', '5', true],
      ['Expenses · Card-Purchase', '1 · −28,29 €', true],
      ['Expenses · Housing', '4 · −8.400,40 €', true],
    ]);
    await f.record(m.entries);
    const st = f.state;
    expect(st.migrated).toBe(true);
    expect([...st.exclusions]).toEqual(['verwendungszweck\u001fcontract']);
    expect(st.transactions.size).toBe(5);
    expect(st.rules.map((r) => [r.rule, r.when, r.category])).toEqual([
      ['r_0001', 'verwendungszweck contains "Contract" AND betrag < 0', 'Expenses · Housing'],
    ]);
    const card = [...st.transactions.values()].find((t) => t.date === '2026-05-29')!;
    expect(st.tx.get(card.id)?.category).toBe('Expenses · Card-Purchase');
    expect(st.comments.get(card.id)).toBe('Synthetic manual category');
    const april = [...st.transactions.values()].find((t) => t.date === '2026-04-01')!;
    expect(st.followUps.get(april.id)).toBe('Review synthetic April payment');
    expect([...st.virtual.values()].map((v) => [v.cells['Betrag (€)'], v.comment])).toEqual([['-15,00', 'Synthetic virtual transaction']]);
    const eff = effectiveCategories(st.transactions.values(), st.tx, compileRules(st.rules));
    expect([...eff.values()].filter((e) => e.rule === 'r_0001')).toHaveLength(4);
  });

  it('is one action that Rückgängig takes back', async () => {
    const f = await folder();
    const m = await planMigration(all(), f.state, (e) => f.preview(e));
    await f.record(m.entries);
    await f.undo();
    expect(f.state.migrated).toBe(false);
    expect(f.state.transactions.size).toBe(0);
    expect(f.state.rules).toEqual([]);
  });

  it('refuses a second migration', async () => {
    const f = await folder();
    await f.record((await planMigration(all(), f.state, (e) => f.preview(e))).entries);
    const again = await planMigration(all(), f.state, (e) => f.preview(e));
    expect(again.differences).toEqual(['Die Python-App wurde schon übernommen.']);
  });

  it('stops on a difference in the totals', async () => {
    const f = await folder();
    const files = all().map((x) => (x.name === 'category_results.csv' ? edit(x, (s) => s.replace('-8400.40', '-8400.41')) : x));
    const m = await planMigration(files, f.state, (e) => f.preview(e));
    expect(m.differences).toEqual(['Abweichung bei „Expenses · Housing“: Python 4 · −8.400,41 €, App 4 · −8.400,40 €.']);
  });

  it('stops when a file is missing or unknown', async () => {
    const f = await folder();
    const m = await planMigration([...all().filter((x) => x.name !== 'rules.toml'), { name: 'notes.txt', bytes: new Uint8Array() }], f.state, (e) => f.preview(e));
    expect(m.differences).toEqual(['Unbekannte Datei: notes.txt', 'rules.toml fehlt.']);
  });

  it('uses the stored columns of a categorization whose booking is not in the statement', async () => {
    const f = await folder();
    const older = '15.12.25,15.12.25,Gebucht,Muster,Bäckerei,Brötchen,Ausgang,DE222,"-3,50",,,,' + 'a'.repeat(64) + ',Expenses · Food,\n';
    const files = all().map((x) => {
      if (x.name === 'manual_categories.csv') return edit(x, (s) => s + older);
      if (x.name === 'category_results.csv') return x;
      return x;
    });
    const m = await planMigration(files, f.state, (e) => f.preview(e));
    // Not in the statement, so the Python app didn't count it either.
    expect(m.differences).toEqual([]);
    await f.record(m.entries);
    const old = [...f.state.transactions.values()].find((t) => t.date === '2025-12-15')!;
    expect(old.purpose).toBe('Brötchen');
    expect(f.state.tx.get(old.id)?.category).toBe('Expenses · Food');
  });

  it('links to transactions the app imported before', async () => {
    const f = await folder();
    const { previewImport } = await import('../../src/lib/importer');
    const st = file('synthetic_data/DKB.csv');
    await f.import((await previewImport(st.bytes, 'DKB.csv', f.state.transactions, f.state.files)).plan);
    const m = await planMigration(all(), f.state, (e) => f.preview(e));
    expect(m.differences).toEqual([]);
    await f.record(m.entries);
    expect(f.state.transactions.size).toBe(5);
  });

  it('lists a legacy follow-up that matches no booking', async () => {
    const f = await folder();
    const files = all().map((x) => (x.name === 'follow_up.csv' ? edit(x, (s) => s + 'b'.repeat(64) + ',Lost note\n') : x));
    const m = await planMigration(files, f.state, (e) => f.preview(e));
    expect(m.differences).toEqual(['follow_up.csv: Eintrag bbbbbbbb… passt zu keiner Buchung und hat keine Buchungsdaten.']);
  });
});

describe('migration from a picked folder', () => {
  const inFolder = (f: PickedFile, dir: string): PickedFile => ({ name: `agent-scope/${dir}/${f.name}`, bytes: f.bytes });
  const folderFiles = () => [
    inFolder(file('synthetic_data/DKB.csv'), 'input'),
    ...stateFiles().map((x) => inFolder(x, 'state')),
    inFolder(file('demo_run/workspace/category_results.csv'), 'workspace'),
  ];

  it('reads only input/, previous_input/, state/ and workspace/category_results.csv', () => {
    expect(migrationFileKind('agent-scope/input/DKB.csv')).toBe('input');
    expect(migrationFileKind('agent-scope/previous_input/DKB_2025.csv')).toBe('previous');
    expect(migrationFileKind('agent-scope/state/rules.toml')).toBe('state');
    expect(migrationFileKind('agent-scope/workspace/category_results.csv')).toBe('state');
    expect(migrationFileKind('agent-scope/state/category_results.csv')).toBeNull();
    expect(migrationFileKind('agent-scope/synthetic_data/DKB.csv')).toBeNull();
    expect(migrationFileKind('agent-scope/demo_run/state/rules.toml')).toBeNull();
    expect(migrationFileKind('agent-scope/README.md')).toBeNull();
  });

  it('migrates everything from the folder layout, with category notes', async () => {
    const f = await folder();
    const m = await planMigration(folderFiles(), f.state, (e) => f.preview(e));
    expect(m.differences).toEqual([]);
    expect(m.summary).toContain('3 Notizen zu Kategorien übernommen.');
    await f.record(m.entries);
    expect(f.state.transactions.size).toBe(5);
    expect(f.state.categoryNotes.get('Expenses')).toBe('Synthetic category summary');
    expect(f.state.categoryNotes.get('Expenses · Card-Purchase')).toBe('Synthetic manual category');
  });

  it('fills a follow-up without columns from previous_input/', async () => {
    const { legacyUid } = await import('../../src/lib/dkb/identity');
    const { parseStatement, decodeStatement } = await import('../../src/lib/dkb/statement');
    const head = new TextDecoder().decode(readFileSync(new URL('synthetic_data/DKB.csv', DIR))).split('\n').slice(0, 5).join('\n');
    const prev = `${head}\n"15.12.25";"15.12.25";"Gebucht";"Muster";"Bäckerei";"Brötchen";"Ausgang";"DE222";"-3,50";"";"";""\n`;
    const bytes = new TextEncoder().encode(prev);
    const uid = await legacyUid(parseStatement(decodeStatement(bytes)).rows[0]!);
    const files = folderFiles().map((x) => (x.name.endsWith('follow_up.csv') ? edit(x, (s) => s + `${uid},Old bakery note\n`) : x));
    files.push({ name: 'agent-scope/previous_input/DKB_2025.csv', bytes });
    const f = await folder();
    const m = await planMigration(files, f.state, (e) => f.preview(e));
    expect(m.differences).toEqual([]);
    await f.record(m.entries);
    const old = [...f.state.transactions.values()].find((t) => t.date === '2025-12-15')!;
    expect(f.state.followUps.get(old.id)).toBe('Old bakery note');
  });
});
