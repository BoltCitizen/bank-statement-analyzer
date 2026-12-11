import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { barTurnsOn, checkLines, checkStateOf, movedChecks, type CheckState } from '../../src/lib/checked';
import { within } from '../../src/lib/catmerge';

async function folder() {
  const store = new MemoryStore();
  const f = new DataFolder(store, 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  return { f, store };
}

describe('"Geprüft" (Vincent, 2026-12-08)', () => {
  it('holds only for the category it was checked with; a changed category rests, the same one again holds', () => {
    expect(checkStateOf(undefined, 'Ausgaben · Essen', false)).toBe('no');
    expect(checkStateOf('Ausgaben · Essen', 'Ausgaben · Essen', false)).toBe('yes');
    expect(checkStateOf('Ausgaben · Essen', 'ausgaben ·  essen', false)).toBe('yes'); // the same name, spelled otherwise
    expect(checkStateOf('Ausgaben · Essen', 'Ausgaben · Urlaub', false)).toBe('rests');
    expect(checkStateOf(null, 'Ausgaben · Essen', false)).toBe('rests'); // checked without a category, before that was refused
    // Without a category there is nothing to check (Vincent, 2026-12-11), whatever was checked before.
    expect(checkStateOf(undefined, null, false)).toBe('uncategorized');
    expect(checkStateOf('Ausgaben · Essen', null, false)).toBe('uncategorized');
    expect(checkStateOf(null, null, false)).toBe('uncategorized');
    expect(checkStateOf('Ausgaben · Essen', 'Ausgaben · Essen', true)).toBe('locked'); // an open follow-up locks it
  });

  it('writes one line per transaction; locked ones and those without a category are left out, a resting one is checked again with its category now', () => {
    const states: Record<string, CheckState> = { a: 'no', b: 'yes', c: 'rests', d: 'locked', e: 'uncategorized' };
    const cat = (tx: string) => (tx === 'e' ? null : `Kategorie ${tx}`);
    expect(checkLines(['a', 'b', 'c', 'd', 'e'], true, (tx) => states[tx]!, cat)).toEqual([
      { type: 'check', tx: 'a', checked: true, category: 'Kategorie a' },
      { type: 'check', tx: 'c', checked: true, category: 'Kategorie c' },
    ]);
    expect(checkLines(['a', 'b', 'c', 'd', 'e'], false, (tx) => states[tx]!, cat)).toEqual([
      { type: 'check', tx: 'b', checked: false },
      { type: 'check', tx: 'c', checked: false },
    ]);
  });

  it('the bar checks the marked ones, or takes the checks back when all are checked; nothing when all are locked', () => {
    const states: Record<string, CheckState> = { a: 'no', b: 'yes', c: 'rests', d: 'locked', e: 'uncategorized' };
    const st = (tx: string) => states[tx]!;
    expect(barTurnsOn(['a', 'b'], st)).toBe(true);
    expect(barTurnsOn(['c', 'b'], st)).toBe(true); // a resting check is not checked
    expect(barTurnsOn(['b', 'd'], st)).toBe(false);
    expect(barTurnsOn(['d'], st)).toBeNull();
    expect(barTurnsOn(['d', 'e'], st)).toBeNull(); // none has a category or all are locked
    expect(barTurnsOn(['e', 'a'], st)).toBe(true);
    expect(barTurnsOn(['e', 'b'], st)).toBe(false);
    expect(barTurnsOn([], st)).toBeNull();
  });

  it('a new follow-up takes it back; "Erledigt" does not bring it back; "Rückgängig" of the follow-up does', async () => {
    const { f } = await folder();
    await f.record([{ type: 'check', tx: 't1', checked: true, category: 'Ausgaben · Essen' }]);
    expect(f.state.checks.get('t1')).toBe('Ausgaben · Essen');
    await f.record([{ type: 'followup', tx: 't1', note: 'Beleg suchen', due: null }]);
    expect(f.state.checks.has('t1')).toBe(false);
    await f.undo();
    expect(f.state.checks.get('t1')).toBe('Ausgaben · Essen');
    await f.record([{ type: 'followup', tx: 't1', note: 'Beleg suchen', due: null }]);
    await f.record([{ type: 'followup', tx: 't1', note: 'Beleg suchen', due: null, done: true }]);
    expect(f.state.checks.has('t1')).toBe(false);
    await f.record([{ type: 'check', tx: 't1', checked: true, category: 'Ausgaben · Essen' }]);
    expect(f.state.checks.get('t1')).toBe('Ausgaben · Essen');
    await f.record([{ type: 'check', tx: 't1', checked: false }]);
    expect(f.state.checks.has('t1')).toBe(false);
  });

  it('is one step for "Rückgängig", also when steps are still being written', async () => {
    const { f } = await folder();
    const first = f.record([{ type: 'check', tx: 't1', checked: true, category: null }]);
    const second = f.record([{ type: 'check', tx: 't2', checked: true, category: null }]);
    await f.undo(); // waits for both, then takes back the newest
    await Promise.all([first, second]);
    expect([...f.state.checks.keys()]).toEqual(['t1']);
  });

  it('writes the lines shown to Vincent', async () => {
    const { f, store } = await folder();
    await f.record([{ type: 'check', tx: 'k1f3a9', checked: true, category: 'Ausgaben · Lebensmittel' }]);
    await f.record([{ type: 'check', tx: 'k1f3a9', checked: false }]);
    const lines = ((await store.read('log/handy.jsonl')) ?? '').trim().split('\n').slice(1).map((l) => JSON.parse(l));
    expect(lines.map(({ type, tx, checked, category, v }) => ({ type, tx, checked, category, v }))).toEqual([
      { type: 'check', tx: 'k1f3a9', checked: true, category: 'Ausgaben · Lebensmittel', v: 3 },
      { type: 'check', tx: 'k1f3a9', checked: false, category: undefined, v: 3 },
    ]);
  });

  it('moves along with a renamed, moved or merged category', () => {
    const checks = new Map<string, string | null>([
      ['t1', 'Ausgaben · Urlaub'],
      ['t2', 'Ausgaben · Urlaub · Teneriffa'],
      ['t3', 'Ausgaben · Essen'],
      ['t4', null],
    ]);
    const path = 'Ausgaben · Urlaub';
    const next = 'Ausgaben · Reisen';
    expect(movedChecks(checks, (c) => within(c, path), (c) => next + c.slice(path.length))).toEqual([
      { type: 'check', tx: 't1', checked: true, category: 'Ausgaben · Reisen' },
      { type: 'check', tx: 't2', checked: true, category: 'Ausgaben · Reisen · Teneriffa' },
    ]);
  });
});
