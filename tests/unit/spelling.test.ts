import { describe, expect, it } from 'vitest';
import { mergeLogs } from '../../src/lib/log/merge';
import type { LogEntry } from '../../src/lib/log/types';
import { canonicalCategory } from '../../src/lib/names';
import { knownCategoriesOf, numbersOf } from '../../src/lib/categorynumbers';

// Vincent (2026-12-16): "Unter Kategorien, ich wähle eine Subkategorie aus, kann sie aber nicht zum Vorgang machen".
// A level in two spellings split the tree; the second spelling had no number, so its screen greyed "Vorgang" out.
let seq = 0;
const line = (o: object): LogEntry => {
  seq++;
  return { v: 4, id: `h:${seq}`, device: 'h', seq, ts: `2026-01-01T10:00:${String(seq).padStart(2, '0')}.000Z`, action: `h:${seq}`, ...o } as LogEntry;
};
const rule = (rule: string, category: string, pos: number, extra = {}) => line({ type: 'rule', rule, when: 'betrag < 0', category, comment: '', pos, ...extra });

describe('one spelling per category level', () => {
  it('reads a level written in two spellings as one, in the spelling of the newest line', () => {
    const st = mergeLogs([[rule('a', 'Ausgaben › KFZ', 0), line({ type: 'categorize', tx: 't1', category: 'ausgaben › kfz › Tanken', prev: null })]]);
    expect(st.rules[0]!.category).toBe('ausgaben › kfz');
    expect(st.tx.get('t1')!.category).toBe('ausgaben › kfz › Tanken');
    const numbers = numbersOf(st);
    expect([...numbers.keys()]).toEqual(['ausgaben', 'ausgaben › kfz', 'ausgaben › kfz › Tanken']);
    expect(knownCategoriesOf(st)).toEqual(['ausgaben › kfz', 'ausgaben › kfz › Tanken']);
  });

  it('keeps a renamed spelling ("Name ändern" may change only the case); lines taking it away and undone ones do not count', () => {
    const before = rule('a', 'Ausgaben › Kfz', 0);
    const renamed = rule('a', 'Ausgaben › KFZ', 0);
    const st = mergeLogs([[
      before,
      renamed,
      line({ type: 'categoryNumber', category: 'Ausgaben › Kfz', n: null }),
      line({ type: 'categoryVorgang', category: 'Ausgaben › kfz', state: null }),
      rule('b', 'ausgaben › kfz', 1, { deleted: true }),
    ]]);
    expect(st.rules.map((r) => r.category)).toEqual(['Ausgaben › KFZ']);
    const undone = mergeLogs([[before, renamed, line({ type: 'undo', undoes: renamed.action })]]);
    expect(undone.rules.map((r) => r.category)).toEqual(['Ausgaben › Kfz']);
  });

  it('a new category below an existing level takes its spelling', () => {
    expect(canonicalCategory('ausgaben › kfz › tanken', ['Ausgaben › KFZ', 'Einnahmen'])).toBe('Ausgaben › KFZ › Tanken');
    expect(canonicalCategory('Neu › Sub', ['Ausgaben › KFZ'])).toBe('Neu › Sub');
  });
});
