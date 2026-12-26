import { describe, expect, it } from 'vitest';
import { LOG_FORMAT } from '../../src/lib/log/types';
import { categoryNumbers } from '../../src/lib/catsearch';
import { dropNumbers, levelOf, numberRepairs, numbersOf, usedVorgaenge } from '../../src/lib/categorynumbers';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { categoryKey } from '../../src/lib/names';

describe('fixed category numbers (Vincent, 2026-12-08)', () => {
  const known = ['Ausgaben › Wohnen', 'Ausgaben › BVE', 'Freizeit › Sport & Gesundheit'];

  it('without stored numbers: the automatic ones of the older lines', () => {
    expect(Object.fromEntries(categoryNumbers(known))).toEqual({
      Ausgaben: '1',
      'Ausgaben › BVE': '1.1',
      'Ausgaben › Wohnen': '1.2',
      Freizeit: '2',
      'Freizeit › Sport & Gesundheit': '2.1',
    });
  });

  it('a new category gets the lowest free number and moves nobody', () => {
    const nrs = categoryNumbers([...known, 'Ausgaben › Arzt', 'Arbeit'], { stored: new Map(), legacy: known });
    expect(nrs.get('Ausgaben › BVE')).toBe('1.1');
    expect(nrs.get('Ausgaben › Wohnen')).toBe('1.2');
    expect(nrs.get('Ausgaben › Arzt')).toBe('1.3');
    expect(nrs.get('Arbeit')).toBe('3');
  });

  it('a stored number wins; the children follow their parent; null takes it away', () => {
    const stored = new Map<string, number | null>([
      [categoryKey('Ausgaben'), 5],
      [categoryKey('Ausgaben › Wohnen'), null],
    ]);
    const nrs = categoryNumbers(known, { stored, legacy: known });
    // "Ausgaben" goes after "Freizeit" (2), and the level has no gap: 1, 2.
    expect(nrs.get('Freizeit')).toBe('1');
    expect(nrs.get('Ausgaben')).toBe('2');
    expect(nrs.get('Ausgaben › BVE')).toBe('2.1');
    expect(nrs.get('Ausgaben › Wohnen')).toBe('2.2'); // without a number: the next one
    expect([...nrs.values()]).toEqual(['1', '1.1', '2', '2.1', '2.2']); // in number order
  });

  it('two siblings with one number (two devices at once): the first by name comes first', () => {
    const stored = new Map<string, number | null>([
      [categoryKey('Ausgaben › BVE'), 2],
      [categoryKey('Ausgaben › Wohnen'), 2],
    ]);
    const nrs = categoryNumbers(known, { stored, legacy: [] });
    expect(nrs.get('Ausgaben › BVE')).toBe('1.1');
    expect(nrs.get('Ausgaben › Wohnen')).toBe('1.2');
  });

  it('no gaps (Vincent, 2026-12-08: "6 hätte zur 5 werden sollen"): a category no longer in use leaves none', () => {
    // Older lines knew a third category between the two: it is not in use any more.
    const nrs = categoryNumbers(known, { stored: new Map([[categoryKey('Ausgaben › Wohnen'), 6]]), legacy: [...known, 'Ausgaben › Kfz'] });
    expect(nrs.get('Ausgaben › BVE')).toBe('1.1');
    expect(nrs.get('Ausgaben › Wohnen')).toBe('1.2');
  });
});

