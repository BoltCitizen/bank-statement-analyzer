/**
 * "Kategorisieren": the Python app's categorization workflow. Of the transactions
 * without category and without open follow-up, it shows one group at a time:
 * a word of a party or the purpose, or a whole reference value, with the largest
 * total (or the newest / oldest transaction). Ported from Agent Scope
 * (main_menu.get_shown_group_view, volume_analysis).
 */
import type { RawRow } from './dkb/statement';
import type { TextField } from './rules/ast';
import { casefold } from './rules/evaluate';
import { renderNode } from './rules/parse';
import type { Transaction } from './transactions';

/** Columns a group can come from, in the Python app's order (it decides ties). */
export const GROUP_COLUMNS = [
  { column: 'Zahlungspflichtige*r', field: 'zahlungspflichtiger', word: true },
  { column: 'Zahlungsempfänger*in', field: 'zahlungsempfaenger', word: true },
  { column: 'Verwendungszweck', field: 'verwendungszweck', word: true },
  { column: 'IBAN', field: 'iban', word: false },
  { column: 'Gläubiger-ID', field: 'glaeubiger_id', word: false },
  { column: 'Mandatsreferenz', field: 'mandatsreferenz', word: false },
  { column: 'Kundenreferenz', field: 'kundenreferenz', word: false },
] as const satisfies readonly { column: keyof RawRow; field: TextField; word: boolean }[];

export type GroupColumn = (typeof GROUP_COLUMNS)[number]['column'];

/** Which group is shown first (the Python app's "Shown group"). */
export type GroupMode = 'volume' | 'expenses' | 'income' | 'newest' | 'oldest';

export const GROUP_MODES: [GroupMode, string][] = [
  ['volume', 'Größte Summe'],
  ['expenses', 'Größte Ausgaben'],
  ['income', 'Größte Einnahmen'],
  ['newest', 'Neuester Umsatz'],
  ['oldest', 'Ältester Umsatz'],
];

/** A word needs this many characters, a number this many digits (Python defaults group_min_letters/digits). */
export const GROUP_MIN_LETTERS = 2;
export const GROUP_MIN_DIGITS = 3;

export interface Group {
  column: GroupColumn;
  /** Casefolded word, or the whole value. */
  value: string;
  /** Rule condition that describes the group ("contains" for a word, "is" for a value). */
  when: string;
  members: Transaction[];
}

/** Key of a value that is never used for grouping ("Nie gruppieren"). */
export const ignoreKey = (column: string, value: string) => `${column}\u001f${casefold(value.trim())}`;

/** The distinct words of a cell, casefolded, in order (Python extract_words). */
export function groupWords(cell: string): string[] {
  const out: string[] = [];
  for (const raw of cell.match(/[\p{L}\p{N}]+/gu) ?? []) {
    const w = casefold(raw);
    const ok = /^\p{N}+$/u.test(w) ? w.length >= GROUP_MIN_DIGITS : w.length >= GROUP_MIN_LETTERS;
    if (ok && !out.includes(w)) out.push(w);
  }
  return out;
}

function valuesOf(t: Transaction, c: (typeof GROUP_COLUMNS)[number]): string[] {
  const cell = (t.row[c.column] ?? '').trim();
  if (!cell) return [];
  return c.word ? groupWords(cell) : [cell];
}

interface Candidate {
  col: (typeof GROUP_COLUMNS)[number];
  value: string;
  members: Transaction[];
  volume: number;
  income: number;
  expenses: number;
}

function candidates(txs: Transaction[], ignored: Set<string>): Candidate[][] {
  return GROUP_COLUMNS.map((col) => {
    const byValue = new Map<string, Candidate>();
    for (const t of txs) {
      for (const value of valuesOf(t, col)) {
        if (ignored.has(ignoreKey(col.column, value))) continue;
        let c = byValue.get(value);
        if (!c) byValue.set(value, (c = { col, value, members: [], volume: 0, income: 0, expenses: 0 }));
        c.members.push(t);
        c.volume += Math.abs(t.amountCents);
        if (t.amountCents > 0) c.income += t.amountCents;
        else c.expenses -= t.amountCents;
      }
    }
    // Same order as the Python app: by value, then the largest volume first (stable).
    return [...byValue.values()].sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0)).sort((a, b) => b.volume - a.volume);
  });
}

function toGroup(c: Candidate): Group {
  return { column: c.col.column, value: c.value, when: groupCondition(c.col.column, c.value), members: c.members };
}

/** The condition a rule for this group starts with. */
export function groupCondition(column: GroupColumn, value: string): string {
  const col = GROUP_COLUMNS.find((c) => c.column === column)!;
  return renderNode({ kind: 'text', field: col.field, op: col.word ? 'contains' : 'is', value });
}

