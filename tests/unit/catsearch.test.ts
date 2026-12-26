import { categoryKey } from '../../src/lib/names';
import { describe, expect, it } from 'vitest';
import { lockedNodes, startLevel, deeperOptions, editDistance, exactCategory, pathParts, searchCategories, similarCategories, splitQuery, typedPath, categoryNumbers } from '../../src/lib/catsearch';

const known = ['Ausgaben › Wohnen › Strom', 'Ausgaben › Wohnen › Miete', 'Ausgaben › Lebensmittel', 'Einnahmen › Gehalt', 'Ausgaben › Öpnv-Abo'];

describe('category search', () => {
  it('splits levels at ">" and "›", a trailing ">" means one level deeper', () => {
    expect(splitQuery('wohnen > strom')).toEqual(['wohnen', 'strom']);
    expect(splitQuery('Ausgaben › Wohnen >')).toEqual(['Ausgaben', 'Wohnen', '']);
    expect(typedPath('#wohnen > energie > strom')).toBe('Wohnen › Energie › Strom');
    expect(typedPath(' > ')).toBeNull();
    // "." and "·" are part of a Name (Vincent, 2026-12-16).
    expect(typedPath('ausgaben > dr. Muster · Praxis')).toBe('Ausgaben › Dr. Muster · Praxis');
  });

  it('finds by words anywhere, tolerant of case, umlauts and a typo', () => {
    expect(searchCategories('strom', known)[0]!.category).toBe('Ausgaben › Wohnen › Strom');
    expect(searchCategories('wohnen strom', known)[0]!.category).toBe('Ausgaben › Wohnen › Strom');
    expect(searchCategories('opnv', known)[0]!.category).toBe('Ausgaben › Öpnv-Abo');
    expect(searchCategories('Lebensmitel', known)[0]!.category).toBe('Ausgaben › Lebensmittel');
    expect(searchCategories('xyz', known)).toEqual([]);
  });

  it('opens at the level of the category now set (Vincent, 2026-12-26)', () => {
    expect(startLevel('Ausgaben › Wohnen › Miete', known)).toEqual(['Ausgaben', 'Wohnen', 'Miete']);
    expect(startLevel('Ausgaben › Wohnen', known)).toEqual(['Ausgaben', 'Wohnen']);
    // Where no new one can be made, a category without sub-categories has nothing to open.
    expect(startLevel('Ausgaben › Wohnen › Miete', known, true)).toEqual(['Ausgaben', 'Wohnen']);
    expect(startLevel('Ausgaben › Wohnen', known, true)).toEqual(['Ausgaben', 'Wohnen']);
    expect(startLevel('Ausgaben › Wohnen › Neu', known)).toEqual(['Ausgaben', 'Wohnen']);
    // A level no known category is or lies below (new and not saved, or hidden) is left out.
    expect(startLevel('Ausgaben › Reisen › Rom', known)).toEqual(['Ausgaben']);
    expect(startLevel('Einnahmen', known)).toEqual(['Einnahmen']);
    expect(startLevel(null, known)).toEqual([]);
    expect(startLevel(undefined, known)).toEqual([]);
  });

  it('matches typed levels in order', () => {
    expect(searchCategories('ausgaben > wohnen', known).map((m) => m.category)).toEqual(['Ausgaben › Wohnen › Miete', 'Ausgaben › Wohnen › Strom']);
    expect(searchCategories('wohnen > mie', known).map((m) => m.category)).toEqual(['Ausgaben › Wohnen › Miete']);
    expect(searchCategories('gehalt > wohnen', known)).toEqual([]);
  });

  it('knows the exact one and the near misses', () => {
    expect(exactCategory('ausgaben > WOHNEN > strom', known)).toBe('Ausgaben › Wohnen › Strom');
    expect(exactCategory('ausgaben > wohnen > strohm', known)).toBeNull();
    expect(similarCategories('ausgaben > wohnen > strohm', known)).toEqual(['Ausgaben › Wohnen › Strom']);
    expect(similarCategories('ausgaben > lebensmitel', known)).toEqual(['Ausgaben › Lebensmittel']);
    expect(similarCategories('Ausgaben › Wohnen › Gas', known)).toEqual([]);
  });

  it('marks the new levels of a path', () => {
    expect(pathParts('Ausgaben › Wohnen › Gas', known)).toEqual([
      { name: 'Ausgaben', isNew: false },
      { name: 'Wohnen', isNew: false },
      { name: 'Gas', isNew: true },
    ]);
  });

  it('offers the next level under the typed prefix', () => {
    expect(deeperOptions('ausgaben >', known).map((d) => d.name)).toEqual(['Lebensmittel', 'Öpnv-Abo', 'Wohnen']);
    expect(deeperOptions('ausgaben > wo', known)).toEqual([{ name: 'Wohnen', query: 'Ausgaben > Wohnen > ', path: 'Ausgaben › Wohnen', leaf: false }]);
    expect(deeperOptions('', known).map((d) => d.name)).toEqual(['Ausgaben', 'Einnahmen']);
    // A leaf is chosen at once, a node opens its level (Vincent, 2026-12-07).
    expect(deeperOptions('ausgaben >', known).map((d) => `${d.name}:${d.leaf}`)).toEqual(['Lebensmittel:true', 'Öpnv-Abo:true', 'Wohnen:false']);
  });

  it('edit distance stops early', () => {
    expect(editDistance('strom', 'strohm')).toBe(1);
    expect(editDistance('abc', 'xyz', 1)).toBe(2);
  });
});

describe('category numbers (like the Python app tree ids, Vincent 2026-12-08)', () => {
  const cats = ['Einnahmen › Gehalt', 'Ausgaben › Wohnen › Strom', 'Ausgaben › BVE', 'Ausgaben › Wohnen › Miete', 'Freizeit › Sport & Gesundheit'];
  const nrs = categoryNumbers(cats);

  it('numbers every level alphabetically from 1', () => {
    expect(Object.fromEntries(nrs)).toEqual({
      Ausgaben: '1',
      'Ausgaben › BVE': '1.1',
      'Ausgaben › Wohnen': '1.2',
      'Ausgaben › Wohnen › Miete': '1.2.1',
      'Ausgaben › Wohnen › Strom': '1.2.2',
      Einnahmen: '2',
      'Einnahmen › Gehalt': '2.1',
      Freizeit: '3',
      'Freizeit › Sport & Gesundheit': '3.1',
    });
  });

  it('a category with a sub-category other than a Vorgang is locked; one with only Vorgänge below is not (Vincent, 2026-12-10)', () => {
    const paths = ['Ausgaben', 'Ausgaben › Wohnen', 'Ausgaben › Wohnen › Strom', 'Ausgaben › Urlaub', 'Ausgaben › Urlaub › Teneriffa', 'Einnahmen'];
    const locked = lockedNodes(paths, (p) => p.endsWith('Teneriffa'));
    expect(locked).toEqual(new Set([categoryKey('Ausgaben'), categoryKey('Ausgaben › Wohnen')]));
  });
});
