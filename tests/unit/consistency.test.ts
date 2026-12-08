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
    expect(files.filter((f) => f.src.includes('<CategoryFields')).map((f) => f.name).sort()).toEqual(['BulkCategory.svelte', 'RuleEditor.svelte']);
  });

  it('one list of rules: in Regeln and in the selection\'s list "Regeln"', () => {
    expect(files.filter((f) => f.src.includes('<RuleList')).map((f) => f.name).sort()).toEqual(['Rules.svelte', 'SelectionList.svelte']);
  });

  it('the transactions\' selection bar has no "Löschen" and no "entfernen": deleting is in the lists it opens (Vincent, 2026-12-08)', () => {
    const bar = files.find((f) => f.name === 'SelectionBar.svelte')!.src;
    expect(bar).not.toMatch(/text: '[^']*(Löschen|entfernen)/);
  });

  it('every transaction list uses the app\'s one row context (same Kategorie, Regel, Kommentar everywhere)', () => {
    for (const f of files.filter((x) => x.src.includes('<TxTable'))) expect(f.src, f.name).toContain('ctx={app.rowContext}');
  });

  it('dates are typed in the one date field (TT.MM.JJJJ in every browser language), never the browser\'s own', () => {
    for (const f of files) if (f.name !== 'DateField.svelte') expect(f.src, f.name).not.toMatch(/type="date"/);
  });

  it('back arrows and close icons are icons, never characters', () => {
    for (const f of files) expect(f.src, f.name).not.toMatch(/aria-label="(Zurück|Schließen)"[^>]*>[←×✕]/);
  });
});
