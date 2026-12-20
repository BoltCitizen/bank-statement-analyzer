import type { RuleEntry } from '../log/types';
import type { TxState } from '../log/merge';
import type { Transaction } from '../transactions';
import type { Node } from './ast';
import { evaluate } from './evaluate';
import { parseCondition } from './parse';

export interface Effective {
  category: string;
  /** Set when a rule (not a manual choice) gave the category. */
  rule?: string;
}

export interface CompiledRule {
  entry: RuleEntry;
  node: Node | null;
  error: string | null;
}

export function compileRules(rules: RuleEntry[]): CompiledRule[] {
  return rules.map((entry) => {
    try {
      return { entry, node: parseCondition(entry.when), error: null };
    } catch (e) {
      return { entry, node: null, error: (e as Error).message };
    }
  });
}

/** Manual first; otherwise the first matching rule in order; otherwise none. */
export function effectiveCategories(
  transactions: Iterable<Transaction>,
  manual: Map<string, TxState>,
  rules: CompiledRule[],
  notes: { comments?: Map<string, string>; followUps?: Map<string, string> } = {},
): Map<string, Effective> {
  const out = new Map<string, Effective>();
  for (const t of transactions) {
    const m = manual.get(t.id)?.category;
    if (m) {
      out.set(t.id, { category: m });
      continue;
    }
    // A rule's part has the category of its place in the rule's split (none: it waits in Kategorisieren).
    const spec = t.part?.rule;
    if (spec) {
      if (spec.category) out.set(t.id, { category: spec.category, rule: spec.rule });
      continue;
    }
    for (const r of rules) {
      if (r.node && evaluate(r.node, { row: t.row, comment: notes.comments?.get(t.id), followUp: notes.followUps?.get(t.id) ?? null })) {
        out.set(t.id, { category: r.entry.category, rule: r.entry.rule });
        break;
      }
    }
  }
  return out;
}
