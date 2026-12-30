import { moveTo, type Where } from './order';
import type { RuleEntry } from './log/types';
import { parseCondition } from './rules/parse';
import type { CompiledRule } from './rules/apply';
import type { Aspect } from './rules/cleanup';
import type { RuleSuggestion } from './suggest';
import { whenLabel } from './rules/chips';
import type { OrderContext } from './catsearch';
import { isActive, levelComparator, passes, withLevel, type FieldDef, type Filter } from './table';

/**
 * The table of rules, the same in Regeln, in the selection's list "Regel" and in "Bereinigen" (Vincent, 2026-12-09:
 * "Überall dieselbe Regeltabelle"): a column for every part of a rule, among them its number. No columns for the
 * transactions (Vincent, 2026-12-09: "Umsätze, Letzter Umsatz nicht"): a button with their count at the end of each row
 * opens them. Which columns show, and in which order, is set under "Tabelle", kept apart for phone and laptop like the
 * transactions' columns. The rows stand in the rules' order (the first matching rule decides), or sorted by any column or
 * the number of their transactions, and filter like the transactions (`viewSections`, Vincent, 2026-12-29); both only
 * change the view, never the order the rules apply in.
 */
export type RuleColumnKey = 'nr' | 'name' | 'when' | 'category' | 'note' | 'followUp' | 'created';

export interface RuleColumnDef {
  key: RuleColumnKey;
  label: string;
  /** Smallest width in rem and share of the rest (0 = fixed). */
  min: number;
  grow: number;
  /** What a finding of "Bereinigen" marks in this column. */
  aspect?: Aspect;
}

export const RULE_COLUMNS: RuleColumnDef[] = [
  { key: 'nr', label: 'Nr.', min: 2.5, grow: 0 },
  { key: 'name', label: 'Name', min: 8, grow: 2, aspect: 'name' },
  { key: 'when', label: 'Bedingung', min: 12, grow: 4, aspect: 'when' },
  { key: 'category', label: 'Kategorie', min: 9, grow: 2, aspect: 'category' },
  { key: 'note', label: 'Kommentar', min: 8, grow: 2, aspect: 'note' },
  { key: 'followUp', label: 'Nachverfolgen', min: 8, grow: 1, aspect: 'followUp' },
  { key: 'created', label: 'Angelegt', min: 7, grow: 0 },
];

export const RULE_COLUMN = new Map(RULE_COLUMNS.map((c) => [c.key, c]));

export type RuleColumns = { key: RuleColumnKey; shown: boolean }[];

export const DEFAULT_RULE_COLUMNS: RuleColumns = RULE_COLUMNS.map((c) => ({ key: c.key, shown: true }));

/** The phone: the same columns, "Angelegt" hidden; the table scrolls sideways when they don't fit. */
export const DEFAULT_COMPACT_RULE_COLUMNS: RuleColumns = RULE_COLUMNS.map((c) => ({ key: c.key, shown: c.key !== 'created' }));

/** Reads stored columns: unknown ones dropped, missing ones added hidden at the end; none at all is unset. */
export function readRuleColumns(raw: unknown): RuleColumns | undefined {
  const seen = new Set<RuleColumnKey>();
  const out: RuleColumns = [];
  for (const c of Array.isArray(raw) ? raw : []) {
    if (!c || !RULE_COLUMN.has(c.key) || seen.has(c.key)) continue;
    seen.add(c.key);
    out.push({ key: c.key, shown: !!c.shown });
  }
  if (!out.length) return undefined;
  for (const c of RULE_COLUMNS) if (!seen.has(c.key)) out.push({ key: c.key, shown: false });
  return out;
}

export interface RuleColumnsView {
  ruleColumns?: RuleColumns;
  compactRuleColumns?: RuleColumns;
}

export function ruleColumnsOf(view: RuleColumnsView, compact: boolean): RuleColumns {
  return (compact ? view.compactRuleColumns : view.ruleColumns) ?? (compact ? DEFAULT_COMPACT_RULE_COLUMNS : DEFAULT_RULE_COLUMNS);
}

export function shownRuleColumns(view: RuleColumnsView, compact: boolean): RuleColumnDef[] {
  return ruleColumnsOf(view, compact)
    .filter((c) => c.shown)
    .map((c) => RULE_COLUMN.get(c.key)!);
}

function withRuleColumns<V extends RuleColumnsView>(view: V, compact: boolean, cols: RuleColumns): V {
  return compact ? { ...view, compactRuleColumns: cols } : { ...view, ruleColumns: cols };
}

export function toggleRuleColumn<V extends RuleColumnsView>(view: V, key: RuleColumnKey, compact: boolean): V {
  const cols = ruleColumnsOf(view, compact).map((c) => (c.key === key ? { ...c, shown: !c.shown } : c));
  if (!cols.some((c) => c.shown)) return view; // at least one column stays
  return withRuleColumns(view, compact, cols);
}

export function placeRuleColumns<V extends RuleColumnsView>(view: V, keys: ReadonlySet<string>, target: string, where: Where, compact: boolean): V {
  const cols = ruleColumnsOf(view, compact);
  const next = moveTo(cols, (c) => c.key, keys, target, where);
  return next.every((c, i) => c === cols[i]) ? view : withRuleColumns(view, compact, next);
}

export function resetRuleColumns<V extends RuleColumnsView>(view: V, compact: boolean): V {
  const { [compact ? 'compactRuleColumns' : 'ruleColumns']: _, ...rest } = view;
  return rest as V;
}

