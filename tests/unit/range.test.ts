import { describe, expect, it } from 'vitest';
import { markRange } from '../../src/lib/range';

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
