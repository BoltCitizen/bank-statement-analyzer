import type { Transaction } from './transactions';
import { counterparty } from './transactions';
import { parseDate } from './dkb/statement';
import { formatCents, formatDate } from './format';

/**
 * The "Umsätze" table: which columns show in which order, how rows are sorted
 * and filtered. One view for all devices, kept in the data folder (log entry
 * "view"); not a step for "Rückgängig".
 */
export type ColumnKey =
  | 'date'
  | 'valuta'
  | 'party'
  | 'payer'
  | 'payee'
  | 'purpose'
  | 'type'
  | 'status'
  | 'iban'
  | 'amount'
  | 'gid'
  | 'mref'
  | 'kref'
  | 'category'
  | 'rule'
  | 'comment'
  | 'source';

export type Kind = 'date' | 'text' | 'amount' | 'choice';

export type Filter =
  | { kind: 'text'; text: string }
  | { kind: 'amount'; sign: 'all' | 'pos' | 'neg'; min: number | null; max: number | null }
  | { kind: 'date'; from: string | null; to: string | null }
  | { kind: 'choice'; values: string[]; none: boolean };

export interface TableView {
  /** All columns, in display order (wide windows). */
  columns: { key: ColumnKey; shown: boolean }[];
  /** Columns for compact windows (phones, under 600 px), their own choice and order (Vincent, 2026-12-07); unset = default. */
  compactColumns?: { key: ColumnKey; shown: boolean }[];
  /** Sort levels, first decides. */
  sort: SortLevel[];
  filters: Partial<Record<ColumnKey, Filter>>;
  /** Widths set by hand, in rem; a missing column has its default width. */
  widths: Partial<Record<ColumnKey, number>>;
  /** Widths for compact windows (phones), their own like the columns; unset = none set. */
  compactWidths?: Partial<Record<ColumnKey, number>>;
  /** Kategorisieren on a wide window: width of the left column (Info, Gruppe, Regel) in rem, dragged by hand. */
  split?: number;
  /** Kategorisieren: the Info box is folded to its head line. */
  infoClosed?: boolean;
  /** Kategorisieren: the Gruppe box is folded to its head line (criterion only). */
  groupClosed?: boolean;
}

export interface SortLevel {
  key: ColumnKey;
  desc: boolean;
  /** Amount only: by the absolute value. */
  abs?: boolean;
}

/** What a row shows beyond the bank columns. */
export interface RowContext {
  category(t: Transaction): string;
  /** How the category came about: the rule's Name (its condition without one), "manuell", or "" without category. */
  rule(t: Transaction): string;
  comment(t: Transaction): string;
}

export interface ColumnDef {
  key: ColumnKey;
  label: string;
  kind: Kind;
  /** Smallest width in rem and share of the rest (0 = fixed). */
  min: number;
  grow: number;
  /** Value for sorting, filtering and (text) display. */
  get(t: Transaction, ctx: RowContext): string | number;
}

const cell = (name: string) => (t: Transaction) => (t.row[name as keyof typeof t.row] ?? '').trim();

function valuta(t: Transaction): string {
  try {
    return parseDate(t.row['Wertstellung'] ?? '');
  } catch {
    return '';
  }
}

