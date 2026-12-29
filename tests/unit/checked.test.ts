import { describe, expect, it } from 'vitest';
import { LOG_FORMAT } from '../../src/lib/log/types';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { barTurnsOn, changesCategories, checkLines, checkStateOf, movedChecks, type CheckState } from '../../src/lib/checked';
import { within } from '../../src/lib/catmerge';

async function folder() {
  const store = new MemoryStore();
  const f = new DataFolder(store, 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  return { f, store };
}

describe('"Geprüft" (Vincent, 2026-12-08)', () => {
  it('holds only for the category it was checked with; a check with another one counts as not checked', () => {
    expect(checkStateOf(undefined, 'Ausgaben › Essen', false)).toBe('no');
    expect(checkStateOf('Ausgaben › Essen', 'Ausgaben › Essen', false)).toBe('yes');
    expect(checkStateOf('Ausgaben › Essen', 'ausgaben ›  essen', false)).toBe('yes'); // the same name, spelled otherwise
    // No resting check any more (Vincent, 2026-12-12): one with another category, not yet taken back, is "Nein".
    expect(checkStateOf('Ausgaben › Essen', 'Ausgaben › Urlaub', false)).toBe('no');
    expect(checkStateOf(null, 'Ausgaben › Essen', false)).toBe('no'); // checked without a category, before that was refused
    // Without a category there is nothing to check (Vincent, 2026-12-11), whatever was checked before.
    expect(checkStateOf(undefined, null, false)).toBe('uncategorized');
    expect(checkStateOf('Ausgaben › Essen', null, false)).toBe('uncategorized');
    expect(checkStateOf(null, null, false)).toBe('uncategorized');
    expect(checkStateOf('Ausgaben › Essen', 'Ausgaben › Essen', true)).toBe('locked'); // an open follow-up locks it
  });

  it('writes one line per transaction; locked ones and those without a category are left out', () => {
    const states: Record<string, CheckState> = { a: 'no', b: 'yes', c: 'no', d: 'locked', e: 'uncategorized' };
    const cat = (tx: string) => (tx === 'e' ? null : `Kategorie ${tx}`);
    expect(checkLines(['a', 'b', 'c', 'd', 'e'], true, (tx) => states[tx]!, cat)).toEqual([
      { type: 'check', tx: 'a', checked: true, category: 'Kategorie a' },
      { type: 'check', tx: 'c', checked: true, category: 'Kategorie c' },
    ]);
    expect(checkLines(['a', 'b', 'c', 'd', 'e'], false, (tx) => states[tx]!, cat)).toEqual([{ type: 'check', tx: 'b', checked: false }]);
  });

  it('the bar checks the marked ones, or takes the checks back when all are checked; nothing when all are locked', () => {
    const states: Record<string, CheckState> = { a: 'no', b: 'yes', d: 'locked', e: 'uncategorized' };
    const st = (tx: string) => states[tx]!;
    expect(barTurnsOn(['a', 'b'], st)).toBe(true);
    expect(barTurnsOn(['b', 'd'], st)).toBe(false);
    expect(barTurnsOn(['d'], st)).toBeNull();
    expect(barTurnsOn(['d', 'e'], st)).toBeNull(); // none has a category or all are locked
    expect(barTurnsOn(['e', 'a'], st)).toBe(true);
    expect(barTurnsOn(['e', 'b'], st)).toBe(false);
    expect(barTurnsOn([], st)).toBeNull();
  });

  it('a new follow-up takes it back; closing it does not bring it back; "Rückgängig" of the follow-up does', async () => {
    const { f } = await folder();
    await f.record([{ type: 'check', tx: 't1', checked: true, category: 'Ausgaben › Essen' }]);
    expect(f.state.checks.get('t1')).toBe('Ausgaben › Essen');
    await f.record([{ type: 'followup', tx: 't1', note: 'Beleg suchen', due: null }]);
    expect(f.state.checks.has('t1')).toBe(false);
    await f.undo();
    expect(f.state.checks.get('t1')).toBe('Ausgaben › Essen');
    await f.record([{ type: 'followup', tx: 't1', note: 'Beleg suchen', due: null }]);
    await f.record([{ type: 'followup', tx: 't1', note: 'Beleg suchen', due: null, done: true }]);
    expect(f.state.checks.has('t1')).toBe(false);
    await f.record([{ type: 'check', tx: 't1', checked: true, category: 'Ausgaben › Essen' }]);
    expect(f.state.checks.get('t1')).toBe('Ausgaben › Essen');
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
    await f.record([{ type: 'check', tx: 'k1f3a9', checked: true, category: 'Ausgaben › Lebensmittel' }]);
    await f.record([{ type: 'check', tx: 'k1f3a9', checked: false }]);
    const lines = ((await store.read('log/handy.jsonl')) ?? '').trim().split('\n').slice(1).map((l) => JSON.parse(l));
    expect(lines.map(({ type, tx, checked, category, v }) => ({ type, tx, checked, category, v }))).toEqual([
      { type: 'check', tx: 'k1f3a9', checked: true, category: 'Ausgaben › Lebensmittel', v: LOG_FORMAT },
      { type: 'check', tx: 'k1f3a9', checked: false, category: undefined, v: LOG_FORMAT },
    ]);
  });

  it('moves along with a renamed, moved or merged category', () => {
    const checks = new Map<string, string | null>([
      ['t1', 'Ausgaben › Urlaub'],
      ['t2', 'Ausgaben › Urlaub › Teneriffa'],
      ['t3', 'Ausgaben › Essen'],
      ['t4', null],
    ]);
    const path = 'Ausgaben › Urlaub';
    const next = 'Ausgaben › Reisen';
    expect(movedChecks(checks, (c) => within(c, path), (c) => next + c.slice(path.length))).toEqual([
      { type: 'check', tx: 't1', checked: true, category: 'Ausgaben › Reisen' },
      { type: 'check', tx: 't2', checked: true, category: 'Ausgaben › Reisen › Teneriffa' },
    ]);
  });
});

describe('"Geprüft" stays gone once its category changed (Vincent, 2026-12-12: "bleibt er weg")', () => {
  const cells = { Buchungsdatum: '15.06.26', 'Betrag (€)': '-15,00', 'Zahlungsempfänger*in': 'Kiosk', Verwendungszweck: 'Bar' };
  const kiosk = (vid: string) => ({ type: 'virtual' as const, vid, cells, comment: '' });
  const check = (tx: string, category: string | null) => ({ type: 'check' as const, tx, checked: true, category });
  const rule = (category: string, pos = 0) => ({ type: 'rule' as const, rule: 'r0', when: 'verwendungszweck is "Bar"', category, comment: '', pos });

  it('a rule or "Manuell" changing the category takes it back in the same step; it stays gone when the category comes back', async () => {
    const { f } = await folder();
    await f.record([kiosk('v1'), kiosk('v2'), kiosk('v3')]);
    await f.record([rule('Essen')]);
    await f.record([check('v1', 'Essen'), check('v2', 'Essen'), check('v3', 'Essen')]);
    await f.record([{ type: 'categorize', tx: 'v1', category: 'Urlaub', prev: null }]);
    expect(f.state.checks.has('v1')).toBe(false);
    expect(f.state.checks.get('v2')).toBe('Essen'); // untouched
    await f.record([{ type: 'categorize', tx: 'v1', category: null, prev: null }]); // back to the rule's "Essen"
    expect(f.state.checks.has('v1')).toBe(false); // never back by itself
    await f.record([rule('Lebensmittel')]);
    expect(f.state.checks.has('v2')).toBe(false);
    expect(f.state.checks.has('v3')).toBe(false);
    await f.record([rule('Essen')]);
    expect(f.state.checks.size).toBe(0);
  });

  it('"Rückgängig" of that step brings it back (his choice); the same category again changes nothing', async () => {
    const { f } = await folder();
    await f.record([kiosk('v1')]);
    await f.record([rule('Essen')]);
    await f.record([check('v1', 'Essen')]);
    await f.record([{ type: 'categorize', tx: 'v1', category: 'Essen', prev: null }]); // the same category by hand
    expect(f.state.checks.get('v1')).toBe('Essen');
    await f.record([rule('Urlaub')]);
    expect(f.state.checks.has('v1')).toBe(true); // the manual "Essen" wins over the rule
    await f.record([{ type: 'categorize', tx: 'v1', category: 'Urlaub', prev: null }]);
    expect(f.state.checks.has('v1')).toBe(false);
    await f.undo();
    expect(f.state.checks.get('v1')).toBe('Essen');
  });

  it('a check left with another category (older app, other device) falls away with the next step that can change one and stays gone (his choice)', async () => {
    const { f } = await folder();
    await f.record([kiosk('v1'), kiosk('v2')]);
    await f.record([rule('Essen')]);
    // As an older app wrote it: checked with "Urlaub", then the category changed without a line taking it back.
    await f.record([check('v1', 'Urlaub'), check('v2', null)]);
    expect(f.state.checks.size).toBe(2); // a step of checks only changes no category, so nothing is repaired
    await f.record([{ type: 'categoryNote', category: 'Essen', note: 'Notiz' }]); // neither does a note
    expect(f.state.checks.size).toBe(2);
    await f.record([{ type: 'categorize', tx: 'v1', category: 'Urlaub', prev: null }]); // brings "Urlaub" back …
    expect(f.state.checks.has('v1')).toBe(false); // … but the old check is gone first
    expect(f.state.checks.has('v2')).toBe(false); // and the one given without a category
  });

  it('leaves checks of transactions the state doesn\'t know alone', async () => {
    const { f } = await folder();
    await f.record([check('t-unbekannt', 'Essen')]);
    await f.record([kiosk('v1')]);
    expect(f.state.checks.get('t-unbekannt')).toBe('Essen');
  });

  it('only steps that can change a category need the repairs', () => {
    expect(changesCategories([check('v1', 'Essen')])).toBe(false);
    expect(changesCategories([{ type: 'view', table: {} as never }, { type: 'categoryNote', category: 'Essen', note: 'x' }])).toBe(false);
    expect(changesCategories([check('v1', 'Essen'), { type: 'categorize', tx: 'v1', category: 'Essen', prev: null }])).toBe(true);
    expect(changesCategories([{ type: 'followup', tx: 'v1', note: 'Beleg', due: null }])).toBe(true); // rules can look at it
  });
});
