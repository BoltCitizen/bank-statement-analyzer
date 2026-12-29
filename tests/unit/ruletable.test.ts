import { describe, expect, it } from 'vitest';
import type { CompiledRule } from '../../src/lib/rules/apply';
import { nextRuleSort, sortSections, type RuleSection } from '../../src/lib/ruletable';

const r = (rule: string) => ({ entry: { rule } }) as CompiledRule;
const counts: Record<string, number> = { a: 1, b: 5, c: 1, d: 9 };
const sections: RuleSection[] = [
  { key: 'x', title: 'X', groups: [{ rules: [r('a'), r('d')] }, { rules: [r('b')] }, { rules: [r('c')] }] },
  { key: 'y', title: 'Y', groups: [{ rules: [r('c')] }, { rules: [r('d'), r('a')] }] },
];
const order = (sort: '' | 'desc' | 'asc') => sortSections(sections, sort, (id) => counts[id]!).map((s) => s.groups.map((g) => g.rules.map((x) => x.entry.rule).join('+')));

describe('rule table sorted by Umsätze (Vincent, 2026-12-29)', () => {
  it('sorts each section for itself, a finding stays together and goes by its first rule, ties keep their order', () => {
    expect(order('')).toEqual([['a+d', 'b', 'c'], ['c', 'd+a']]);
    expect(order('desc')).toEqual([['b', 'a+d', 'c'], ['d+a', 'c']]);
    expect(order('asc')).toEqual([['a+d', 'c', 'b'], ['c', 'd+a']]);
  });
  it('goes through most, fewest and the rules\' order', () => {
    expect([nextRuleSort(''), nextRuleSort('desc'), nextRuleSort('asc')]).toEqual(['desc', 'asc', '']);
  });
});