export const COLUMNS: ColumnDef[] = [
  { key: 'date', label: 'Buchungsdatum', kind: 'date', min: 12, grow: 0, get: (t) => t.date },
  { key: 'valuta', label: 'Wertstellung', kind: 'date', min: 10, grow: 0, get: valuta },
  { key: 'party', label: 'Name', kind: 'text', min: 9, grow: 2, get: (t) => counterparty(t) },
  { key: 'payer', label: 'Zahlungspflichtige*r', kind: 'text', min: 9, grow: 2, get: cell('Zahlungspflichtige*r') },
  { key: 'payee', label: 'Zahlungsempfänger*in', kind: 'text', min: 9, grow: 2, get: cell('Zahlungsempfänger*in') },
  { key: 'purpose', label: 'Verwendungszweck', kind: 'text', min: 10, grow: 3, get: (t) => t.purpose },
  { key: 'type', label: 'Umsatztyp', kind: 'choice', min: 9, grow: 0, get: cell('Umsatztyp') },
  { key: 'status', label: 'Status', kind: 'choice', min: 8, grow: 0, get: cell('Status') },
  { key: 'iban', label: 'IBAN', kind: 'text', min: 14, grow: 0, get: cell('IBAN') },
  { key: 'amount', label: 'Betrag', kind: 'amount', min: 9, grow: 0, get: (t) => t.amountCents },
  { key: 'gid', label: 'Gläubiger-ID', kind: 'text', min: 9, grow: 1, get: cell('Gläubiger-ID') },
  { key: 'mref', label: 'Mandatsreferenz', kind: 'text', min: 9, grow: 1, get: cell('Mandatsreferenz') },
  { key: 'kref', label: 'Kundenreferenz', kind: 'text', min: 9, grow: 1, get: cell('Kundenreferenz') },
  { key: 'category', label: 'Kategorie', kind: 'choice', min: 9, grow: 2, get: (t, c) => c.category(t) },
  // Which rule gave the category, or "manuell" (Vincent, 2026-12-07: filter for every manual categorization).
  { key: 'rule', label: 'Regel', kind: 'choice', min: 8, grow: 1, get: (t, c) => c.rule(t) },
  { key: 'comment', label: 'Kommentar', kind: 'text', min: 10, grow: 3, get: (t, c) => c.comment(t) },
  // From a statement or entered in the app.
  { key: 'source', label: 'Herkunft', kind: 'choice', min: 8, grow: 0, get: (t) => (t.virtual ? 'Virtuell' : 'Auszug') },
];

export const COLUMN = new Map(COLUMNS.map((c) => [c.key, c]));

const DEFAULT_SHOWN: ColumnKey[] = ['date', 'party', 'purpose', 'amount', 'category', 'rule', 'comment'];

const DEFAULT_COMPACT_SHOWN: ColumnKey[] = ['date', 'party', 'purpose', 'amount', 'category', 'comment'];
export const DEFAULT_COMPACT_COLUMNS: TableView['columns'] = [...DEFAULT_COMPACT_SHOWN.map((key) => ({ key, shown: true })), ...COLUMNS.filter((c) => !DEFAULT_COMPACT_SHOWN.includes(c.key)).map((c) => ({ key: c.key, shown: false }))];

/** The list "Umsätze": its filters are kept in the stored view; every other list filters for the session. */
export const MAIN_LIST = 'tx';

/** A transaction list that opened "Tabelle" or a column filter: its name and its rows (for the filter's choices). */
export interface TableList {
  list: string;
  rows: Transaction[];
}

/** Window size class: compact is the phone (App-Präferenzen: below 600 × 480 px). */
export const WIDE_QUERY = '(min-width: 600px) and (min-height: 480px)';

export const DEFAULT_VIEW: TableView = {
  columns: [...DEFAULT_SHOWN.map((key) => ({ key, shown: true })), ...COLUMNS.filter((c) => !DEFAULT_SHOWN.includes(c.key)).map((c) => ({ key: c.key, shown: false }))],
  sort: [
    { key: 'date', desc: true },
    { key: 'amount', desc: true },
  ],
  filters: {},
  widths: {},
};

/** Smallest width a column can be dragged to, in rem. */
export const MIN_WIDTH = 4;

/** At most this many sort levels. */
export const MAX_SORT = 3;

/** Columns added later that join a stored view next to a sibling (shown on wide windows when the sibling is), not at the end. */
const JOINS: Partial<Record<ColumnKey, ColumnKey>> = { rule: 'category' };

