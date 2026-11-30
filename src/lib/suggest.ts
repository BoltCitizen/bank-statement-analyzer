/**
 * Rule suggestions from manual categorizations. The app only proposes; a
 * suggestion counts after "Übernehmen" (or after saving it in the editor).
 */
import type { TxState } from './log/merge';
import type { Effective } from './rules/apply';
import type { TextOp, TextField } from './rules/ast';
import { casefold, evaluate } from './rules/evaluate';
import { renderNode } from './rules/parse';
import type { Transaction } from './transactions';

export interface Thresholds {
  /** A purpose word needs at least this many letters, or */
  minLetters: number;
  /** at least this many digits. */
  minDigits: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = { minLetters: 3, minDigits: 3 };

export interface RuleSuggestion {
  /** Canonical condition. */
  when: string;
  category: string;
  field: TextField;
  value: string;
  /** Manual categorizations of this category the rule would cover. */
  covers: number;
  /** Transactions without category it would categorize. */
  adds: number;
}

/** Fields a suggestion can use, most stable first. */
const FIELDS: { field: TextField; op: TextOp; weight: number; values: (t: Transaction) => string[] }[] = [
  { field: 'mandatsreferenz', op: 'is', weight: 5, values: (t) => [t.row['Mandatsreferenz']] },
  { field: 'glaeubiger_id', op: 'is', weight: 4, values: (t) => [t.row['Gläubiger-ID']] },
  { field: 'iban', op: 'is', weight: 3, values: (t) => [t.row['IBAN']] },
  { field: 'zahlungspartei', op: 'contains', weight: 2, values: (t) => [t.amountCents < 0 ? t.payee : t.payer] },
  { field: 'verwendungszweck', op: 'contains', weight: 1, values: (t) => words(t.purpose) },
];

function words(s: string): string[] {
  return s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function useful(v: string, th: Thresholds): boolean {
  const letters = (v.match(/\p{L}/gu) ?? []).length;
  const digits = (v.match(/\p{N}/gu) ?? []).length;
  return letters >= th.minLetters || digits >= th.minDigits;
}

export const exclusionKey = (field: string, value: string) => `${field}\u001f${casefold(value.trim())}`;

/**
 * For each category: the conditions that cover its manual categorizations
 * that no rule covers yet, without touching a transaction categorized
 * differently by hand, and doing more than repeat the single manual choice.
 * Best first: covers most, then the most stable field.
 */
export function suggestRules(
  transactions: Transaction[],
  manual: Map<string, TxState>,
  effective: Map<string, Effective>,
  ruleCategory: (tx: Transaction) => string | null,
  exclusions: Set<string>,
  th: Thresholds = DEFAULT_THRESHOLDS,
  perCategory = 2,
): RuleSuggestion[] {
  // Manual choices no rule gives already.
  const open = new Map<string, Transaction[]>();
  for (const t of transactions) {
    const cat = manual.get(t.id)?.category;
    if (!cat || ruleCategory(t) === cat) continue;
    open.set(cat, [...(open.get(cat) ?? []), t]);
  }
  const out: RuleSuggestion[] = [];
  for (const [category, sources] of [...open.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'de'))) {
    const tried = new Set<string>();
    const candidates: (RuleSuggestion & { weight: number; covered: Set<string> })[] = [];
    for (const t of sources) {
      for (const f of FIELDS) {
        for (const raw of f.values(t)) {
          const value = raw.trim();
          if (!value || !useful(value, th)) continue;
          const key = exclusionKey(f.field, value);
          if (tried.has(key) || exclusions.has(key)) continue;
          tried.add(key);
          const node = { kind: 'text' as const, field: f.field, op: f.op, value };
          let conflict = false;
          let adds = 0;
          const covered = new Set<string>();
          for (const x of transactions) {
            if (!evaluate(node, { row: x.row })) continue;
            const m = manual.get(x.id)?.category;
            if (m && m !== category) {
              conflict = true;
              break;
            }
            if (m === category) {
              if (sources.includes(x)) covered.add(x.id);
            } else if (!effective.get(x.id)) adds++;
          }
          if (conflict || !covered.size || covered.size + adds < 2) continue;
          candidates.push({ when: renderNode(node), category, field: f.field, value, covers: covered.size, adds, weight: f.weight, covered });
        }
      }
    }
    // Greedy: best candidate, then the best for what it left uncovered.
    const left = new Set(sources.map((s) => s.id));
    for (let n = 0; n < perCategory && left.size; n++) {
      const score = (c: (typeof candidates)[number]) => [...c.covered].filter((id) => left.has(id)).length;
      const best = candidates
        .filter((c) => score(c) > 0)
        .sort((a, b) => score(b) - score(a) || b.weight - a.weight || b.adds - a.adds || a.value.length - b.value.length)[0];
      if (!best) break;
      for (const id of best.covered) left.delete(id);
      const { weight: _w, covered: _c, ...s } = best;
      out.push(s);
    }
  }
  return out;
}
