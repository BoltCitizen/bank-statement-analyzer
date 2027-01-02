/**
 * "Kategorisieren": the Python app's categorization workflow. Of the transactions
 * without category and without open follow-up, it shows one group at a time:
 * a word of a party or the purpose, or a whole reference value, with the largest
 * total (absolute, income or expenses) or the most transactions. Ported from Agent Scope
 * (main_menu.get_shown_group_view, volume_analysis).
 */
import { parseCsv } from './dkb/csv';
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
export type GroupMode = 'volume' | 'income' | 'expenses' | 'count';

/** "Zuerst": which group comes first (Vincent, 2026-12-01). */
export const GROUP_MODES: [GroupMode, string][] = [
  ['volume', 'Größte Summe'],
  ['income', 'Größte Einnahmen'],
  ['expenses', 'Größte Ausgaben'],
  ['count', 'Meiste Umsätze'],
];

/**
 * How groups and rule proposals are made. Defaults are the Python app's; the
 * migration brings its settings.json, and "Gruppieren nach" changes the columns.
 */
export interface GroupSettings {
  /** Columns groups come from (Python "Active columns"), in GROUP_COLUMNS order. */
  columns: GroupColumn[];
  /** Group shown first when the app starts (Python default_transactions_view.shown_group). */
  mode: GroupMode;
  /** A group word needs this many characters, a number this many digits. */
  groupMinLetters: number;
  groupMinDigits: number;
  /** The same for words in proposed rules. */
  ruleMinLetters: number;
  ruleMinDigits: number;
  /** A new rule's proposal has the Umsatztyp too (Vincent, 2026-12-07: off by default; it can always be added by hand). */
  ruleUmsatztyp: boolean;
  /** "Regel möglich" needs this many manual categorizations; null: DEFAULT_SUGGEST_MIN. */
  suggestMin: number | null;
}

export const DEFAULT_GROUP_SETTINGS: GroupSettings = {
  columns: GROUP_COLUMNS.map((c) => c.column),
  mode: 'volume',
  groupMinLetters: 2,
  groupMinDigits: 3,
  ruleMinLetters: 2,
  ruleMinDigits: 3,
  ruleUmsatztyp: false,
  suggestMin: null,
};

/** Known group columns of a list, in GROUP_COLUMNS order. */
export function groupColumnsOf(names: Iterable<string>): GroupColumn[] {
  const set = new Set(names);
  return GROUP_COLUMNS.filter((c) => set.has(c.column)).map((c) => c.column);
}

const PYTHON_MODES: Record<string, GroupMode> = {
  highest_abs_volume: 'volume',
  highest_positive_volume: 'income',
  highest_negative_volume: 'expenses',
};

/** What the Python app's settings.json changes about grouping; anything unreadable keeps the default. */
export function pythonGroupSettings(json: string, base: GroupSettings = DEFAULT_GROUP_SETTINGS): GroupSettings {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return base;
  }
  if (!raw || typeof raw !== 'object') return base;
  const out = { ...base };
  // Python: an empty list means all columns are active.
  const visible = raw['visible_columns'];
  if (Array.isArray(visible) && visible.length) out.columns = groupColumnsOf(visible.filter((v): v is string => typeof v === 'string'));
  const view = raw['default_transactions_view'] as Record<string, unknown> | undefined;
  const mode = view && typeof view === 'object' ? PYTHON_MODES[String(view['shown_group'])] : undefined;
  if (mode) out.mode = mode;
  const th = raw['suggestion_thresholds'] as Record<string, unknown> | undefined;
  const num = (k: string, d: number) => (th && typeof th === 'object' && Number.isInteger(th[k]) && (th[k] as number) > 0 ? (th[k] as number) : d);
  out.groupMinLetters = num('group_min_letters', out.groupMinLetters);
  out.groupMinDigits = num('group_min_digits', out.groupMinDigits);
  out.ruleMinLetters = num('rule_min_letters', out.ruleMinLetters);
  out.ruleMinDigits = num('rule_min_digits', out.ruleMinDigits);
  return out;
}

/**
 * The Python app's ignored_volume_entries.csv (column,match_type,value), as
 * "Nie gruppieren" entries; rows of columns the app has no groups for are left out.
 */
export function pythonIgnored(csv: string): { known: { column: GroupColumn; value: string }[]; unknown: { column: string; value: string }[] } {
  const rows = parseCsv(csv, ',').filter((r) => r.some((c) => c !== ''));
  const head = rows[0] ?? [];
  const ci = head.indexOf('column');
  const vi = head.indexOf('value');
  const known: { column: GroupColumn; value: string }[] = [];
  const unknown: { column: string; value: string }[] = [];
  if (ci < 0 || vi < 0) return { known, unknown };
  for (const r of rows.slice(1)) {
    const column = r[ci] ?? '';
    const value = (r[vi] ?? '').trim();
    if (!value) continue;
    const col = GROUP_COLUMNS.find((c) => c.column === column);
    if (col) known.push({ column: col.column, value: col.word ? casefold(value) : value });
    else unknown.push({ column, value });
  }
  return { known, unknown };
}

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
export function groupWords(cell: string, s: Pick<GroupSettings, 'groupMinLetters' | 'groupMinDigits'> = DEFAULT_GROUP_SETTINGS): string[] {
  const out: string[] = [];
  for (const raw of cell.match(/[\p{L}\p{N}]+/gu) ?? []) {
    const w = casefold(raw);
    const ok = /^\p{N}+$/u.test(w) ? w.length >= s.groupMinDigits : w.length >= s.groupMinLetters;
    if (ok && !out.includes(w)) out.push(w);
  }
  return out;
}

