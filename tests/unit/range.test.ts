import { describe, expect, it } from 'vitest';
import { explorerSelect, listKey, markRange } from '../../src/lib/range';

const order = ['a', 'b', 'c', 'd', 'e', 'f'];
const ids = (s: Set<string>) => [...s].sort();

describe('markRange (Vincent, 2026-12-10: tap the first row, long-press the last)', () => {
  it('marks every row from the anchor to the pressed one, both included', () => {
    expect(ids(markRange(order, new Set(['b']), 'b', 'e'))).toEqual(['b', 'c', 'd', 'e']);
  });

  it('works upwards too', () => {
    expect(ids(markRange(order, new Set(['e']), 'e', 'b'))).toEqual(['b', 'c', 'd', 'e']);
  });

  it('keeps what was marked outside the range and only ever marks', () => {
    // "c" was taken out by the last tap (the anchor): the range marks it again; "a" stays marked.
    expect(ids(markRange(order, new Set(['a', 'f']), 'c', 'e'))).toEqual(['a', 'c', 'd', 'e', 'f']);
    // An already marked row pressed with the anchor on it stays marked.
    expect(ids(markRange(order, new Set(['d']), 'd', 'd'))).toEqual(['d']);
  });

  it('marks only the pressed row without a selection or without an anchor in the list', () => {
    expect(ids(markRange(order, null, 'b', 'e'))).toEqual(['e']);
    expect(ids(markRange(order, new Set(), 'b', 'e'))).toEqual(['e']);
    expect(ids(markRange(order, new Set(['a']), null, 'e'))).toEqual(['a', 'e']);
    expect(ids(markRange(order, new Set(['a']), 'x', 'e'))).toEqual(['a', 'e']);
    expect(ids(markRange(order, new Set(['e']), null, 'e'))).toEqual(['e']);
  });

  it('does not change the selection it was given', () => {
    const sel = new Set(['b']);
    markRange(order, sel, 'b', 'd');
    expect(ids(sel)).toEqual(['b']);
  });
});

describe('explorerSelect (Vincent, 2026-12-13: on the PC "wie normal im Dateiexplorer")', () => {
  const plain = { add: false, range: false };
  const ctrl = { add: true, range: false };
  const shift = { add: false, range: true };
  const both = { add: true, range: true };
  const pick = (sel: string[] | null, anchor: string | null, target: string, mods: typeof plain) => {
    const r = explorerSelect(order, sel && new Set(sel), anchor, target, mods);
    return { sel: r.sel && ids(r.sel), anchor: r.anchor };
  };

  it('a click selects only the clicked row and makes it the anchor', () => {
    expect(pick(['a', 'c'], 'c', 'e', plain)).toEqual({ sel: ['e'], anchor: 'e' });
    expect(pick(null, null, 'b', plain)).toEqual({ sel: ['b'], anchor: 'b' });
    // The only selected row stays selected.
    expect(pick(['b'], 'b', 'b', plain)).toEqual({ sel: ['b'], anchor: 'b' });
  });

  it('Ctrl+click takes one row in or out and leaves the others', () => {
    expect(pick(['a'], 'a', 'c', ctrl)).toEqual({ sel: ['a', 'c'], anchor: 'c' });
    expect(pick(['a', 'c'], 'c', 'a', ctrl)).toEqual({ sel: ['c'], anchor: 'a' });
    // Taking out the last one ends the selection.
    expect(pick(['a'], 'a', 'a', ctrl)).toEqual({ sel: null, anchor: 'a' });
  });

  it('Shift+click selects the range from the anchor and nothing else; the anchor stays', () => {
    expect(pick(['a', 'b', 'f'], 'b', 'd', shift)).toEqual({ sel: ['b', 'c', 'd'], anchor: 'b' });
    // A second Shift+click moves the end of the same range, also to the other side.
    expect(pick(['b', 'c', 'd'], 'b', 'a', shift)).toEqual({ sel: ['a', 'b'], anchor: 'b' });
    // The anchor need not be selected (it was Ctrl+clicked out).
    expect(pick(['f'], 'c', 'e', shift)).toEqual({ sel: ['c', 'd', 'e'], anchor: 'c' });
  });

  it('Ctrl+Shift+click adds the range to what is selected', () => {
    expect(pick(['a', 'f'], 'c', 'd', both)).toEqual({ sel: ['a', 'c', 'd', 'f'], anchor: 'c' });
  });

  it('without an anchor in the list Shift works from the clicked row', () => {
    expect(pick(null, null, 'd', shift)).toEqual({ sel: ['d'], anchor: 'd' });
    expect(pick(['a'], 'x', 'd', shift)).toEqual({ sel: ['d'], anchor: 'd' });
    expect(pick(['a'], 'x', 'd', both)).toEqual({ sel: ['a', 'd'], anchor: 'd' });
  });

  it('does not change the selection it was given', () => {
    const sel = new Set(['b']);
    explorerSelect(order, sel, 'b', 'd', shift);
    explorerSelect(order, sel, 'b', 'd', ctrl);
    expect(ids(sel)).toEqual(['b']);
  });
});

describe('listKey (the PC keys of every list, like a file explorer)', () => {
  const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });
  const sel = { add: false, range: false };

  it('↑/↓, Home and End go to a row and select it like a click', () => {
    expect(listKey(key('Enter', { ctrlKey: true }), 2, 6)).toBeNull(); // the dialog's primary button
    expect(listKey(key('ArrowDown'), 2, 6)).toEqual({ kind: 'move', to: 3, mods: sel });
    expect(listKey(key('ArrowUp'), 2, 6)).toEqual({ kind: 'move', to: 1, mods: sel });
    expect(listKey(key('Home'), 2, 6)).toEqual({ kind: 'move', to: 0, mods: sel });
    expect(listKey(key('End'), 2, 6)).toEqual({ kind: 'move', to: 5, mods: sel });
    // They stop at the ends.
    expect(listKey(key('ArrowDown'), 5, 6)).toEqual({ kind: 'move', to: 5, mods: sel });
    expect(listKey(key('ArrowUp'), 0, 6)).toEqual({ kind: 'move', to: 0, mods: sel });
  });

  it('Shift selects the range, Ctrl only moves the focus, Ctrl+Shift adds the range', () => {
    expect(listKey(key('ArrowDown', { shiftKey: true }), 2, 6)).toEqual({ kind: 'move', to: 3, mods: { add: false, range: true } });
    expect(listKey(key('ArrowDown', { ctrlKey: true }), 2, 6)).toEqual({ kind: 'move', to: 3, mods: null });
    expect(listKey(key('End', { metaKey: true }), 2, 6)).toEqual({ kind: 'move', to: 5, mods: null });
    expect(listKey(key('ArrowUp', { ctrlKey: true, shiftKey: true }), 2, 6)).toEqual({ kind: 'move', to: 1, mods: { add: true, range: true } });
  });

  it('Space selects the row, Ctrl+Space takes it in or out; Enter opens', () => {
    expect(listKey(key(' '), 2, 6)).toEqual({ kind: 'select', mods: sel });
    expect(listKey(key(' ', { ctrlKey: true }), 2, 6)).toEqual({ kind: 'select', mods: { add: true, range: false } });
    expect(listKey(key('Enter'), 2, 6)).toEqual({ kind: 'open' });
  });

  it('leaves other keys and Alt to others', () => {
    expect(listKey(key('p'), 2, 6)).toBeNull();
    expect(listKey(key('ArrowLeft'), 2, 6)).toBeNull();
    expect(listKey(key('ArrowDown', { altKey: true }), 2, 6)).toBeNull();
  });
});