/** Reads a stored view; anything unknown or broken falls back to the default. New columns join at the end, hidden. */
export function normalizeView(raw: unknown): TableView {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<TableView>;
  const readColumns = (raw: unknown, wide: boolean): TableView['columns'] => {
    const seen = new Set<ColumnKey>();
    const columns: TableView['columns'] = [];
    for (const c of Array.isArray(raw) ? raw : []) {
      if (!c || !COLUMN.has(c.key) || seen.has(c.key)) continue;
      seen.add(c.key);
      columns.push({ key: c.key, shown: !!c.shown });
    }
    if (!columns.length) return columns;
    for (const c of COLUMNS) {
      if (seen.has(c.key)) continue;
      const at = columns.findIndex((x) => x.key === JOINS[c.key]);
      if (at < 0) columns.push({ key: c.key, shown: false });
      else columns.splice(at + 1, 0, { key: c.key, shown: wide && columns[at]!.shown });
    }
    return columns;
  };
  const columns = readColumns(v.columns, true);
  if (!columns.length) return structuredClone(DEFAULT_VIEW);
  const compactColumns = readColumns(v.compactColumns, false);
  const sort = (Array.isArray(v.sort) ? v.sort : [])
    .filter((s, i, all) => s && COLUMN.has(s.key) && all.findIndex((x) => x?.key === s.key) === i)
    .slice(0, MAX_SORT)
    .map((s): SortLevel => (s.key === 'amount' && s.abs ? { key: s.key, desc: !!s.desc, abs: true } : { key: s.key, desc: !!s.desc }));
  const filters: TableView['filters'] = {};
  for (const [key, f] of Object.entries(v.filters && typeof v.filters === 'object' ? v.filters : {})) {
    const def = COLUMN.get(key as ColumnKey);
    if (def && f && (f as Filter).kind === def.kind) filters[def.key] = f as Filter;
  }
  const readWidths = (raw: unknown): TableView['widths'] => {
    const widths: TableView['widths'] = {};
    for (const [key, w] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
      if (COLUMN.has(key as ColumnKey) && typeof w === 'number' && Number.isFinite(w)) widths[key as ColumnKey] = Math.max(MIN_WIDTH, Math.round(w * 10) / 10);
    }
    return widths;
  };
  const out: TableView = { columns, sort, filters, widths: readWidths(v.widths) };
  if (compactColumns.length) out.compactColumns = compactColumns;
  const compactWidths = readWidths(v.compactWidths);
  if (Object.keys(compactWidths).length) out.compactWidths = compactWidths;
  if (typeof v.split === 'number' && Number.isFinite(v.split)) out.split = Math.max(MIN_SPLIT, Math.round(v.split * 10) / 10);
  if (v.infoClosed === true) out.infoClosed = true;
  if (v.groupClosed === true) out.groupClosed = true;
  return out;
}

/** Narrowest left column in Kategorisieren, in rem. */
export const MIN_SPLIT = 16;

/** The column list of a size class. */
export function columnsOf(view: TableView, compact = false): TableView['columns'] {
  return compact ? (view.compactColumns ?? DEFAULT_COMPACT_COLUMNS) : view.columns;
}
function withColumns(view: TableView, compact: boolean, columns: TableView['columns']): TableView {
  return compact ? { ...view, compactColumns: columns } : { ...view, columns };
}

export function shownColumns(view: TableView, compact = false): ColumnDef[] {
  return columnsOf(view, compact)
    .filter((c) => c.shown)
    .map((c) => COLUMN.get(c.key)!);
}

/**
 * CSS grid columns for the shown columns, and the width below which the table scrolls sideways.
 * A fixed width is exact: when every column has one, the rest of a wide window stays empty
 * (Vincent, 2026-12-07: widening one column never shrinks the others).
 */
export function gridTemplate(cols: ColumnDef[], widths: TableView['widths'] = {}): { template: string; minRem: number } {
  const template = cols.map((c) => (widths[c.key] !== undefined ? `${widths[c.key]}rem` : c.grow ? `minmax(${c.min}rem, ${c.grow}fr)` : `${c.min}rem`)).join(' ');
  const gap = 1; // rem, matches the CSS gap
  return { template, minRem: cols.reduce((s, c) => s + (widths[c.key] ?? c.min), 0) + gap * Math.max(0, cols.length - 1) + 2 };
}

