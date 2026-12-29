import { describe, expect, it } from 'vitest';
import type { CompiledRule } from '../../src/lib/rules/apply';
import { listTable } from '../../src/lib/listtable';
import { RULE_FIELDS, activeRuleFilters, nextRuleSort, ruleRow, viewSections, type RuleFilters, type RuleRow, type RuleSection, type RuleSort } from '../../src/lib/ruletable';

const r = (rule: string, category = 'A', comment = '') => ({ entry: { rule, category, comment, when: `verwendungszweck contains "${rule}"` } }) as CompiledRule;
const counts: Record<string, number> = { a: 1, b: 5, c: 1, d: 9 };
const nr: Record<string, number> = { a: 1, b: 2, c: 3, d: 4 };
const row = (x: CompiledRule): RuleRow => ruleRow(x, nr[x.entry.rule], x.entry.rule === 'b' ? '2026-05-01T10:00:00.000Z' : undefined, counts[x.entry.rule]!);
const a = r('a', 'Wohnen › Miete', 'Zebra');
const b = r('b', 'Karte', 'Affe');
const c = r('c', 'Wohnen');
const d = r('d', '', 'Affe');
const sections: RuleSection[] = [
  { key: 'x', title: 'X', groups: [{ rules: [a, d] }, { rules: [b] }, { rules: [c] }] },
  { key: 'y', title: 'Y', groups: [{ rules: [c] }, { rules: [d, a] }] },
];
const order = (sort: RuleSort, filters: RuleFilters = {}) => viewSections(sections, sort, filters, row).map((s) => s.groups.map((g) => g.rules.map((x) => x.entry.rule).join('+')));
const plain = (sort: RuleSort, filters: RuleFilters = {}) => viewSections([{ key: '', title: '', groups: [a, b, c, d].map((x) => ({ rules: [x] })) }], sort, filters, row).flatMap((s) => s.groups.map((g) => g.rules[0]!.entry.rule)).join('');

describe('rule table sorted and filtered like the transactions (Vincent, 2026-12-29)', () => {
  it('sorts each section for itself, a finding stays together and goes by its first rule, ties keep their order', () => {
    expect(order([])).toEqual([['a+d', 'b', 'c'], ['c', 'd+a']]);
    expect(order([{ key: 'count', desc: true }])).toEqual([['b', 'a+d', 'c'], ['d+a', 'c']]);
    expect(order([{ key: 'count', desc: false }])).toEqual([['a+d', 'c', 'b'], ['c', 'd+a']]);
  });
  it('sorts by any column and by further levels, empty values last', () => {
    expect(plain([{ key: 'name', desc: false }])).toBe('bdac');
    expect(plain([{ key: 'name', desc: true }])).toBe('abdc');
    expect(plain([{ key: 'name', desc: false }, { key: 'count', desc: true }])).toBe('dbac');
    expect(plain([{ key: 'nr', desc: true }])).toBe('dcba');
  });
  it('a click goes through the ways and back to the rules\' order; Shift adds levels', () => {
    let s: RuleSort = [];
    const seen = [1, 2, 3].map(() => (s = nextRuleSort(s, 'count')));
    expect(seen).toEqual([[{ key: 'count', desc: true }], [{ key: 'count', desc: false }], []]);
    expect(nextRuleSort([], 'name')).toEqual([{ key: 'name', desc: false }]);
    const two = nextRuleSort([{ key: 'name', desc: false }], 'nr', true);
    expect(two).toEqual([{ key: 'name', desc: false }, { key: 'nr', desc: false }]);
    expect(nextRuleSort(two, 'name', true)).toEqual([{ key: 'name', desc: true }, { key: 'nr', desc: false }]);
    expect(nextRuleSort([{ key: 'name', desc: true }, { key: 'nr', desc: false }], 'name', true)).toEqual([{ key: 'nr', desc: false }]);
  });
  it('filters by every kind of column, all of them together', () => {
    expect(plain([], { count: { kind: 'number', min: 1, max: 5 } })).toBe('abc');
    expect(plain([], { category: { kind: 'choice', values: ['Wohnen'], none: false } })).toBe('ac'); // sub-categories too
    expect(plain([], { category: { kind: 'choice', values: [], none: true } })).toBe('d');
    expect(plain([], { name: { kind: 'text', text: '', values: ['affe'] }, count: { kind: 'number', min: 6, max: null } })).toBe('d');
    expect(plain([], { created: { kind: 'date', from: '2026-01-01', to: null } })).toBe('b');
  });
  it('a finding stays whole when one of its rules passes; a section with nothing left goes', () => {
    expect(order([], { name: { kind: 'text', text: 'zebra' } })).toEqual([['a+d'], ['d+a']]);
    expect(order([], { count: { kind: 'number', min: 5, max: 5 } })).toEqual([['b']]);
  });
  it('a proposal has no number, so a number filter leaves it out', () => {
    const p = ruleRow(a, undefined, undefined, 3);
    expect(p.nr).toBe('');
    expect(viewSections([{ key: 's', title: 'S', groups: [{ rules: [a] }] }], [], { nr: { kind: 'number', min: 0, max: null } }, () => p)).toEqual([]);
  });
  it('a filter\'s value list counts only the rules the other filters keep', () => {
    const filters: RuleFilters = { count: { kind: 'number', min: 5, max: null }, name: { kind: 'text', text: 'zebra' } };
    const t = listTable({ fields: RULE_FIELDS, rows: [a, b, c, d].map(row), ctx: null, filters: () => filters, setFilter: () => {}, active: () => activeRuleFilters(filters), sort: () => [], setSort: () => {}, cycle: () => {}, date: (x) => x.created });
    expect(t.values('name').texts()).toEqual([{ text: 'Affe', n: 2 }]);
  });
});
