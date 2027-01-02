/**
 * "Regel möglich" in Bereinigen (Vincent, 2026-12-09: "dass die App durch manuelle Kategorisierung durchgeht und
 * schaut, aus welchen man eine Regel machen kann"; 2026-12-10 his choice: a section of Bereinigen). The app only
 * proposes: a proposal becomes a rule after "Übernehmen", or after "Speichern" in the editor it opens.
 *
 * For each category, the conditions that cover its manual categorizations that no rule decides, from the most stable
 * field (Mandatsreferenz, Gläubiger-ID, IBAN, party, then a word of the purpose), as the Python app's suggestions did.
 * A proposal covers at least as many of them as Einstellungen says (10 by default; Vincent, 2027-01-02), never touches
 * a transaction categorized differently by hand and must do more than repeat one manual choice. A manual categorization a rule decides is either "Manuell wie Regel" (same category) or an exception (another
 * one): neither is proposed.
 */
import type { TxState } from './log/merge';
import { categoryKey } from './names';
import { compareCategories } from './catsearch';
import { effectiveCategories, type CompiledRule, type Effective } from './rules/apply';
import type { TextField, TextOp } from './rules/ast';
import { casefold, evaluate } from './rules/evaluate';
import { renderNode } from './rules/parse';
import type { Transaction } from './transactions';

