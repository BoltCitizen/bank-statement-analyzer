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

/**
 * A condition for a rule from chosen transactions: the most stable value all of
 * them share (Mandatsreferenz, Gläubiger-ID, IBAN, party), else the longest word
 * all of their parties or purposes share. Null if they share nothing.
 */
export function sharedCondition(txs: Transaction[]): string | null {
  if (!txs.length) return null;
  const same = (get: (t: Transaction) => string) => {
    const v = get(txs[0]!).trim();
    return v && txs.every((t) => casefold(get(t).trim()) === casefold(v)) ? v : null;
  };
  const exact: [TextField, (t: Transaction) => string][] = [
    ['mandatsreferenz', (t) => t.row['Mandatsreferenz'] ?? ''],
    ['glaeubiger_id', (t) => t.row['Gläubiger-ID'] ?? ''],
    ['iban', (t) => t.row['IBAN'] ?? ''],
  ];
  for (const [field, get] of exact) {
    const v = same(get);
    if (v) return renderNode({ kind: 'text', field, op: 'is', value: v });
  }
  const party = same((t) => (t.amountCents < 0 ? t.payee : t.payer));
  if (party) return renderNode({ kind: 'text', field: 'zahlungspartei', op: 'contains', value: party });
  const common = (get: (t: Transaction) => string) => {
    let words = groupWords(get(txs[0]!));
    for (const t of txs.slice(1)) {
      const w = new Set(groupWords(get(t)));
      words = words.filter((x) => w.has(x));
    }
    return words.sort((a, b) => b.length - a.length)[0] ?? null;
  };
  const pw = common((t) => (t.amountCents < 0 ? t.payee : t.payer));
  if (pw) return renderNode({ kind: 'text', field: 'zahlungspartei', op: 'contains', value: pw });
  const vw = common((t) => t.purpose);
  if (vw) return renderNode({ kind: 'text', field: 'verwendungszweck', op: 'contains', value: vw });
  return null;
}
