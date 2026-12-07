import { describe, expect, it } from 'vitest';
import { deeperOptions, editDistance, exactCategory, pathParts, searchCategories, similarCategories, splitQuery, typedPath } from '../../src/lib/catsearch';

const known = ['Ausgaben · Wohnen · Strom', 'Ausgaben · Wohnen · Miete', 'Ausgaben · Lebensmittel', 'Einnahmen · Gehalt', 'Ausgaben · Öpnv-Abo'];

describe('category search', () => {
  it('splits levels at ">" and "·", a trailing ">" means one level deeper', () => {
    expect(splitQuery('wohnen > strom')).toEqual(['wohnen', 'strom']);
    expect(splitQuery('Ausgaben · Wohnen >')).toEqual(['Ausgaben', 'Wohnen', '']);
    expect(typedPath('#wohnen > energie > strom')).toBe('Wohnen · Energie · Strom');
    expect(typedPath(' > ')).toBeNull();
  });

  it('finds by words anywhere, tolerant of case, umlauts and a typo', () => {
    expect(searchCategories('strom', known)[0]!.category).toBe('Ausgaben · Wohnen · Strom');
    expect(searchCategories('wohnen strom', known)[0]!.category).toBe('Ausgaben · Wohnen · Strom');
    expect(searchCategories('opnv', known)[0]!.category).toBe('Ausgaben · Öpnv-Abo');
    expect(searchCategories('Lebensmitel', known)[0]!.category).toBe('Ausgaben · Lebensmittel');
    expect(searchCategories('xyz', known)).toEqual([]);
  });

  it('matches typed levels in order', () => {
    expect(searchCategories('ausgaben > wohnen', known).map((m) => m.category)).toEqual(['Ausgaben · Wohnen · Miete', 'Ausgaben · Wohnen · Strom']);
    expect(searchCategories('wohnen > mie', known).map((m) => m.category)).toEqual(['Ausgaben · Wohnen · Miete']);
    expect(searchCategories('gehalt > wohnen', known)).toEqual([]);
  });

  it('knows the exact one and the near misses', () => {
    expect(exactCategory('ausgaben > WOHNEN > strom', known)).toBe('Ausgaben · Wohnen · Strom');
    expect(exactCategory('ausgaben > wohnen > strohm', known)).toBeNull();
    expect(similarCategories('ausgaben > wohnen > strohm', known)).toEqual(['Ausgaben · Wohnen · Strom']);
    expect(similarCategories('ausgaben > lebensmitel', known)).toEqual(['Ausgaben · Lebensmittel']);
    expect(similarCategories('Ausgaben · Wohnen · Gas', known)).toEqual([]);
  });

  it('marks the new levels of a path', () => {
    expect(pathParts('Ausgaben · Wohnen · Gas', known)).toEqual([
      { name: 'Ausgaben', isNew: false },
      { name: 'Wohnen', isNew: false },
      { name: 'Gas', isNew: true },
    ]);
  });

  it('offers the next level under the typed prefix', () => {
    expect(deeperOptions('ausgaben >', known).map((d) => d.name)).toEqual(['Lebensmittel', 'Öpnv-Abo', 'Wohnen']);
    expect(deeperOptions('ausgaben > wo', known)).toEqual([{ name: 'Wohnen', query: 'Ausgaben > Wohnen > ', path: 'Ausgaben · Wohnen', leaf: false }]);
    expect(deeperOptions('', known).map((d) => d.name)).toEqual(['Ausgaben', 'Einnahmen']);
    // A leaf is chosen at once, a node opens its level (Vincent, 2026-12-07).
    expect(deeperOptions('ausgaben >', known).map((d) => `${d.name}:${d.leaf}`)).toEqual(['Lebensmittel:true', 'Öpnv-Abo:true', 'Wohnen:false']);
  });

  it('edit distance stops early', () => {
    expect(editDistance('strom', 'strohm')).toBe(1);
    expect(editDistance('abc', 'xyz', 1)).toBe(2);
  });
});
