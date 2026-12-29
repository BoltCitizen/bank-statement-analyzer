import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// "Same purpose, same component" (Vincent, 2026-12-07): checks that stay cheap to keep.
const dir = new URL('../../src/ui/', import.meta.url);
const files = readdirSync(dir)
  .filter((n) => n.endsWith('.svelte'))
  .map((n) => ({ name: n, src: readFileSync(new URL(n, dir), 'utf8') }));

describe('consistency', () => {
  it('every dialog ends with the shared footer: what is missing left, the buttons right', () => {
    for (const f of files) {
      if (f.name === 'DialogFooter.svelte') continue;
      expect(f.src, f.name).not.toMatch(/<footer[\s>]/);
      if (/primary\(KEY\./.test(f.src)) expect(f.src, f.name).toContain('<DialogFooter');
    }
  });

  it('Kategorie with Kommentar and Nachverfolgen is one component, in both dialogs that set a category', () => {
    expect(files.filter((f) => f.src.includes('<CategoryFields')).map((f) => f.name).sort()).toEqual(['EditDialog.svelte', 'RuleEditor.svelte']);
  });

  it('the field "Kategorie" is one component, in "Bearbeiten" (also for virtual ones), the rule editor and "Aufteilen" (also a rule\'s)', () => {
    expect(files.filter((f) => /<CategoryField\s/.test(f.src)).map((f) => f.name).sort()).toEqual(['CategoryFields.svelte', 'RuleSplitDialog.svelte', 'SplitDialog.svelte']);
  });

  it('a text field for several transactions is one component: what they share, emptied takes it away, "Verschiedene" (Vincent, 2026-12-09)', () => {
    // Every Kommentar and Nachverfolgen field, with its trash icon (Vincent, 2026-12-10): "Bearbeiten", the rule editor and "Aufteilen".
    const users = files.filter((f) => f.src.includes('<NoteField')).map((f) => f.name).sort();
    expect(users).toEqual(['CategoryFields.svelte', 'RuleEditor.svelte', 'RuleSplitDialog.svelte', 'SplitDialog.svelte']);
    // "Verschiedene": the note fields, the own fields of virtual ones, and what applies in "Bearbeiten"'s Kategorie.
    // Every long text wraps in the one input for it (Vincent, 2026-12-26).
    expect(files.filter((f) => f.src.includes('<textarea')).map((f) => f.name)).toEqual(['WrapInput.svelte']);
    expect(files.filter((f) => f.src.includes("'Verschiedene'")).map((f) => f.name).sort()).toEqual(['EditDialog.svelte', 'NoteField.svelte', 'VirtualFields.svelte']);
    expect(files.filter((f) => /<span>(Kommentar|Nachverfolgen|Notiz)<\/span>\s*<(input|textarea|WrapInput)/.test(f.src)).map((f) => f.name)).toEqual([]);
  });

  it('"Exportieren" is one component, in Auswertung and on a category\'s screen (Vincent, 2026-12-27)', () => {
    expect(files.filter((f) => f.src.includes('<ExportButtons')).map((f) => f.name).sort()).toEqual(['StatCategory.svelte', 'Stats.svelte']);
    expect(files.filter((f) => f.src.includes('a.download')).map((f) => f.name)).toEqual(['ExportButtons.svelte']);
  });

  it('no screen shows a category number; the order behind them is read, never printed (Vincent, 2026-12-11)', () => {
    for (const f of files) expect(f.src, f.name).not.toMatch(/categoryNumbers\.get\(|movedNumber|mergedNumber/);
  });

  it('one rule table: in Regeln, the selection\'s list "Regel" and Bereinigen (Vincent, 2026-12-09)', () => {
    expect(files.filter((f) => f.src.includes('<RuleTable')).map((f) => f.name).sort()).toEqual(['Cleanup.svelte', 'Rules.svelte', 'SelectionList.svelte']);
  });

  it('rules sort and filter like the transactions: the same column heads and filter chips in both tables (Vincent, 2026-12-29)', () => {
    for (const part of ['<HeadButton', '<FilterChips']) expect(files.filter((f) => f.src.includes(part)).map((f) => f.name).sort(), part).toEqual(['RuleTable.svelte', 'TxTable.svelte']);
  });

  it('one list for entries in Einstellungen: "Nie gruppieren" and "Nie vorschlagen" are the same page (Vincent, 2026-12-11)', () => {
    const app = readFileSync(new URL('../../src/App.svelte', import.meta.url), 'utf8');
    expect(app.match(/<NeverList [^>]*kind="(group|suggest)"/g)?.length).toBe(2);
    // No chip lists of entries left inside Einstellungen itself.
    expect(files.find((f) => f.name === 'Settings.svelte')!.src).not.toMatch(/unignoreGroup|deleteExclusion|\{#each [^}]*(groupIgnored|exclusions)/);
  });

  it('the transactions\' selection bar has no "Löschen" and no "entfernen": deleting is in what it opens (Vincent, 2026-12-08)', () => {
    const bar = files.find((f) => f.name === 'SelectionBar.svelte')!.src;
    expect(bar).not.toMatch(/text: '[^']*(Löschen|entfernen)/);
  });

  it('columns of its own only in Bereinigen\'s "Manuell wie Regel" (Vincent, 2026-12-09, his choice): every other list is the same', () => {
    const own = (src: string) => (src.match(/<TxTable[\s\S]*?\/>/g) ?? []).some((tag) => /\{own\}|\sown=/.test(tag));
    expect(files.filter((f) => own(f.src)).map((f) => f.name)).toEqual(['Cleanup.svelte']);
  });

  it('every transaction list uses the app\'s one row context (same Kategorie, Regel, Kommentar everywhere)', () => {
    for (const f of files.filter((x) => x.src.includes('<TxTable'))) expect(f.src, f.name).toContain('ctx={app.rowContext}');
  });

  it('dates are typed in the one date field (TT.MM.JJJJ in every browser language), never the browser\'s own', () => {
    // Not even its calendar: the app's own "Datum wählen" speaks German (Vincent, 2026-12-08).
    for (const f of files) expect(f.src, f.name).not.toMatch(/type="date"|showPicker/);
  });

  it('dates are written in format.ts only, so the chosen Datumsformat holds everywhere (Vincent, 2026-12-27)', () => {
    for (const f of files) expect(f.src, f.name).not.toMatch(/reverse\(\)\.join\('\.'\)|toLocaleDateString/);
  });

  it('one icon, one meaning: the funnel filters columns, "rule" is the rules, "label" Manuell, "list" the Umsätze view', () => {
    const users = (icon: string) => files.filter((f) => new RegExp(`(name="|icon: ')${icon}['"]`).test(f.src)).map((f) => f.name).sort();
    expect(users('filter')).toEqual(['FieldMenu.svelte', 'FilterChips.svelte', 'TableSettings.svelte']); // "Filtern nach …" opens the column filter (2026-12-17)
    expect(users('rule')).toEqual(['Nav.svelte', 'SelectionBar.svelte']);
    expect(users('label')).toEqual(['SelectionBar.svelte', 'TxTable.svelte']); // "Manuell" in the column Regel (2026-12-08)
    expect(users('list')).toEqual(['Nav.svelte', 'RuleTable.svelte']); // a rule's Umsätze (2026-12-09)
    // A Vorgang, open or closed, by colour only (Vincent, 2026-12-19: no check box): no symbol for it anywhere.
    for (const icon of ['vorgangOpen', 'vorgangClosed']) expect(files.filter((f) => f.src.includes(`'${icon}'`) || f.src.includes(`"${icon}"`)).map((f) => f.name), icon).toEqual([]);
  });

  it('a category reads the same everywhere: shown through CategoryName, so a Vorgang is marked in every place', () => {
    // Vincent, 2026-12-08: a Vorgang, open or closed, looks different in the transaction lists; one component does it.
    const shows = ['CategoryField.svelte', 'CategoryPicker.svelte', 'CategorySearch.svelte', 'ColumnFilter.svelte', 'RuleTable.svelte', 'StatCategory.svelte', 'Stats.svelte', 'TxTable.svelte'];
    for (const name of shows) expect(files.find((f) => f.name === name)!.src, name).toContain('<CategoryName');
    expect(files.find((f) => f.name === 'TxTable.svelte')!.src).not.toMatch(/\{eff\?\.category/);
  });

  it('back arrows and close icons are icons, never characters', () => {
    for (const f of files) expect(f.src, f.name).not.toMatch(/aria-label="(Zurück|Schließen)"[^>]*>[←×✕]/);
  });
});
