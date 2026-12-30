import { describe, expect, it } from 'vitest';
import { byParentThenName, categoryNumbers, categoryOrder } from '../../src/lib/catsearch';
import { levelOf, numbersOf, usedVorgaenge, vorgangRepairs } from '../../src/lib/categorynumbers';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { categoryKey } from '../../src/lib/names';

describe('categories are always sorted by Name (Vincent, 2026-12-29)', () => {
  it('every level alphanumerically, whatever case and accents', () => {
    const cats = ['Ausgaben › Wohnen', 'Ausgaben › öPNV', 'Ausgaben › Raum 10', 'Ausgaben › raum 9', 'Ausgaben › Auto › Tanken', 'Arbeit'];
    expect([...categoryNumbers(cats)]).toEqual([
      ['Arbeit', '1'],
      ['Ausgaben', '2'],
      ['Ausgaben › Auto', '2.1'],
      ['Ausgaben › Auto › Tanken', '2.1.1'],
      ['Ausgaben › öPNV', '2.2'],
      ['Ausgaben › raum 9', '2.3'],
      ['Ausgaben › Raum 10', '2.4'],
      ['Ausgaben › Wohnen', '2.5'],
    ]);
  });

  it('"Nur Vorgänge": by Oberkategorie, then by Name; what lies directly in an Oberkategorie before what lies deeper', () => {
    const cats = ['Ausgaben › Urlaub › Reise 10', 'Ausgaben › Gesundheit › Zahnarzt', 'Ausgaben › Urlaub › Reise 2', 'Ausgaben › Umzug'];
    expect(cats.sort(byParentThenName)).toEqual(['Ausgaben › Umzug', 'Ausgaben › Gesundheit › Zahnarzt', 'Ausgaben › Urlaub › Reise 2', 'Ausgaben › Urlaub › Reise 10']);
  });

  it('the order older lines stored counts for nothing, and no step writes one any more', async () => {
    const base = { device: 'pc', ts: '2026-12-08T09:00:00.000Z', v: 4 };
    const old = [
      { type: 'device', name: 'PC' },
      { type: 'categorize', tx: 't1', category: 'Ausgaben › Wohnen', prev: null },
      { type: 'categorize', tx: 't2', category: 'Ausgaben › Bus', prev: null },
      { type: 'categoryNumber', category: 'Ausgaben › Wohnen', n: 1 },
      { type: 'categoryNumber', category: 'Ausgaben › Bus', n: 2 },
    ].map((e, i) => JSON.stringify({ ...base, ...e, id: `pc:${i + 1}`, seq: i + 1, action: `pc:${i + 1}` }) + '\n').join('');
    const store = new MemoryStore();
    await store.write('log/pc.jsonl', old);
    let t = Date.parse('2026-12-29T10:00:00.000Z');
    const f = new DataFolder(store, 'pc', () => new Date((t += 1000)), async () => {});
    await f.load();
    const level = () => levelOf(numbersOf(f.state), 'Ausgaben').map((c) => c.split(' › ')[1]);
    expect(level()).toEqual(['Bus', 'Wohnen']);
    await f.categorize('t3', 'Ausgaben › Essen');
    expect(level()).toEqual(['Bus', 'Essen', 'Wohnen']);
    const log = (await store.read('log/pc.jsonl'))!;
    // The older lines stay in the file as they are.
    expect(log.startsWith(old)).toBe(true);
    expect(log.slice(old.length).trim().split('\n').map((l) => JSON.parse(l).type)).toEqual(['categorize']);
    await f.undo();
    expect(level()).toEqual(['Bus', 'Wohnen']);
  });
});