/** The hand-set widths of a size class. */
export function widthsOf(view: TableView, compact = false): TableView['widths'] {
  return (compact ? view.compactWidths : view.widths) ?? {};
}
function withWidths(view: TableView, compact: boolean, widths: TableView['widths']): TableView {
  return compact ? { ...view, compactWidths: widths } : { ...view, widths };
}
const toWidth = (rem: number) => Math.max(MIN_WIDTH, Math.round(rem * 10) / 10);

/** Sets a column's width by hand (rem), or back to its default (null). */
export function setWidth(view: TableView, key: ColumnKey, rem: number | null, compact = false): TableView {
  const widths = { ...widthsOf(view, compact) };
  if (rem === null) delete widths[key];
  else widths[key] = toWidth(rem);
  return withWidths(view, compact, widths);
}

/**
 * Fixes every shown column without a width at its current width (rem), so that changing one
 * column leaves the others as they are; the table then grows and scrolls sideways.
 */
export function freezeWidths(view: TableView, current: Partial<Record<ColumnKey, number>>, compact = false): TableView {
  const widths = { ...widthsOf(view, compact) };
  for (const [key, rem] of Object.entries(current) as [ColumnKey, number][]) if (widths[key] === undefined && rem > 0) widths[key] = toWidth(Math.floor(rem * 10) / 10);
  return withWidths(view, compact, widths);
}

/** Resets the hand-set widths of a size class. */
export function resetWidths(view: TableView, compact = false): TableView {
  if (!compact) return { ...view, widths: {} };
  const { compactWidths: _, ...rest } = view;
  return rest;
}

// ---------- Filters ----------

export function emptyFilter(kind: Kind): Filter {
  if (kind === 'text') return { kind, text: '' };
  if (kind === 'amount') return { kind, sign: 'all', min: null, max: null };
  if (kind === 'date') return { kind, from: null, to: null };
  return { kind, values: [], none: false };
}

export function isActive(f: Filter | undefined): f is Filter {
  if (!f) return false;
  if (f.kind === 'text') return f.text.trim() !== '';
  if (f.kind === 'amount') return f.sign !== 'all' || f.min !== null || f.max !== null;
  if (f.kind === 'date') return !!f.from || !!f.to;
  return f.values.length > 0 || f.none;
}

const fold = (s: string) => s.toLocaleLowerCase('de-DE');

/** Category matches a chosen one itself or as a sub-category ("A · B" matches "A"). */
function choiceMatches(key: ColumnKey, value: string, f: Extract<Filter, { kind: 'choice' }>): boolean {
  if (!value) return f.none;
  return f.values.some((v) => value === v || (key === 'category' && value.startsWith(`${v} · `)));
}

export function passes(def: ColumnDef, f: Filter, t: Transaction, ctx: RowContext): boolean {
  const v = def.get(t, ctx);
  if (f.kind === 'text') {
    const text = fold(String(v));
    return fold(f.text)
      .split(/\s+/)
      .filter(Boolean)
      .every((w) => text.includes(w));
  }
  if (f.kind === 'amount') {
    const n = Number(v);
    if (f.sign === 'pos' && !(n > 0)) return false;
    if (f.sign === 'neg' && !(n < 0)) return false;
    if (f.min !== null && Math.abs(n) < f.min) return false;
    if (f.max !== null && Math.abs(n) > f.max) return false;
    return true;
  }
  if (f.kind === 'date') {
    const d = String(v);
    if (!d) return false;
    if (f.from && d < f.from) return false;
    if (f.to && d > f.to) return false;
    return true;
  }
  return choiceMatches(def.key, String(v), f);
}