function valuesOf(t: Transaction, c: (typeof GROUP_COLUMNS)[number], s: GroupSettings): string[] {
  const cell = (t.row[c.column] ?? '').trim();
  if (!cell) return [];
  return c.word ? groupWords(cell, s) : [cell];
}

interface Candidate {
  col: (typeof GROUP_COLUMNS)[number];
  value: string;
  members: Transaction[];
  volume: number;
  income: number;
  expenses: number;
}

function candidates(txs: Transaction[], ignored: Set<string>, s: GroupSettings): Candidate[][] {
  return GROUP_COLUMNS.filter((col) => s.columns.includes(col.column)).map((col) => {
    const byValue = new Map<string, Candidate>();
    for (const t of txs) {
      for (const value of valuesOf(t, col, s)) {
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
 * fields empty or ignored, or no income / expenses for that mode). Ties go
 * to the earlier column, then the larger total.
 */
export function topGroup(txs: Transaction[], mode: GroupMode, ignored: Set<string> = new Set(), settings: GroupSettings = DEFAULT_GROUP_SETTINGS): Group | null {
  if (!txs.length) return null;
  const cols = candidates(txs, ignored, settings);
  const metric = (c: Candidate) => (mode === 'income' ? c.income : mode === 'expenses' ? c.expenses : mode === 'count' ? c.members.length : c.volume);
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

/** A word needs this many characters, a number this many digits (Python rule_min_letters/digits). */
type RuleMins = Pick<GroupSettings, 'ruleMinLetters' | 'ruleMinDigits'>;

function isRuleWord(w: string, s: RuleMins): boolean {
  return /^\p{N}+$/u.test(w) ? w.length >= s.ruleMinDigits : w.length >= s.ruleMinLetters;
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

/**
 * One "contains" per longest run of the shared words that every example holds as the same text
 * (Vincent, 2026-12-07: "AB CD 1234" stays one condition; with "AB-CD 1234" in one example the
 * runs are "AB" and "CD 1234"). A run counts only if one of its words is a rule word.
 */
function sharedWordsConditions(field: string, shared: string[], options: string[][], s: RuleMins): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < shared.length) {
    let taken = 0;
    for (let len = shared.length - i; len >= 1 && !taken; len--) {
      const run = shared.slice(i, i + len);
      if (!run.some((w) => isRuleWord(w, s))) continue;
      const literal = sharedLiteral(run, options);
      if (literal) {
        out.push(q(field, 'contains', literal));
        taken = len;
      }
    }
    i += taken || 1;
  }
  return dedupe(out);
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

function fieldConditions(field: TextField, column: keyof RawRow, txs: Transaction[], ex: Exclusion[], s: RuleMins): string[] {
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
  return dedupe(sharedWordSequences(opts, [], blocked).flatMap((w) => sharedWordsConditions(field, w, opts, s)));
}

/**
 * "Partei" conditions: what the other party of every example shares, wherever it stands (Zahlungspflichtige*r or
 * Zahlungsempfänger*in). Only the other party, the one the column "Name" shows: never the account holder, who is on the
 * other side of every booking (Vincent, 2026-12-08: a payment to a shop and its refund proposed "Partei ist <holder>").
 */
function partyConditions(txs: Transaction[], s: RuleMins): string[] {
  const rows = txs.map((t) => [(t.amountCents < 0 ? t.row['Zahlungsempfänger*in'] : t.row['Zahlungspflichtige*r']) ?? '']);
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
  for (const w of sharedWordSequences(rows, exact)) out.push(...sharedWordsConditions('zahlungspartei', w, rows, s));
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
export function suggestCondition(txs: Transaction[], exclusions: Iterable<string> = [], settings: RuleMins & { ruleUmsatztyp?: boolean } = DEFAULT_GROUP_SETTINGS): string | null {
  if (!txs.length) return null;
  const ex = [...exclusions].map((k) => {
    const i = k.indexOf('\u001f');
    return { field: k.slice(0, i), value: k.slice(i + 1) };
  });
  const field = RULE_FIELDS.filter(([f]) => f !== 'umsatztyp' || settings.ruleUmsatztyp).flatMap(([f, c]) => fieldConditions(f, c, txs, ex, settings));
  const specific = new Set(field.filter((c) => c.startsWith('zahlungspflichtiger ') || c.startsWith('zahlungsempfaenger ')).map(signature));
  const party = partyConditions(txs, settings).filter((c) => !specific.has(signature(c)));
  const all = dedupe([...party, ...field].filter((c) => !excluded(c, ex)));
  return all.length ? all.join(' AND ') : null;
}