describe('Vorgänge stand below the other categories of their level, sorted by Name (Vincent, 2026-12-22)', () => {
  async function open() {
    const store = new MemoryStore();
    let t = Date.parse('2026-12-16T10:00:00.000Z');
    const f = new DataFolder(store, 'pc', () => new Date((t += 1000)), async () => {});
    await f.load();
    await f.categorize('t1', 'Ausgaben › Urlaub › Hotel');
    await f.record([
      { type: 'categorize', tx: 't2', category: 'Ausgaben › Urlaub › Teneriffa 2025', prev: null },
      { type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Teneriffa 2025', state: 'closed' },
    ]);
    await f.record([
      { type: 'categorize', tx: 't3', category: 'Ausgaben › Urlaub › Rom 2026', prev: null },
      { type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Rom 2026', state: 'open' },
    ]);
    return f;
  }
  const level = (f: DataFolder) => levelOf(numbersOf(f.state), 'Ausgaben › Urlaub');

  it('a new Vorgang goes to its place by Name; undo restores the order', async () => {
    const f = await open();
    expect(level(f)).toEqual(['Ausgaben › Urlaub › Hotel', 'Ausgaben › Urlaub › Rom 2026', 'Ausgaben › Urlaub › Teneriffa 2025']);
    await f.record([
      { type: 'categorize', tx: 't4', category: 'Ausgaben › Urlaub › Mallorca 2026', prev: null },
      { type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Mallorca 2026', state: 'open' },
    ]);
    expect(level(f)).toEqual(['Ausgaben › Urlaub › Hotel', 'Ausgaben › Urlaub › Mallorca 2026', 'Ausgaben › Urlaub › Rom 2026', 'Ausgaben › Urlaub › Teneriffa 2025']);
    await f.undo();
    expect(level(f)).toEqual(['Ausgaben › Urlaub › Hotel', 'Ausgaben › Urlaub › Rom 2026', 'Ausgaben › Urlaub › Teneriffa 2025']);
  });

  it('a new plain category goes to its place by Name above the Vorgänge; an existing one marked as Vorgang moves below, and back', async () => {
    const f = await open();
    await f.categorize('t4', 'Ausgaben › Urlaub › Flug');
    expect(level(f)).toEqual(['Flug', 'Hotel', 'Rom 2026', 'Teneriffa 2025'].map((c) => `Ausgaben › Urlaub › ${c}`));
    await f.record([{ type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Hotel', state: 'open' }]);
    expect(level(f)).toEqual(['Flug', 'Hotel', 'Rom 2026', 'Teneriffa 2025'].map((c) => `Ausgaben › Urlaub › ${c}`));
    await f.record([{ type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Hotel', state: null }]);
    expect(level(f)).toEqual(['Flug', 'Hotel', 'Rom 2026', 'Teneriffa 2025'].map((c) => `Ausgaben › Urlaub › ${c}`));
  });

  it('a Vorgang that loses its last use is none any more, in the same step (Vincent, 2026-12-26); undo restores it', async () => {
    const f = await open();
    const rom = categoryKey('Ausgaben › Urlaub › Rom 2026');
    await f.categorize('t3', 'Ausgaben › Urlaub › Hotel');
    expect(f.state.vorgaenge.has(rom)).toBe(false);
    await f.undo();
    expect(f.state.vorgaenge.get(rom)?.closed).toBe(false);
    // Used again after it was gone, it is a plain category.
    await f.categorize('t3', 'Ausgaben › Urlaub › Hotel');
    await f.categorize('t3', 'Ausgaben › Urlaub › Rom 2026');
    expect(f.state.vorgaenge.has(rom)).toBe(false);
  });

  it('a mark an older step left on a category that is gone counts for nothing, and the next step deletes it', async () => {
    const f = await open();
    const old = categoryKey('Ausgaben › Urlaub › Alt');
    f.state.vorgaenge.set(old, { category: 'Ausgaben › Urlaub › Alt', closed: false });
    expect([...usedVorgaenge(f.state, numbersOf(f.state)).values()].map((v) => v.category)).toEqual(['Ausgaben › Urlaub › Teneriffa 2025', 'Ausgaben › Urlaub › Rom 2026']);
    expect(vorgangRepairs(f.state)).toEqual([{ type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Alt', state: null }]);
  });

  it('numbers in a Name count as numbers, the plain ones above the Vorgänge', () => {
    const cats = ['Reise 10', 'Zug', 'Reise 2', 'auto', 'Bus 10', 'Bus 9'].map((c) => `Ausgaben › ${c}`);
    const vorgaenge = new Set(['Ausgaben › Reise 10', 'Ausgaben › Reise 2', 'Ausgaben › auto'].map(categoryKey));
    expect(levelOf(categoryNumbers(cats, vorgaenge), 'Ausgaben')).toEqual(['Bus 9', 'Bus 10', 'Zug', 'auto', 'Reise 2', 'Reise 10'].map((c) => `Ausgaben › ${c}`));
  });
});

describe('"Sonstige" stands last of the categories, above the Vorgänge (Vincent, 2026-12-30)', () => {
  const sorted = (cats: string[], desc = false, vorgaenge: string[] = []) => {
    const order = categoryOrder((p) => vorgaenge.includes(p));
    return [...cats].sort((a, b) => order(a, b, desc));
  };

  it('by whole path, with what lies below it, also Z–A', () => {
    const cats = ['Ausgaben › Sonstige › Alt', 'Ausgaben › Wohnen', 'Sonstige', 'Ausgaben › Sonstige', 'Ausgaben', 'Ausgaben › Auto', 'Urlaub'];
    expect(sorted(cats)).toEqual(['Ausgaben', 'Ausgaben › Auto', 'Ausgaben › Wohnen', 'Ausgaben › Sonstige', 'Ausgaben › Sonstige › Alt', 'Urlaub', 'Sonstige']);
    expect(sorted(cats, true)).toEqual(['Urlaub', 'Ausgaben › Wohnen', 'Ausgaben › Auto', 'Ausgaben › Sonstige › Alt', 'Ausgaben › Sonstige', 'Ausgaben', 'Sonstige']);
  });

  it('whatever its case; a Name that only begins so keeps its place', () => {
    expect(sorted(['sonstige', 'Zug', 'Sonstige Reisen', 'Auto'])).toEqual(['Auto', 'Sonstige Reisen', 'Zug', 'sonstige']);
  });

  it('a Vorgang "Sonstige" is the last Vorgang; both directions keep the groups', () => {
    const path = (names: string[]) => names.map((c) => `Ausgaben › ${c}`);
    const cats = path(['Zug', 'Sonstige', 'Rom 2026', 'Auto', 'Alt 2025']);
    const vorgaenge = path(['Rom 2026', 'Alt 2025']);
    const numbers = (c: string[], v: string[]) => levelOf(categoryNumbers(c, new Set(v.map(categoryKey))), 'Ausgaben');
    const want = path(['Auto', 'Zug', 'Sonstige', 'Alt 2025', 'Rom 2026']);
    expect(numbers(cats, vorgaenge)).toEqual(want);
    expect(sorted(cats, false, vorgaenge)).toEqual(want);
    expect(sorted(cats, true, vorgaenge)).toEqual(path(['Zug', 'Auto', 'Sonstige', 'Rom 2026', 'Alt 2025']));
    const withOther = [...vorgaenge, 'Ausgaben › Sonstige'];
    const last = path(['Auto', 'Zug', 'Alt 2025', 'Rom 2026', 'Sonstige']);
    expect(numbers(cats, withOther)).toEqual(last);
    expect(sorted(cats, false, withOther)).toEqual(last);
  });
});