/** Active filters with their column, in column order. */
export function activeFilters(view: TableView, filters: TableView['filters'] = view.filters): { def: ColumnDef; filter: Filter }[] {
  return view.columns.map((c) => ({ def: COLUMN.get(c.key)!, filter: filters[c.key] })).filter((x): x is { def: ColumnDef; filter: Filter } => isActive(x.filter));
}

const isoToDe = (iso: string) => formatDate(iso);

/** Short text for a filter chip, e.g. "Betrag: positiv". */
export function filterLabel(def: ColumnDef, f: Filter): string {
  let what = '';
  if (f.kind === 'text') what = `„${f.text.trim()}“`;
  else if (f.kind === 'amount') {
    const parts: string[] = [];
    if (f.sign === 'pos') parts.push('positiv');
    if (f.sign === 'neg') parts.push('negativ');
    if (f.min !== null) parts.push(`ab ${formatCents(f.min)}`);
    if (f.max !== null) parts.push(`bis ${formatCents(f.max)}`);
    what = parts.join(', ');
  } else if (f.kind === 'date') {
    what = [f.from ? `ab ${isoToDe(f.from)}` : '', f.to ? `bis ${isoToDe(f.to)}` : ''].filter(Boolean).join(' ');
  } else {
    const vals = [...f.values, ...(f.none ? ['Ohne'] : [])];
    what = vals.length > 2 ? `${vals.slice(0, 2).join(', ')} +${vals.length - 2}` : vals.join(', ');
  }
  return `${def.label}: ${what}`;
}

/** Values to offer in a choice filter: every value in use, for categories also their parents. */
export function choiceValues(def: ColumnDef, rows: Transaction[], ctx: RowContext): string[] {
  const out = new Set<string>();
  for (const t of rows) {
    const v = String(def.get(t, ctx));
    if (!v) continue;
    out.add(v);
    if (def.key === 'category') {
      const parts = v.split(' · ');
      for (let i = 1; i < parts.length; i++) out.add(parts.slice(0, i).join(' · '));
    }
  }
  return [...out].sort((a, b) => a.localeCompare(b, 'de'));
}

// ---------- Sorting ----------

const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

/** Newest and largest first by default for dates and amounts, A–Z for text. */
export function defaultDesc(def: ColumnDef): boolean {
  return def.kind === 'date' || def.kind === 'amount';
}

function compareValues(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}