describe('numbers in the log', () => {
  const base = { device: 'pc', ts: '2026-12-08T09:00:00.000Z' };
  const old = [
    { ...base, id: 'pc:1', seq: 1, action: 'pc:1', type: 'device', name: 'PC', v: 2 },
    { ...base, id: 'pc:2', seq: 2, action: 'pc:2', type: 'categorize', tx: 't1', category: 'Ausgaben · Wohnen', prev: null, v: 2 },
    { ...base, id: 'pc:3', seq: 3, action: 'pc:3', type: 'categorize', tx: 't2', category: 'Ausgaben · BVE', prev: null, v: 2 },
  ];

  async function open() {
    const store = new MemoryStore();
    await store.write('log/pc.jsonl', old.map((e) => JSON.stringify(e) + '\n').join(''));
    let t = Date.parse('2026-12-08T10:00:00.000Z');
    const f = new DataFolder(store, 'pc', () => new Date((t += 1000)), async () => {});
    await f.load();
    return { store, f };
  }
  const lines = async (store: MemoryStore) => (await store.read('log/pc.jsonl'))!.trim().split('\n').map((l) => JSON.parse(l));

  it('categories of the older lines keep their numbers; a new one gets the lowest free one, written with its step', async () => {
    const { store, f } = await open();
    expect(numbersOf(f.state).get('Ausgaben › Wohnen')).toBe('1.2');
    await f.categorize('t3', 'Ausgaben › Arzt');
    const nrs = numbersOf(f.state);
    expect([nrs.get('Ausgaben › BVE'), nrs.get('Ausgaben › Wohnen'), nrs.get('Ausgaben › Arzt')]).toEqual(['1.1', '1.2', '1.3']);
    const written = (await lines(store)).slice(3);
    expect(written).toMatchObject([
      { type: 'categorize', tx: 't3', category: 'Ausgaben › Arzt', action: 'pc:4' },
      { type: 'categoryNumber', category: 'Ausgaben › Arzt', n: 3, action: 'pc:4', v: LOG_FORMAT },
    ]);
    // A known category brings no number line.
    await f.categorize('t4', 'Ausgaben › Arzt');
    expect((await lines(store)).at(-1)).toMatchObject({ type: 'categorize', tx: 't4' });
  });

  it('a new category under a new parent: both levels get their numbers', async () => {
    const { store, f } = await open();
    await f.categorize('t3', 'Freizeit › Sport & Gesundheit');
    expect((await lines(store)).slice(4).map((e) => [e.category, e.n])).toEqual([
      ['Freizeit', 2],
      ['Freizeit › Sport & Gesundheit', 1],
    ]);
  });

  it('a move below a new Oberkategorie: the new level gets the number the moved one leaves free', async () => {
    // What app.moveCategory writes for "Ausgaben › Wohnen" (1.2) → "Ausgaben › Haus › Wohnen".
    const { store, f } = await open();
    await f.record([
      { type: 'categorize', tx: 't1', category: 'Ausgaben › Haus › Wohnen', prev: 'pc:2' },
      { type: 'categoryNumber', category: 'Ausgaben › Wohnen', n: null },
      { type: 'categoryNumber', category: 'Ausgaben › Haus › Wohnen', n: 1 },
    ]);
    expect((await lines(store)).slice(3).map((e) => [e.type, e.category, e.n])).toEqual([
      ['categorize', 'Ausgaben › Haus › Wohnen', undefined],
      ['categoryNumber', 'Ausgaben › Wohnen', null],
      ['categoryNumber', 'Ausgaben › Haus › Wohnen', 1],
      ['categoryNumber', 'Ausgaben › Haus', 2],
    ]);
    expect(numbersOf(f.state).get('Ausgaben › Haus › Wohnen')).toBe('1.2.1');
  });

  it('undo takes the number back with its step', async () => {
    const { f } = await open();
    await f.categorize('t3', 'Arbeit');
    expect(f.state.numbers.get(categoryKey('Arbeit'))).toBe(2);
    await f.undo();
    expect(f.state.numbers.has(categoryKey('Arbeit'))).toBe(false);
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

  it('a new plain category comes last above the Vorgänge; an existing one marked as Vorgang moves below, and back', async () => {
    const f = await open();
    await f.categorize('t4', 'Ausgaben › Urlaub › Flug');
    expect(level(f)).toEqual(['Hotel', 'Flug', 'Rom 2026', 'Teneriffa 2025'].map((c) => `Ausgaben › Urlaub › ${c}`));
    await f.record([{ type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Hotel', state: 'open' }]);
    expect(level(f)).toEqual(['Flug', 'Hotel', 'Rom 2026', 'Teneriffa 2025'].map((c) => `Ausgaben › Urlaub › ${c}`));
    expect(numberRepairs(f.state)).toEqual([]);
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
    expect(numberRepairs(f.state)).toEqual([{ type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Alt', state: null }]);
  });

  it('numbers in a Name count as numbers, whatever order is stored', () => {
    const cats = ['Reise 10', 'Zug', 'Reise 2', 'auto'].map((c) => `Ausgaben › ${c}`);
    const stored = new Map<string, number | null>(cats.map((c, i) => [categoryKey(c), i + 1]));
    const vorgaenge = new Set(['Ausgaben › Reise 10', 'Ausgaben › Reise 2', 'Ausgaben › auto'].map(categoryKey));
    expect(levelOf(categoryNumbers(cats, { stored, legacy: [] }, vorgaenge), 'Ausgaben')).toEqual(['Zug', 'auto', 'Reise 2', 'Reise 10'].map((c) => `Ausgaben › ${c}`));
  });
});

describe('a category that is gone leaves no gap (Vincent, 2026-12-08: "6 hätte zur 5 werden sollen")', () => {
  const base = { device: 'pc', ts: '2026-12-08T09:00:00.000Z', v: 4 };
  // Ausgaben (1) with A, B, C, D (1.1 to 1.4) and C › X (1.3.1); Einnahmen (2) with Gehalt (2.1). Rule r1 gives D.
  const cats: [string, number][] = [['Ausgaben', 1], ['Ausgaben › A', 1], ['Ausgaben › B', 2], ['Ausgaben › C', 3], ['Ausgaben › C › X', 1], ['Ausgaben › D', 4], ['Einnahmen', 2], ['Einnahmen › Gehalt', 1]];
  const uses: [string, string][] = [['t1', 'Ausgaben › A'], ['t2', 'Ausgaben › B'], ['t3', 'Ausgaben › C'], ['t4', 'Ausgaben › C'], ['t5', 'Ausgaben › C › X'], ['t7', 'Einnahmen › Gehalt']];
  const seed = [
    { type: 'device', name: 'PC' },
    ...uses.map(([tx, category]) => ({ type: 'categorize', tx, category, prev: null })),
    { type: 'rule', rule: 'r1', when: 'verwendungszweck contains "D"', category: 'Ausgaben › D', comment: '', pos: 0 },
    ...cats.map(([category, n]) => ({ type: 'categoryNumber', category, n })),
  ].map((e, i) => ({ ...base, ...e, id: `pc:${i + 1}`, seq: i + 1, action: `pc:${i + 1}` }));

  async function open(extra: object[] = []) {
    const store = new MemoryStore();
    const lines = [...seed, ...extra.map((e, i) => ({ ...base, ...e, id: `pc:${seed.length + i + 1}`, seq: seed.length + i + 1, action: `pc:${seed.length + i + 1}` }))];
    await store.write('log/pc.jsonl', lines.map((e) => JSON.stringify(e) + '\n').join(''));
    let t = Date.parse('2026-12-08T10:00:00.000Z');
    const f = new DataFolder(store, 'pc', () => new Date((t += 1000)), async () => {});
    await f.load();
    const written = async () => (await store.read('log/pc.jsonl'))!.trim().split('\n').slice(lines.length).map((l) => JSON.parse(l));
    return { f, written };
  }
  const level = (f: DataFolder) => Object.fromEntries([...numbersOf(f.state)].filter(([c]) => c.startsWith('Ausgaben › ') && !c.includes(' › C › ')));

  it('Manuell takes the last uses away: the ones after it close up, in the same step; undo brings the old numbers back', async () => {
    const { f, written } = await open();
    await f.record([
      { type: 'categorize', tx: 't3', category: 'Ausgaben › A', prev: 'pc:4' },
      { type: 'categorize', tx: 't4', category: 'Ausgaben › A', prev: 'pc:5' },
      { type: 'categorize', tx: 't5', category: 'Ausgaben › A', prev: 'pc:6' },
    ]);
    expect(level(f)).toEqual({ 'Ausgaben › A': '1.1', 'Ausgaben › B': '1.2', 'Ausgaben › D': '1.3' });
    const lines = await written();
    expect(new Set(lines.map((e) => e.action)).size).toBe(1);
    expect(lines.filter((e) => e.type === 'categoryNumber').map((e) => [e.category, e.n])).toEqual([['Ausgaben › D', 3]]);
    await f.undo();
    expect(level(f)).toEqual({ 'Ausgaben › A': '1.1', 'Ausgaben › B': '1.2', 'Ausgaben › C': '1.3', 'Ausgaben › D': '1.4' });
  });

  it('a rule that no longer gives a category: the same', async () => {
    const { f } = await open();
    await f.setRule({ rule: 'r1', when: 'verwendungszweck contains "D"', category: 'Ausgaben › B', comment: '', pos: 0 });
    expect(level(f)).toMatchObject({ 'Ausgaben › C': '1.3' });
    expect(level(f)['Ausgaben › D']).toBeUndefined();
    // The level before it moves nothing: Einnahmen keeps 2.
    expect(numbersOf(f.state).get('Einnahmen › Gehalt')).toBe('2.1');
  });

  it('a whole Oberkategorie that is gone: the top level closes up too', async () => {
    const { f } = await open();
    await f.record([{ type: 'categorize', tx: 't7', category: null, prev: 'pc:8' }]);
    expect(numbersOf(f.state).get('Ausgaben')).toBe('1');
    expect(numbersOf(f.state).has('Einnahmen')).toBe(false);
    await f.categorize('t8', 'Sparen');
    expect(numbersOf(f.state).get('Sparen')).toBe('2');
  });

  it('a Name used again later is a new category: it comes last, not back to its old place', async () => {
    const { f } = await open();
    await f.record(['t3', 't4', 't5'].map((tx) => ({ type: 'categorize' as const, tx, category: null, prev: null })));
    await f.categorize('t9', 'Ausgaben › C');
    expect(level(f)).toEqual({ 'Ausgaben › A': '1.1', 'Ausgaben › B': '1.2', 'Ausgaben › D': '1.3', 'Ausgaben › C': '1.4' });
  });

  it('a gap the data has already (older lines, another device) shows closed at once and is stored with the next step', async () => {
    // C lost its uses without its numbers closing up (as before this change): D still has 4 stored.
    const { f, written } = await open(['t3', 't4', 't5'].map((tx) => ({ type: 'categorize', tx, category: null, prev: null })));
    expect(f.state.numbers.get(categoryKey('Ausgaben › D'))).toBe(4);
    expect(level(f)).toEqual({ 'Ausgaben › A': '1.1', 'Ausgaben › B': '1.2', 'Ausgaben › D': '1.3' });
    expect(numberRepairs(f.state).map((e) => e.type === 'categoryNumber' && [e.category, e.n])).toEqual([['Ausgaben › D', 3]]);
    // Any step stores it; a new category then gets the next number, 4, not a place before D.
    await f.categorize('t9', 'Ausgaben › E');
    expect(level(f)).toEqual({ 'Ausgaben › A': '1.1', 'Ausgaben › B': '1.2', 'Ausgaben › D': '1.3', 'Ausgaben › E': '1.4' });
    expect((await written()).filter((e) => e.type === 'categoryNumber').map((e) => [e.category, e.n])).toEqual([['Ausgaben › D', 3], ['Ausgaben › E', 4]]);
    expect(numberRepairs(f.state)).toEqual([]);
  });

  it('a step that already numbers the level writes each number once', async () => {
    const { f, written } = await open();
    // From C to a new category: C is gone, the new one comes last, then the level closes up.
    await f.record(['t3', 't4', 't5'].map((tx) => ({ type: 'categorize' as const, tx, category: 'Ausgaben › Neu', prev: null })));
    expect(level(f)).toEqual({ 'Ausgaben › A': '1.1', 'Ausgaben › B': '1.2', 'Ausgaben › D': '1.3', 'Ausgaben › Neu': '1.4' });
    const nrs = (await written()).filter((e) => e.type === 'categoryNumber').map((e) => e.category);
    expect(nrs).toEqual([...new Set(nrs)]);
  });
});

describe('dragging a category in Auswertung (Vincent, 2026-12-08: the levels it touches are numbered without gaps)', () => {
  const W = 'Ausgaben › Wohnen';
  const F = 'Ausgaben › Freizeit';
  const nrs = new Map<string, string>([
    ['Ausgaben', '1'],
    [W, '1.1'],
    [`${W} › Miete`, '1.1.1'],
    [`${W} › Strom`, '1.1.2'],
    [`${W} › Internet`, '1.1.3'],
    ['Ausgaben › Mobilität', '1.2'],
    [F, '1.3'],
    [`${F} › Sport`, '1.3.1'],
    [`${F} › Kino`, '1.3.2'],
    [`${F} › Streaming`, '1.3.3'],
    ['Einnahmen', '2'],
  ]);
  const obj = (m: Map<string, unknown>) => Object.fromEntries(m);

  it('lists a level in number order', () => {
    expect(levelOf(nrs, F)).toEqual([`${F} › Sport`, `${F} › Kino`, `${F} › Streaming`]);
    expect(levelOf(nrs, '')).toEqual(['Ausgaben', 'Einnahmen']);
  });

  it('up on its level: it takes the place, the ones in between move down by one', () => {
    expect(obj(dropNumbers(nrs, `${F} › Streaming`, { parent: F, after: null }))).toEqual({ [`${F} › Streaming`]: 1, [`${F} › Sport`]: 2, [`${F} › Kino`]: 3 });
    expect(obj(dropNumbers(nrs, `${F} › Sport`, { parent: F, after: `${F} › Kino` }))).toEqual({ [`${F} › Kino`]: 1, [`${F} › Sport`]: 2 });
  });

  it('dropped where it is: nothing changes', () => {
    expect(dropNumbers(nrs, `${F} › Kino`, { parent: F, after: `${F} › Sport` }).size).toBe(0);
  });

  it('into another branch: numbered there by its place; the level it left closes its gap', () => {
    expect(obj(dropNumbers(nrs, `${W} › Internet`, { parent: F, after: `${F} › Sport` }))).toEqual({ [`${F} › Internet`]: 2, [`${F} › Kino`]: 3, [`${F} › Streaming`]: 4 });
    expect(obj(dropNumbers(nrs, `${W} › Miete`, { parent: F, after: null }))).toEqual({
      [`${F} › Miete`]: 1,
      [`${F} › Sport`]: 2,
      [`${F} › Kino`]: 3,
      [`${F} › Streaming`]: 4,
      [`${W} › Strom`]: 1,
      [`${W} › Internet`]: 2,
    });
  });

  it('closes gaps that were there, also typed ones', () => {
    const gaps = new Map([['A', '1'], ['B', '3'], ['C', '9']]);
    expect(obj(dropNumbers(gaps, 'C', { parent: '', after: 'B' }))).toEqual({ B: 2, C: 3 });
  });
});
