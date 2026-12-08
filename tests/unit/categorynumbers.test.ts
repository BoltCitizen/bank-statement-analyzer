import { describe, expect, it } from 'vitest';
import { categoryNumbers } from '../../src/lib/catsearch';
import { numbersOf } from '../../src/lib/categorynumbers';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { categoryKey } from '../../src/lib/names';

describe('fixed category numbers (Vincent, 2026-12-08)', () => {
  const known = ['Ausgaben · Wohnen', 'Ausgaben · BVE', 'Freizeit · Sport & Gesundheit'];

  it('without stored numbers: the automatic ones of the older lines', () => {
    expect(Object.fromEntries(categoryNumbers(known))).toEqual({
      Ausgaben: '1',
      'Ausgaben · BVE': '1.1',
      'Ausgaben · Wohnen': '1.2',
      Freizeit: '2',
      'Freizeit · Sport & Gesundheit': '2.1',
    });
  });

  it('a new category gets the lowest free number and moves nobody', () => {
    const nrs = categoryNumbers([...known, 'Ausgaben · Arzt', 'Arbeit'], { stored: new Map(), legacy: known });
    expect(nrs.get('Ausgaben · BVE')).toBe('1.1');
    expect(nrs.get('Ausgaben · Wohnen')).toBe('1.2');
    expect(nrs.get('Ausgaben · Arzt')).toBe('1.3');
    expect(nrs.get('Arbeit')).toBe('3');
  });

  it('a stored number wins; the children follow their parent; null takes it away', () => {
    const stored = new Map<string, number | null>([
      [categoryKey('Ausgaben'), 5],
      [categoryKey('Ausgaben · Wohnen'), null],
    ]);
    const nrs = categoryNumbers(known, { stored, legacy: known });
    expect(nrs.get('Ausgaben')).toBe('5');
    expect(nrs.get('Ausgaben · BVE')).toBe('5.1');
    expect(nrs.get('Ausgaben · Wohnen')).toBe('5.2'); // without a number: the lowest free one
    expect([...nrs.values()]).toEqual(['2', '2.1', '5', '5.1', '5.2']); // in number order
  });

  it('two siblings with one number (two devices at once): the first by name keeps it', () => {
    const stored = new Map<string, number | null>([
      [categoryKey('Ausgaben · BVE'), 2],
      [categoryKey('Ausgaben · Wohnen'), 2],
    ]);
    const nrs = categoryNumbers(known, { stored, legacy: [] });
    expect(nrs.get('Ausgaben · BVE')).toBe('1.2');
    expect(nrs.get('Ausgaben · Wohnen')).toBe('1.1');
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
    expect(numbersOf(f.state).get('Ausgaben · Wohnen')).toBe('1.2');
    await f.categorize('t3', 'Ausgaben · Arzt');
    const nrs = numbersOf(f.state);
    expect([nrs.get('Ausgaben · BVE'), nrs.get('Ausgaben · Wohnen'), nrs.get('Ausgaben · Arzt')]).toEqual(['1.1', '1.2', '1.3']);
    const written = (await lines(store)).slice(3);
    expect(written).toMatchObject([
      { type: 'categorize', tx: 't3', category: 'Ausgaben · Arzt', action: 'pc:4' },
      { type: 'categoryNumber', category: 'Ausgaben · Arzt', n: 3, action: 'pc:4', v: 3 },
    ]);
    // A known category brings no number line.
    await f.categorize('t4', 'Ausgaben · Arzt');
    expect((await lines(store)).at(-1)).toMatchObject({ type: 'categorize', tx: 't4' });
  });

  it('a new category under a new parent: both levels get their numbers', async () => {
    const { store, f } = await open();
    await f.categorize('t3', 'Freizeit · Sport & Gesundheit');
    expect((await lines(store)).slice(4).map((e) => [e.category, e.n])).toEqual([
      ['Freizeit', 2],
      ['Freizeit · Sport & Gesundheit', 1],
    ]);
  });

  it('a move below a new Oberkategorie: the new level gets the number the moved one leaves free', async () => {
    // What app.moveCategory writes for "Ausgaben · Wohnen" (1.2) → "Ausgaben · Haus · Wohnen".
    const { store, f } = await open();
    await f.record([
      { type: 'categorize', tx: 't1', category: 'Ausgaben · Haus · Wohnen', prev: 'manual' },
      { type: 'categoryNumber', category: 'Ausgaben · Wohnen', n: null },
      { type: 'categoryNumber', category: 'Ausgaben · Haus · Wohnen', n: 1 },
    ]);
    expect((await lines(store)).slice(3).map((e) => [e.type, e.category, e.n])).toEqual([
      ['categorize', 'Ausgaben · Haus · Wohnen', undefined],
      ['categoryNumber', 'Ausgaben · Wohnen', null],
      ['categoryNumber', 'Ausgaben · Haus · Wohnen', 1],
      ['categoryNumber', 'Ausgaben · Haus', 2],
    ]);
    expect(numbersOf(f.state).get('Ausgaben · Haus · Wohnen')).toBe('1.2.1');
  });

  it('undo takes the number back with its step', async () => {
    const { f } = await open();
    await f.categorize('t3', 'Arbeit');
    expect(f.state.numbers.get(categoryKey('Arbeit'))).toBe(2);
    await f.undo();
    expect(f.state.numbers.has(categoryKey('Arbeit'))).toBe(false);
  });
});
