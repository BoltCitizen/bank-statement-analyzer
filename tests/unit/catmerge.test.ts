import { describe, expect, it } from 'vitest';
import { mergePlan } from '../../src/lib/catmerge';

// The tree of tests/e2e/stats.spec.ts: number of every category and level.
const NUMBERS = new Map<string, string>([
  ['Ausgaben', '1'],
  ['Ausgaben · Wohnen', '1.1'],
  ['Ausgaben · Wohnen · Miete', '1.1.1'],
  ['Ausgaben · Wohnen · Strom', '1.1.2'],
  ['Ausgaben · Wohnen · Internet', '1.1.3'],
  ['Ausgaben · Freizeit', '1.2'],
  ['Ausgaben · Freizeit · Sport', '1.2.1'],
  ['Ausgaben · Freizeit · Kino', '1.2.2'],
  ['Ausgaben · Internet', '1.3'],
  ['Einnahmen', '2'],
  ['Einnahmen · Gehalt', '2.1'],
]);

describe('Zusammenführen (Vincent, 2026-12-08: "Geschenke" into "Mischwaren")', () => {
  it('a leaf goes into the target and nothing comes new', () => {
    const plan = mergePlan(NUMBERS, 'Ausgaben · Internet', 'Ausgaben · Wohnen · Internet');
    expect([...plan.paths]).toEqual([['Ausgaben · Internet', 'Ausgaben · Wohnen · Internet']]);
    expect([...plan.into]).toEqual(['Ausgaben · Internet']);
    expect(plan.numbers.size).toBe(0);
  });

  it('sub-categories go into the target\'s of the same Name (any spelling), the others come new with the lowest free numbers', () => {
    const plan = mergePlan(NUMBERS, 'Ausgaben · Freizeit', 'Ausgaben · Wohnen');
    expect(Object.fromEntries(plan.paths)).toEqual({
      'Ausgaben · Freizeit': 'Ausgaben · Wohnen',
      'Ausgaben · Freizeit · Sport': 'Ausgaben · Wohnen · Sport',
      'Ausgaben · Freizeit · Kino': 'Ausgaben · Wohnen · Kino',
    });
    expect([...plan.into]).toEqual(['Ausgaben · Freizeit']);
    expect(Object.fromEntries(plan.numbers)).toEqual({ 'Ausgaben · Wohnen · Sport': 4, 'Ausgaben · Wohnen · Kino': 5 });
    const same = mergePlan(new Map([...NUMBERS, ['Ausgaben · Freizeit · internet', '1.2.3']]), 'Ausgaben · Freizeit', 'Ausgaben · Wohnen');
    expect(same.paths.get('Ausgaben · Freizeit · internet')).toBe('Ausgaben · Wohnen · Internet');
    expect(same.into.has('Ausgaben · Freizeit · internet')).toBe(true);
  });

  it('into its own Oberkategorie: the numbers it leaves are free, a same-named sibling takes its sub-category', () => {
    const plan = mergePlan(NUMBERS, 'Ausgaben · Wohnen', 'Ausgaben');
    expect(Object.fromEntries(plan.paths)).toEqual({
      'Ausgaben · Wohnen': 'Ausgaben',
      'Ausgaben · Wohnen · Miete': 'Ausgaben · Miete',
      'Ausgaben · Wohnen · Strom': 'Ausgaben · Strom',
      'Ausgaben · Wohnen · Internet': 'Ausgaben · Internet',
    });
    expect([...plan.into].sort()).toEqual(['Ausgaben · Wohnen', 'Ausgaben · Wohnen · Internet']);
    expect(Object.fromEntries(plan.numbers)).toEqual({ 'Ausgaben · Miete': 1, 'Ausgaben · Strom': 4 });
  });

  it('a sub-category that comes new keeps its own sub-categories with their numbers', () => {
    const plan = mergePlan(NUMBERS, 'Ausgaben', 'Einnahmen');
    expect(plan.paths.get('Ausgaben · Wohnen · Strom')).toBe('Einnahmen · Wohnen · Strom');
    expect(plan.numbers.get('Einnahmen · Wohnen')).toBe(2);
    expect(plan.numbers.get('Einnahmen · Wohnen · Strom')).toBe(2);
    expect(plan.numbers.get('Einnahmen · Freizeit')).toBe(3);
    expect(plan.numbers.get('Einnahmen · Internet')).toBe(4);
  });
});