export interface Thresholds {
  /** A value needs at least this many letters, or */
  minLetters: number;
  /** at least this many digits. */
  minDigits: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = { minLetters: 3, minDigits: 3 };

/** From how many manual categorizations a rule is proposed, unless Einstellungen says otherwise (Vincent, 2027-01-02). */
export const DEFAULT_SUGGEST_MIN = 10;

/** The number typed in Einstellungen: null when empty (the default), undefined when it is no whole number from 1. */
export function parseSuggestMin(text: string): number | null | undefined {
  const s = text.trim();
  if (!s) return null;
  const n = /^\d+$/.test(s) ? Number(s) : 0;
  return Number.isSafeInteger(n) && n >= 1 ? n : undefined;
}

export interface RuleSuggestion {
  /** Stable while category, field and value stay: the proposal's place in a selection. */
  key: string;
  /** Canonical condition. */
  when: string;
  category: string;
  field: TextField;
  value: string;
  /** The manual categorizations of this category, no rule deciding them, that the rule would decide. */
  covered: string[];
  /** Transactions without category it would categorize. */
  adds: string[];
  /** Every transaction its condition matches. */
  matches: string[];
}

/** Marks a proposal's key, so it never meets a rule's id in one selection. */
export const SUGGESTION = 'vorschlag\u001e';

/** Fields a suggestion can use, most stable first; the party is the other one, never the account holder. */
const FIELDS: { field: TextField; op: TextOp; weight: number; values: (t: Transaction) => string[] }[] = [
  { field: 'mandatsreferenz', op: 'is', weight: 5, values: (t) => [t.row['Mandatsreferenz'] ?? ''] },
  { field: 'glaeubiger_id', op: 'is', weight: 4, values: (t) => [t.row['Gläubiger-ID'] ?? ''] },
  { field: 'iban', op: 'is', weight: 3, values: (t) => [t.row['IBAN'] ?? ''] },
  { field: 'zahlungspartei', op: 'contains', weight: 2, values: (t) => [t.amountCents < 0 ? t.payee : t.payer] },
  { field: 'verwendungszweck', op: 'contains', weight: 1, values: (t) => words(t.purpose) },
];
/** The op a field's proposals use ("Nie vorschlagen" in Einstellungen shows the fragment with it). */
export const SUGGESTION_OP = new Map<string, TextOp>(FIELDS.map((f) => [f.field, f.op]));

function words(s: string): string[] {
  return s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function useful(v: string, th: Thresholds): boolean {
  const letters = (v.match(/\p{L}/gu) ?? []).length;
  const digits = (v.match(/\p{N}/gu) ?? []).length;
  return letters >= th.minLetters || digits >= th.minDigits;
}

export const exclusionKey = (field: string, value: string) => `${field}\u001f${casefold(value.trim())}`;

const LETTERS = /\p{L}+/gu;
const DIGITS = /\p{N}+/gu;
const letterRuns = (s: string): string[] => casefold(s).match(LETTERS) ?? [];
const digitRuns = (s: string): string[] => s.match(DIGITS) ?? [];

/**
 * Which transactions a one-field condition matches, fast enough for thousands of transactions and proposals: an
 * "is" looks its value up; a "contains" only checks the transactions that hold every letter run of the value as a
 * whole run ("contains" needs non-letters around the match, so each run of the value is a whole run of the text);
 * a value of digits only (a contract number) may lie inside a longer number, so the transactions come from the numbers
 * that hold it, found by their groups of three digits. Evaluate decides. Results are kept per condition.
 */
class Matcher {
  private readonly exact = new Map<TextField, Map<string, number[]>>();
  private readonly runs = new Map<TextField, Map<string, number[]>>();
  /** Per field: every number in its texts, with the transactions holding it; and each group of three digits, with its numbers. */
  private readonly numbers = new Map<TextField, Map<string, number[]>>();
  private readonly triples = new Map<TextField, Map<string, string[]>>();
  private readonly done = new Map<string, number[]>();

  constructor(private readonly txs: Transaction[]) {
    const add = <T,>(m: Map<string, T[]>, k: string, v: T) => {
      const list = m.get(k);
      if (!list) m.set(k, [v]);
      else if (list.at(-1) !== v) list.push(v);
    };
    const texts: Record<string, (t: Transaction) => string[]> = {
      mandatsreferenz: (t) => [t.row['Mandatsreferenz'] ?? ''],
      glaeubiger_id: (t) => [t.row['Gläubiger-ID'] ?? ''],
      iban: (t) => [t.row['IBAN'] ?? ''],
      zahlungspartei: (t) => [t.row['Zahlungspflichtige*r'] ?? '', t.row['Zahlungsempfänger*in'] ?? ''],
      verwendungszweck: (t) => [t.row['Verwendungszweck'] ?? ''],
    };
    for (const f of FIELDS) {
      const m = new Map<string, number[]>();
      const nums = new Map<string, number[]>();
      const tri = new Map<string, string[]>();
      txs.forEach((t, i) => {
        for (const v of texts[f.field]!(t)) {
          if (f.op === 'is') add(m, casefold(v), i);
          else {
            for (const r of letterRuns(v)) add(m, r, i);
            for (const d of digitRuns(v)) {
              if (!nums.has(d)) for (let k = 0; k + 3 <= d.length; k++) add(tri, d.slice(k, k + 3), d);
              add(nums, d, i);
            }
          }
        }
      });
      (f.op === 'is' ? this.exact : this.runs).set(f.field, m);
      this.numbers.set(f.field, nums);
      this.triples.set(f.field, tri);
    }
  }

  /** The transactions whose field holds a number containing this one (three digits or more). */
  private holding(field: TextField, digits: string): number[] {
    const tri = this.triples.get(field)!;
    let numbers: string[] | undefined;
    for (let k = 0; k + 3 <= digits.length; k++) {
      const list = tri.get(digits.slice(k, k + 3)) ?? [];
      if (!numbers || list.length < numbers.length) numbers = list;
    }
    const nums = this.numbers.get(field)!;
    const out = new Set<number>();
    for (const n of numbers ?? []) if (n.includes(digits)) for (const i of nums.get(n)!) out.add(i);
    return [...out].sort((a, b) => a - b);
  }

  matches(field: TextField, op: TextOp, value: string): number[] {
    const key = `${field}\u001f${op}\u001f${casefold(value)}`;
    const hit = this.done.get(key);
    if (hit) return hit;
    let pool: number[] | undefined;
    if (op === 'is') pool = this.exact.get(field)?.get(casefold(value)) ?? [];
    else {
      const index = this.runs.get(field)!;
      for (const r of letterRuns(value)) {
        const list = index.get(r) ?? [];
        if (!pool || list.length < pool.length) pool = list;
      }
      if (!pool) {
        const longest = digitRuns(value).sort((a, b) => b.length - a.length)[0];
        if (longest && longest.length >= 3) pool = this.holding(field, longest);
      }
    }
    const node = { kind: 'text' as const, field, op, value };
    const out = (pool ?? this.txs.map((_, i) => i)).filter((i) => evaluate(node, { row: this.txs[i]!.row }));
    this.done.set(key, out);
    return out;
  }
}

export interface SuggestInput {
  transactions: Transaction[];
  /** Categories set by hand (log state). */
  manual: Map<string, TxState>;
  rules: CompiledRule[];
  /** Every transaction's category now (manual first, then rules). */
  effective: Map<string, Effective>;
  /** "Nie vorschlagen" keys (exclusionKey). */
  exclusions: Set<string>;
  /** Follow-up notes, which rules can look at. */
  followUps?: Map<string, string>;
  /** A category no rule may lead to (a closed Vorgang, Vincent 2026-12-08). */
  closed?: (category: string) => boolean;
  /** A proposal covers at least this many manual categorizations. */
  min: number;
  th?: Thresholds;
}

/**
 * The proposals, the most manual categorizations covered first. Per category greedily: the best condition, then the
 * best for what it left, until every one is covered or nothing more covers one; best is what covers most, then the
 * most stable field.
 */
export function suggestRules(input: SuggestInput): RuleSuggestion[] {
  const { transactions: txs, manual, rules, effective, exclusions, min, th = DEFAULT_THRESHOLDS } = input;
  const own = txs.filter((t) => {
    const m = manual.get(t.id);
    return !!m?.category && !m.conflict;
  });
  // A rule matching one at all decides it once the manual category is gone: those are not ours.
  const ruled = effectiveCategories(own, new Map(), rules, { followUps: input.followUps });
  const sources = new Map<string, Transaction[]>();
  const names = new Map<string, string>();
  for (const t of own) {
    if (ruled.get(t.id)) continue;
    const category = manual.get(t.id)!.category!;
    if (input.closed?.(category)) continue;
    const k = categoryKey(category);
    if (!names.has(k)) names.set(k, category);
    sources.set(k, [...(sources.get(k) ?? []), t]);
  }
  const matcher = new Matcher(txs);
  const out: (RuleSuggestion & { weight: number })[] = [];
  for (const [k, list] of sources) {
    const category = names.get(k)!;
    const mine = new Set(list.map((t) => t.id));
    const tried = new Set<string>();
    const candidates: (RuleSuggestion & { weight: number })[] = [];
    for (const t of list) {
      for (const f of FIELDS) {
        for (const raw of f.values(t)) {
          const value = raw.trim();
          if (!value || !useful(value, th)) continue;
          const ex = exclusionKey(f.field, value);
          if (tried.has(ex) || exclusions.has(ex)) continue;
          tried.add(ex);
          const hits = matcher.matches(f.field, f.op, value);
          let conflict = false;
          const covered: string[] = [];
          const adds: string[] = [];
          for (const i of hits) {
            const x = txs[i]!;
            const m = manual.get(x.id)?.category;
            if (m) {
              if (categoryKey(m) !== k) {
                conflict = true;
                break;
              }
              if (mine.has(x.id)) covered.push(x.id);
            } else if (!effective.get(x.id)) adds.push(x.id);
          }
          if (conflict || covered.length < Math.max(min, 1) || covered.length + adds.length < 2) continue;
          const when = renderNode({ kind: 'text', field: f.field, op: f.op, value });
          candidates.push({ key: `${SUGGESTION}${k}\u001e${ex}`, when, category, field: f.field, value, covered, adds, matches: hits.map((i) => txs[i]!.id), weight: f.weight });
        }
      }
    }
    // Greedy: the best candidate, then the best for what it left uncovered.
    const left = new Set(mine);
    while (left.size) {
      const score = (c: (typeof candidates)[number]) => c.covered.filter((id) => left.has(id)).length;
      const best = candidates
        .filter((c) => score(c) > 0)
        .sort((a, b) => score(b) - score(a) || b.weight - a.weight || b.adds.length - a.adds.length || a.value.length - b.value.length)[0];
      if (!best) break;
      for (const id of best.covered) left.delete(id);
      out.push(best);
    }
  }
  return out
    .sort((a, b) => b.covered.length - a.covered.length || compareCategories(a.category, b.category) || b.weight - a.weight || a.value.localeCompare(b.value, 'de'))
    .map(({ weight: _w, ...s }) => s);
}

/** What "Übernehmen" of these proposals, in this order and at the end of the rules, does. */
export function adoptEffect(list: RuleSuggestion[]): { rules: number; covered: number; adds: number } {
  const covered = new Set<string>();
  const adds = new Set<string>();
  for (const s of list) {
    for (const id of s.covered) covered.add(id);
    for (const id of s.adds) adds.add(id);
  }
  return { rules: list.length, covered: covered.size, adds: adds.size };
}

/** The footer's sentence before "Übernehmen" (Vincent, 2026-12-08: no question, the footer says it). */
export function adoptText(e: { rules: number; covered: number; adds: number }): string {
  const rules = e.rules === 1 ? '1 neue Regel' : `${e.rules} neue Regeln`;
  const covered = e.covered === 1 ? '1 manuell kategorisierter steht' : `${e.covered} manuell kategorisierte stehen`;
  const adds = e.adds ? (e.adds === 1 ? ', 1 ohne Kategorie bekommt eine' : `, ${e.adds} ohne Kategorie bekommen eine`) : '';
  return `Übernehmen: ${rules} am Ende. ${covered} danach unter „Manuell wie Regel“${adds}.`;
}