/**
 * The group to show for these transactions, or null if none has one (all
 * fields empty or ignored, or no income / expenses for that mode).
 */
export function topGroup(txs: Transaction[], mode: GroupMode, ignored: Set<string> = new Set()): Group | null {
  if (!txs.length) return null;
  const cols = candidates(txs, ignored);
  if (mode === 'newest' || mode === 'oldest') {
    // The transaction first, then the group around it that is largest, most specific, biggest.
    let target = txs[0]!;
    for (const t of txs) if (mode === 'newest' ? t.date > target.date : t.date < target.date) target = t;
    let best: Candidate | null = null;
    const key = (c: Candidate) => [c.members.length, c.value.length, c.volume];
    for (const col of cols) {
      for (const c of col) {
        if (!c.members.includes(target)) continue;
        if (!best || greater(key(c), key(best))) best = c;
      }
    }
    return best ? toGroup(best) : null;
  }
  const metric = (c: Candidate) => (mode === 'income' ? c.income : mode === 'expenses' ? c.expenses : c.volume);
  let best: Candidate | null = null;
  for (const col of cols) {
    // Within a column the first with the largest metric; across columns only a larger one wins.
    let top: Candidate | null = null;
    for (const c of col) if (!top || metric(c) > metric(top)) top = c;
    if (top && (!best || metric(top) > metric(best))) best = top;
  }
  if (!best || metric(best) <= 0) return null;
  return toGroup(best);
}