export function rowComparator(view: TableView, ctx: RowContext): (a: Transaction, b: Transaction) => number {
  const levels = (view.sort.length ? view.sort : DEFAULT_VIEW.sort).map((s) => ({ def: COLUMN.get(s.key)!, desc: s.desc, abs: !!s.abs }));
  const value = (def: ColumnDef, abs: boolean, t: Transaction) => {
    const v = def.get(t, ctx);
    return abs && typeof v === 'number' ? Math.abs(v) : v;
  };
  return (a, b) => {
    for (const { def, desc, abs } of levels) {
      const va = value(def, abs, a);
      const vb = value(def, abs, b);
      // Empty values always last, whatever the direction.
      const ea = va === '';
      const eb = vb === '';
      if (ea !== eb) return ea ? 1 : -1;
      const c = compareValues(va, vb);
      if (c) return desc ? -c : c;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };
}

/** Rows that pass every active filter, sorted by the view. */
export function applyView(rows: Transaction[], view: TableView, ctx: RowContext, filters: TableView['filters'] = view.filters): Transaction[] {
  const active = activeFilters(view, filters);
  return rows.filter((t) => active.every(({ def, filter }) => passes(def, filter, t, ctx))).sort(rowComparator(view, ctx));
}

/**
 * The next state of a sort level on a header click: the direction turns; the
 * amount also goes through its absolute value (↓, ↑, |↓|, |↑|, then ↓ again).
 */
export function nextSort(s: SortLevel): SortLevel {
  if (s.key !== 'amount') return { ...s, desc: !s.desc };
  if (s.desc) return s.abs ? { key: s.key, desc: false, abs: true } : { key: s.key, desc: false };
  return s.abs ? { key: s.key, desc: true } : { key: s.key, desc: true, abs: true };
}

/**
 * A click on a column header sorts by that column only; a click on the only
 * sort column moves it on (see nextSort).
 */
export function clickSort(view: TableView, key: ColumnKey): TableView {
  const first = view.sort[0];
  if (first?.key === key) return { ...view, sort: [view.sort.length === 1 ? nextSort(first) : first] };
  return { ...view, sort: [{ key, desc: defaultDesc(COLUMN.get(key)!) }] };
}

/**
 * Shift-click: the column becomes the next sort level, or, if it already is
 * one, moves that level on (see nextSort).
 */
export function addSort(view: TableView, key: ColumnKey): TableView {
  const i = view.sort.findIndex((s) => s.key === key);
  if (i >= 0) return { ...view, sort: view.sort.map((s, j) => (j === i ? nextSort(s) : s)) };
  if (view.sort.length >= MAX_SORT) return view;
  return { ...view, sort: [...view.sort, { key, desc: defaultDesc(COLUMN.get(key)!) }] };
}

// ---------- Columns ----------

/** Moves a column to the place of another (drag and drop). */
export function moveColumn(view: TableView, key: ColumnKey, to: ColumnKey, compact = false): TableView {
  if (key === to) return view;
  const cols = [...columnsOf(view, compact)];
  const from = cols.findIndex((c) => c.key === key);
  const target = cols.findIndex((c) => c.key === to);
  if (from < 0 || target < 0) return view;
  const [moved] = cols.splice(from, 1);
  cols.splice(target, 0, moved!);
  return withColumns(view, compact, cols);
}

/** Moves a column one place among the shown columns (or among all, when it is hidden). */
export function stepColumn(view: TableView, key: ColumnKey, dir: -1 | 1, compact = false): TableView {
  const cols = columnsOf(view, compact);
  const i = cols.findIndex((c) => c.key === key);
  if (i < 0) return view;
  let j = i + dir;
  while (j >= 0 && j < cols.length && cols[i]!.shown && !cols[j]!.shown) j += dir;
  if (j < 0 || j >= cols.length) return view;
  return moveColumn(view, key, cols[j]!.key, compact);
}

export function toggleColumn(view: TableView, key: ColumnKey, compact = false): TableView {
  const columns = columnsOf(view, compact).map((c) => (c.key === key ? { ...c, shown: !c.shown } : c));
  if (!columns.some((c) => c.shown)) return view; // at least one column stays
  return withColumns(view, compact, columns);
}

export function setFilter(view: TableView, key: ColumnKey, f: Filter | null): TableView {
  const filters = { ...view.filters };
  if (f && isActive(f)) filters[key] = f;
  else delete filters[key];
  return { ...view, filters };
}

// ---------- Comment ----------

export interface CommentParts {
  /** Virtual transaction ("Virtuell"), with the comment given there. */
  virtual?: boolean;
  virtualComment?: string;
  /** Note of the manual categorization. */
  categoryComment?: string;
  /** Comment of the rule that gave the category (only without a manual note). */
  ruleComment?: string;
  followUp?: string;
  followUpDue?: string;
}

/**
 * All notes on a transaction in one column, one line each, as the Python app
 * merged them: hand-entered, then categorization (or else the rule), then follow-up.
 */
export function mergedComment(p: CommentParts): string {
  const lines: string[] = [];
  const v = p.virtualComment?.trim();
  if (p.virtual) lines.push(v ? `Virtuell: ${v}` : 'Virtuell');
  const mc = p.categoryComment?.trim();
  const rc = p.ruleComment?.trim();
  if (mc) lines.push(`Kategorie: ${mc}`);
  else if (rc) lines.push(`Regel: ${rc}`);
  if (p.followUp !== undefined) lines.push(`⚑ ${p.followUpDue ? `${formatDate(p.followUpDue)} · ` : ''}${p.followUp.trim()}`);
  return lines.join('\n');
}
