import type { Transaction } from '../transactions';
import { effectiveCategories, type CompiledRule, type Effective } from './apply';

/**
 * When chosen transactions are already decided by rules or by hand (Vincent, 2026-12-08): which rules decide them,
 * what deleting rules or manual categories does, and where a new rule can go so that it decides them. The first
 * matching rule decides and a manual category beats every rule, so a new rule at the end can't change what an older
 * rule decides.
 */

type Notes = { comments?: Map<string, string>; followUps?: Map<string, string> };

/** The rules, in their order, that decide at least one of these transactions. */
export function rulesDeciding(ids: Iterable<string>, effective: Map<string, Effective>, rules: CompiledRule[]): CompiledRule[] {
  const used = new Set<string>();
  for (const id of ids) {
    const r = effective.get(id)?.rule;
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
 * category. Their Kommentar goes with the category (merge.ts), so rules see none; their Nachverfolgen stays.
 */
export function manualDeleteEffect(txs: Transaction[], rules: CompiledRule[], notes: Notes = {}): { rule: number; none: number } {
  const after = effectiveCategories(txs, new Map(), rules, { followUps: notes.followUps });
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
): Place[] {
  const own = chosen ? matches.filter((t) => chosen.has(t.id)) : matches;
  const candidates = rulesDeciding(
    own.map((t) => t.id),
    effective,
    rules,
  );
  if (!candidates.length) return [];
  const index = new Map(rules.map((r, i) => [r.entry.rule, i]));
  const place = (before: string | null, pos: number): Place => {
    // The new rule decides a transaction there unless it is manual or a rule before that place decides it now.
    const decided = matches.filter((t) => {
      const e = effective.get(t.id);
      if (!e) return true;
      if (!e.rule) return false;
      return (index.get(e.rule) ?? Infinity) >= pos;
    });
    return { before, decides: decided.length, unchosen: chosen ? decided.filter((t) => !chosen.has(t.id)).length : 0 };
  };
  return [...candidates.map((r) => place(r.entry.rule, index.get(r.entry.rule)!)), place(null, rules.length)];
}
