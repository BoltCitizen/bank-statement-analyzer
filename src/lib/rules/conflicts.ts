import type { Transaction } from '../transactions';
import { effectiveCategories, type CompiledRule, type Effective } from './apply';

/**
 * When chosen transactions are already decided by rules or by hand (Vincent, 2026-12-08): which rules decide them,
 * what deleting rules or manual categories does, and where a new rule can go so that it decides them. The first
 * matching rule decides and a manual category beats every rule, so a new rule at the end can't change what an older
 * rule decides.
 */

type Notes = { comments?: Map<string, string>; followUps?: Map<string, string> };

/**
 * The rules, in their order, that decide at least one of these transactions; `partRules` adds the rule that split a
 * part (its rule id per part id), whether or not that rule also gives the part its category.
 */
export function rulesDeciding(ids: Iterable<string>, effective: Map<string, Effective>, rules: CompiledRule[], partRules?: Map<string, string>): CompiledRule[] {
  const used = new Set<string>();
  for (const id of ids) {
    const r = effective.get(id)?.rule ?? partRules?.get(id);
    if (r) used.add(r);
  }
  return rules.filter((r) => used.has(r.entry.rule));
}

/** Deleting these rules: of the transactions they decide, how many another rule decides then, and how many end up without a category. */
export function ruleDeleteEffect(
  transactions: Iterable<Transaction>,
  effective: Map<string, Effective>,
  rules: CompiledRule[],
  gone: Set<string>,
  notes: Notes = {},
): { other: number; none: number } {
  const hit = [...transactions].filter((t) => {
    const r = effective.get(t.id)?.rule;
    return !!r && gone.has(r);
  });
  const after = effectiveCategories(
    hit,
    new Map(),
    rules.filter((r) => !gone.has(r.entry.rule)),
    notes,
  );
  const other = hit.filter((t) => after.has(t.id)).length;
  return { other, none: hit.length - other };
}

/**
 * Deleting the manual category of these transactions: how many a rule decides then, and how many end up without a
 * category. Their Kommentar and Nachverfolgen stay (since 2026-12-17 the Kommentar is the transaction's own).
 */
export function manualDeleteEffect(txs: Transaction[], rules: CompiledRule[], notes: Notes = {}): { rule: number; none: number } {
  const after = effectiveCategories(txs, new Map(), rules, notes);
  const rule = txs.filter((t) => after.has(t.id)).length;
  return { rule, none: txs.length - rule };
}

/** A place for a new rule: before an existing rule (its id), or at the end (null). */
export interface Place {
  before: string | null;
  /** Transactions the new rule decides there. */
  decides: number;
  /** Of those, how many are not among the chosen ones (it takes them from the rules after it). */
  unchosen: number;
}

/**
 * Where a new rule can go when rules already decide some of the transactions it is made from (chosen, else all it
 * matches): before each of those rules, or at the end. Empty when no rule decides any of them, so it goes at the end.
 */
export function placesFor(
  matches: Transaction[],
  chosen: Set<string> | null,
  effective: Map<string, Effective>,
  rules: CompiledRule[],
  partRules?: Map<string, string>,
): Place[] {
  const own = chosen ? matches.filter((t) => chosen.has(t.id)) : matches;
  const candidates = rulesDeciding(
    own.map((t) => t.id),
    effective,
    rules,
    partRules,
  );
  if (!candidates.length) return [];
  const index = new Map(rules.map((r, i) => [r.entry.rule, i]));
  const place = (before: string | null, pos: number): Place => {
    const ids = decidedAt(matches, effective, rules, pos, undefined, partRules);
    const decided = matches.filter((t) => ids.has(t.id));
    return { before, decides: decided.length, unchosen: chosen ? decided.filter((t) => !chosen.has(t.id)).length : 0 };
  };
  return [...candidates.map((r) => place(r.entry.rule, index.get(r.entry.rule)!)), place(null, rules.length)];
}

/**
 * Of the transactions a rule's condition matches, those it decides, or would decide, at place `pos` in the order (the
 * index it has or would get; the rules before it decide first): not categorized by hand, and no rule before that place
 * decides them now. What the rules in `self` decide now counts as its own (the rule itself, and the rules a merge
 * replaces). "Nur diese Regel" in every rule preview (Vincent, 2026-12-11).
 */
export function decidedAt(
  matches: Iterable<Transaction>,
  effective: Map<string, Effective>,
  rules: CompiledRule[],
  pos: number,
  self: ReadonlySet<string> = new Set(),
  partRules?: Map<string, string>,
): Set<string> {
  const index = new Map(rules.map((r, i) => [r.entry.rule, i]));
  const out = new Set<string>();
  for (const t of matches) {
    // A part of a rule split stays its rule's, also with no category from it or a manual one (Vincent, 2026-12-20).
    const e = effective.get(t.id);
    const rule = partRules?.get(t.id) ?? e?.rule;
    if (rule ? self.has(rule) || (index.get(rule) ?? Infinity) >= pos : !e) out.add(t.id);
  }
  return out;
}