function greater(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

// ---------------------------------------------------------------------------
// Rule condition from example transactions: port of Agent Scope rule_suggestion.py
// (suggest_condition), without its regex mode. Every useful fragment all examples
// share becomes a condition; they are joined with AND.

/** A word needs this many characters, a number this many digits (Python rule_min_letters/digits). */
const RULE_MIN_LETTERS = 2;
const RULE_MIN_DIGITS = 3;
const WORD = /[\p{L}\p{N}]+/gu;

const RULE_FIELDS: [TextField, keyof RawRow][] = [
  ['zahlungspflichtiger', 'Zahlungspflichtige*r'],
  ['zahlungsempfaenger', 'Zahlungsempfänger*in'],
  ['verwendungszweck', 'Verwendungszweck'],
  ['umsatztyp', 'Umsatztyp'],
  ['iban', 'IBAN'],
  ['glaeubiger_id', 'Gläubiger-ID'],
  ['mandatsreferenz', 'Mandatsreferenz'],
  ['kundenreferenz', 'Kundenreferenz'],
];

interface Exclusion {
  field: string;
  value: string;
}

const tokens = (s: string) => s.match(WORD) ?? [];
const words = (s: string) => [...s.matchAll(WORD)];
const q = (field: string, op: string, value: string) => renderNode({ kind: 'text', field: field as TextField, op: op as 'is', value });

function isRuleWord(w: string): boolean {
  return /^\p{N}+$/u.test(w) ? w.length >= RULE_MIN_DIGITS : w.length >= RULE_MIN_LETTERS;
}

function containsSeq(toks: string[], cand: string[]): boolean {
  const t = toks.map(casefold);
  const c = cand.map(casefold);
  for (let i = 0; i + c.length <= t.length; i++) if (c.every((x, k) => t[i + k] === x)) return true;
  return false;
}

/** Longest word runs of the first example's values that every other example has (in one of its values). */
export function sharedWordSequences(options: string[][], ignored: string[][] = [], blocked: string[][] = []): string[][] {
  if (!options.length) return [];
  const first = options[0]!.map(tokens);
  const picked: { o: number; start: number; cand: string[] }[] = [];
  const keys = new Set<string>();
  first.forEach((toks, o) => {
    const used = toks.map(() => false);
    for (let len = toks.length; len > 0; len--) {
      for (let start = 0; start + len <= toks.length; start++) {
        if (used.slice(start, start + len).some(Boolean)) continue;
        const cand = toks.slice(start, start + len);
        if (ignored.some((ig) => containsSeq(ig, cand))) continue;
        if (blocked.some((b) => containsSeq(cand, b))) continue;
        if (!options.slice(1).every((vals) => vals.some((v) => containsSeq(tokens(v), cand)))) continue;
        const key = cand.map(casefold).join('\u001f');
        if (!keys.has(key)) {
          picked.push({ o, start, cand });
          keys.add(key);
        }
        for (let k = start; k < start + len; k++) used[k] = true;
      }
    }
  });
  return picked.sort((a, b) => a.o - b.o || a.start - b.start).map((p) => p.cand);
}

/** The run as written in the first example, if every other example contains exactly that text. */
function sharedLiteral(shared: string[], options: string[][]): string | null {
  const folded = shared.map(casefold);
  for (const value of options[0] ?? []) {
    const m = words(value);
    for (let start = 0; start + folded.length <= m.length; start++) {
      const run = m.slice(start, start + folded.length);
      if (!run.every((x, k) => casefold(x[0]) === folded[k])) continue;
      const last = run.at(-1)!;
      const cand = value.slice(run[0]!.index!, last.index! + last[0].length);
      if (options.slice(1).every((vals) => vals.some((v) => casefold(v).includes(casefold(cand))))) return cand;
    }
  }
  return null;
}

function sharedWordsConditions(field: string, shared: string[], options: string[][]): string[] {
  const literal = sharedLiteral(shared, options);
  if (literal && shared.some(isRuleWord)) return [q(field, 'contains', literal)];
  return dedupe(shared.filter(isRuleWord).map((w) => q(field, 'contains', w)));
}

function dedupe(conds: string[]): string[] {
  const seen = new Set<string>();
  return conds.filter((c) => {
    const k = casefold(c);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function fieldConditions(field: TextField, column: keyof RawRow, txs: Transaction[], ex: Exclusion[]): string[] {
  const values = txs.map((t) => t.row[column] ?? '');
  const unique = new Map(values.map((v) => [casefold(v), v]));
  if (unique.size === 1) {
    const v = [...unique.values()][0]!;
    // Python also writes `field is ""` for a column empty in all examples; that says nothing, so it is left out.
    return v.trim() ? [q(field, 'is', v)] : [];
  }
  if (field === 'iban') return [`(${[...unique.values()].filter((v) => v.trim()).map((v) => q('iban', 'is', v)).join(' OR ')})`];
  const blocked: string[][] = [];
  for (const e of ex) {
    if (e.field !== field) continue;
    const toks = tokens(e.value).map(casefold);
    if (!toks.length) continue;
    blocked.push(toks, ...toks.map((t) => [t]));
  }
  const opts = values.map((v) => [v]);
  return dedupe(sharedWordSequences(opts, [], blocked).flatMap((w) => sharedWordsConditions(field, w, opts)));
}

function partyConditions(txs: Transaction[]): string[] {
  const rows = txs.map((t) => [t.row['Zahlungspflichtige*r'] ?? '', t.row['Zahlungsempfänger*in'] ?? '']);
  if (!rows.length) return [];
  let shared = new Set(rows[0]!.map(casefold));
  for (const r of rows.slice(1)) {
    const f = new Set(r.map(casefold));
    shared = new Set([...shared].filter((x: string) => f.has(x)));
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of rows[0]!) {
    const k = casefold(v);
    if (k && shared.has(k) && !seen.has(k)) {
      out.push(q('zahlungspartei', 'is', v));
      seen.add(k);
    }
  }
  const exact = [...shared].map((v) => tokens(v).map(casefold));
  for (const w of sharedWordSequences(rows, exact)) out.push(...sharedWordsConditions('zahlungspartei', w, rows));
  return out;
}

const signature = (c: string) => casefold(c.slice(c.indexOf(' ') + 1));

function excluded(cond: string, ex: Exclusion[]): boolean {
  // Only the simple shapes produced above: `field op "value"`, possibly OR-ed in parentheses.
  return [...cond.matchAll(/(\w+) \w+(?: \w+)? "((?:[^"\\]|\\.)*)"/g)].some(([, field, value]) => ex.some((e) => e.field === field && casefold(value!.replace(/\\(.)/g, '$1')).includes(e.value)));
}

/**
 * The Python app's rule suggestion from example transactions: all useful
 * fragments the examples share, joined with AND. Null if they share none.
 * exclusions: "Nie vorschlagen" keys (exclusionKey).
 */
export function suggestCondition(txs: Transaction[], exclusions: Iterable<string> = []): string | null {
  if (!txs.length) return null;
  const ex = [...exclusions].map((k) => {
    const i = k.indexOf('\u001f');
    return { field: k.slice(0, i), value: k.slice(i + 1) };
  });
  const field = RULE_FIELDS.flatMap(([f, c]) => fieldConditions(f, c, txs, ex));
  const specific = new Set(field.filter((c) => c.startsWith('zahlungspflichtiger ') || c.startsWith('zahlungsempfaenger ')).map(signature));
  const party = partyConditions(txs).filter((c) => !specific.has(signature(c)));
  const all = dedupe([...party, ...field].filter((c) => !excluded(c, ex)));
  return all.length ? all.join(' AND ') : null;
}