/** CSS grid columns for the shown rule columns, and the width below which the table scrolls sideways (rem). */
export function ruleGrid(cols: RuleColumnDef[]): { template: string; minRem: number } {
  const template = cols.map((c) => (c.grow ? `minmax(${c.min}rem, ${c.grow}fr)` : `${c.min}rem`)).join(' ');
  return { template, minRem: cols.reduce((s, c) => s + c.min, 0) + Math.max(0, cols.length - 1) };
}

/** "Bereinigen": the rules of one finding, shown under each other (Vincent, 2026-12-09). */
export interface RuleGroup {
  rules: CompiledRule[];
  /** Per rule: the columns to mark (rules/cleanup.ts). */
  marks?: Map<string, Set<Aspect>>;
  /** Per rule: the parts of its condition to mark. */
  parts?: Map<string, Set<number>>;
}

/** "Bereinigen": one check's findings, under its name. */
export interface RuleSection {
  key: string;
  title: string;
  groups: RuleGroup[];
  /** The line between a finding's first rule, the one the check is about, and the others (`CHECKS`). */
  by?: string;
  /**
   * "Regel möglich" (Vincent, 2026-12-10): rows that are proposals, not rules yet, by their row's id (the proposal's
   * key): no number; a tap opens the editor filled in, the count their transactions.
   */
  suggestions?: Map<string, RuleSuggestion>;
}

/** What a rule table sorts and filters by: its columns and the count at the end of each row. */
export type RuleKey = RuleColumnKey | 'count';

/** A rule's values as its row shows them. */
export interface RuleRow {
  /** The rule's id (a proposal's key). */
  id: string;
  /** Its place in the order, from 1; '' for a proposal. */
  nr: number | '';
  name: string;
  when: string;
  category: string;
  note: string;
  followUp: string;
  /** JJJJ-MM-TT, or ''. */
  created: string;
  /** Its number of transactions. */
  count: number;
}

export type RuleField = FieldDef<RuleRow, OrderContext | null> & { key: RuleKey };

const field = (key: RuleKey, label: string, kind: RuleField['kind']): RuleField => ({ key, label, kind, get: (r) => r[key] });
const KINDS: Record<RuleColumnKey, RuleField['kind']> = { nr: 'number', name: 'text', when: 'text', category: 'choice', note: 'text', followUp: 'text', created: 'date' };

/** Every column as sorting and filters see it, "Umsätze" (the count buttons' head) last, as in the row. */
export const RULE_FIELDS: RuleField[] = [...RULE_COLUMNS.map((c) => field(c.key, c.label, KINDS[c.key])), field('count', 'Umsätze', 'number')];
export const RULE_FIELD = new Map(RULE_FIELDS.map((f) => [f.key, f]));

/** Sort levels, the first decides; none: the rules' order. */
export type RuleSort = { key: RuleKey; desc: boolean }[];
export type RuleFilters = Partial<Record<RuleKey, Filter>>;

export const activeRuleFilters = (filters: RuleFilters): { def: RuleField; filter: Filter }[] =>
  RULE_FIELDS.map((def) => ({ def, filter: filters[def.key] })).filter((x): x is { def: RuleField; filter: Filter } => isActive(x.filter));

/**
 * A click on a head: ascending, descending, then the rules' order again (Vincent, 2026-12-29, for "Umsätze", which starts
 * with the most). `add` (Shift): as a further level, or this level's next way, the last one taking it out.
 */
export function nextRuleSort(sort: RuleSort, key: RuleKey, add = false): RuleSort {
  const ways = key === 'count' ? [true, false] : [false, true];
  const now = sort.find((s) => s.key === key);
  const next = ways[now ? ways.indexOf(now.desc) + 1 : 0];
  if (next === undefined) return add ? sort.filter((s) => s.key !== key) : [];
  return withLevel(sort, { key, desc: next }, add);
}

/** A rule as sorting and filters see it. */
export function ruleRow(r: CompiledRule, nr: number | undefined, created: string | undefined, count: number): RuleRow {
  const e = r.entry;
  return { id: e.rule, nr: nr ?? '', name: e.comment ?? '', when: whenLabel(e.when), category: e.category ?? '', note: e.note ?? '', followUp: e.followUp ?? '', created: created?.slice(0, 10) ?? '', count };
}

/**
 * The sections as shown: filtered, then sorted, each section for itself. The rules of a finding stay together, in their
 * order: it stays whole when one of its rules passes the filters, and sorts by its first rule, the one found. Equal ones
 * keep the order as it was; a section with nothing left goes.
 */
export function viewSections(sections: RuleSection[], sort: RuleSort, filters: RuleFilters, row: (r: CompiledRule, s: RuleSection) => RuleRow, ctx: OrderContext | null = null): RuleSection[] {
  const active = activeRuleFilters(filters);
  if (!sort.length && !active.length) return sections;
  const compare = levelComparator(sort.map((s) => ({ def: RULE_FIELD.get(s.key)!, desc: s.desc })), ctx);
  return sections
    .map((s) => {
      const kept = s.groups
        .map((g) => ({ g, rows: g.rules.map((r) => row(r, s)) }))
        .filter(({ rows }) => rows.some((r) => active.every(({ def, filter }) => passes(def, filter, r, null))));
      if (sort.length) kept.sort((a, b) => compare(a.rows[0]!, b.rows[0]!));
      return { ...s, groups: kept.map((x) => x.g) };
    })
    .filter((s) => s.groups.length);
}

/**
 * A proposal of "Regel möglich" as a row of the rule table: what the rule would be, under the proposal's key. It is no
 * log line, so the fields only a stored rule has stay empty.
 */
export function suggestionRow(s: RuleSuggestion, name: string): CompiledRule {
  const entry = { type: 'rule', rule: s.key, when: s.when, category: s.category, comment: name, pos: -1 } as RuleEntry;
  return { entry, node: parseCondition(s.when), error: null };
}
