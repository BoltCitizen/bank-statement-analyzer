import type { Transaction } from './transactions';
import { moveTo, type Where } from './order';
import { counterparty, isTransfer, TRANSFER } from './transactions';
import { parseDate } from './dkb/statement';
import { formatCents, formatDate } from './format';
import { readRuleColumns, type RuleColumns, type RuleRow } from './ruletable';
import { CATEGORY_SEP } from './names';
import { categoryOrder, type OrderContext } from './catsearch';

/**
 * The "Umsätze" table: which columns show in which order, how rows are sorted
 * and filtered. One view for all devices, kept in the data folder (log entry
 * "view"); not a step for "Rückgängig".
 */
export type ColumnKey =
  | 'checked'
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

/** `number`: a plain count (only the rule table: its number and its Umsätze). */
export type Kind = 'date' | 'text' | 'amount' | 'number' | 'choice';

export type Filter =
  /**
   * Text contains every word. The Kommentar column also narrows by source and by exact notes (Vincent, 2026-12-08):
   * `sources` "mit" (a note of one of them), `without` "ohne" (no note of any of them; Vincent, 2026-12-17: "ohne
   * Nachverfolgen, aber mit Regel"). Stored for one evening as `none` ("Ohne"), read by `normalizeView`.
   */
  | { kind: 'text'; text: string; sources?: NoteSource[]; without?: NoteSource[]; values?: string[] }
  /**
   * `abs`: Ab/Bis compare the amount without its sign ("Absolut"), else with it ("Normal", Vincent 2026-12-16: "Ich will nur
   * Absolut und Normal"); in cents. Written before 2026-12-16 as `sign` ('all' | 'pos' | 'neg') with Ab/Bis absolute:
   * `normalizeView` reads those (`legacyAmount`).
   */
  | { kind: 'amount'; abs: boolean; min: number | null; max: number | null }
  | { kind: 'number'; min: number | null; max: number | null }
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
  /**
   * "Breiten automatisch" (Vincent, 2026-12-28), wide windows and phones apart like the widths: every list works
   * out its widths itself (autowidth.ts); the ones set by hand stay stored and hold again once it is off. Unset = off.
   */
  autoWidths?: boolean;
  compactAutoWidths?: boolean;
  /** Kategorisieren on a wide window: width of the left column (Info, Gruppe, Regel) in rem, dragged by hand. */
  split?: number;
  /** Kategorisieren: the Info box is folded to its head line. */
  infoClosed?: boolean;
  /** Kategorisieren: the Gruppe box is folded to its head line (criterion only). */
  groupClosed?: boolean;
  /** The rule table's columns (lib/ruletable.ts), wide windows and phones apart; unset = default. */
  ruleColumns?: RuleColumns;
  compactRuleColumns?: RuleColumns;
  /** Dates as JJJJ-MM-TT in the whole app (Einstellungen, Vincent 2026-12-27); unset = TT.MM.JJJJ. */
  yearFirst?: boolean;
}

export interface AnySortLevel {
  key: string;
  desc: boolean;
  abs?: boolean;
}
export interface SortLevel {
  key: ColumnKey;
  desc: boolean;
  /** Amount only: by the absolute value. */
  abs?: boolean;
}

/** The column "Regel" for a category set by hand (the same word as the bar's "Manuell"). */
export const MANUAL = 'Manuell';

/** What a row shows beyond the bank columns. */
export interface RowContext extends OrderContext {
  category(t: Transaction): string;
  /** How the category came about: the rule's Name (its condition without one), MANUAL, or "" without category. */
  rule(t: Transaction): string;
  /** The notes as one text (sorting, and the text filter of other uses). */
  comment(t: Transaction): string;
  /** The notes one by one, each with where it comes from (column "Kommentar"). */
  notes(t: Transaction): NotePart[];
  /** "Geprüft": "Ja" when checked with the category it has now, else "Nein" (checked.ts). */
  checked(t: Transaction): string;
}

/**
 * What sorting and filtering need to know of a column, whatever its rows are: the transactions here, the rules in
 * lib/ruletable.ts (Vincent, 2026-12-29: rules sort and filter like the transactions).
 */
export interface FieldDef<T, C> {
  key: string;
  label: string;
  kind: Kind;
  /** Value for sorting, filtering and (text) display. */
  get(t: T, ctx: C): string | number;
  /** Never empty, so its filter has no "Ohne". */
  always?: boolean;
  /** The column's notes one by one, each with where it comes from: its filter also narrows by source. */
  notes?(t: T, ctx: C): NotePart[];
}

export interface ColumnDef extends FieldDef<Transaction, RowContext> {
  key: ColumnKey;
  /** Smallest width in rem and share of the rest (0 = fixed). */
  min: number;
  grow: number;
}

/**
 * The column "Art"'s values (Vincent, 2026-12-20, Frage 6 A): a statement booking, a virtual one, a part of a split one
 * ("Aufteilen"), and a part of a split virtual one.
 */
export const KIND_BANK = 'Bank';
export const KIND_VIRTUAL = 'Virtuell';
export const KIND_PART = 'Anteil';
export const KIND_VIRTUAL_PART = 'Virtuell · Anteil';
export const KINDS = [KIND_BANK, KIND_PART, TRANSFER, KIND_VIRTUAL, KIND_VIRTUAL_PART];
export const kindOf = (t: Pick<Transaction, 'virtual' | 'part'>): string => (isTransfer(t) ? TRANSFER : t.part ? (t.virtual ? KIND_VIRTUAL_PART : KIND_PART) : t.virtual ? KIND_VIRTUAL : KIND_BANK);
/**
 * What the column's filter stored before: until 2026-12-11 it was "Herkunft" ("Auszug" / "Virtuell"), until 2026-12-20
 * "Virtuell" ("Ja" / "Nein"), until 2026-12-26 an Umbuchung's parts were "Virtuell · Anteil".
 */
const OLD_SOURCE: Record<string, string[]> = { Auszug: [KIND_BANK, KIND_PART], Nein: [KIND_BANK, KIND_PART], Ja: [KIND_VIRTUAL, KIND_VIRTUAL_PART, TRANSFER], [KIND_VIRTUAL_PART]: [KIND_VIRTUAL_PART, TRANSFER] };

const cell = (name: string) => (t: Transaction) => (t.row[name as keyof typeof t.row] ?? '').trim();

function valuta(t: Transaction): string {
  try {
    return parseDate(t.row['Wertstellung'] ?? '');
  } catch {
    return '';
  }
}

// The smallest widths keep the default columns inside a 1280 px window, "Geprüft" included (2026-12-09). A header is no
// wider than its column's content (Vincent, 2026-12-11: "Kürzer ist gut"): "Geprüft" shows its symbol only, the
// booking date is "Datum", and no funnel stands in the headers.
export const COLUMNS: ColumnDef[] = [
  // "Geprüft" (Vincent, 2026-12-08): a symbol in the row checks just that row (TxTable); the column sorts and filters.
  { key: 'checked', label: 'Geprüft', kind: 'choice', min: 3, grow: 0, always: true, get: (t, c) => c.checked(t) },
  { key: 'date', label: 'Datum', kind: 'date', min: 8, grow: 0, get: (t) => t.date },
  { key: 'valuta', label: 'Wertstellung', kind: 'date', min: 8, grow: 0, get: valuta },
  { key: 'party', label: 'Name', kind: 'text', min: 7, grow: 2, get: (t) => counterparty(t) },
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
  { key: 'category', label: 'Kategorie', kind: 'choice', min: 8, grow: 2, get: (t, c) => c.category(t) },
  // Which rule gave the category, or "Manuell" (Vincent, 2026-12-07: filter for every manual categorization).
  // The table shows "Manuell" with its symbol and colour, set apart from rule names (Vincent, 2026-12-08).
  { key: 'rule', label: 'Regel', kind: 'choice', min: 7, grow: 1, get: (t, c) => c.rule(t) },
  { key: 'comment', label: 'Kommentar', kind: 'text', min: 8.5, grow: 3, get: (t, c) => c.comment(t), notes: (t, c) => c.notes(t) },
  // "Art" (Vincent, 2026-12-20, was "Virtuell" with "Ja" / "Nein", before 2026-12-11 "Herkunft"): Bank, Anteil or
  // Umbuchung as text (and, for virtual ones from before 2026-12-26, Virtuell or "Virtuell · Anteil"). The key stays "source", so stored views keep the column, its width and sorting.
  { key: 'source', label: 'Art', kind: 'choice', min: 6, grow: 0, always: true, get: kindOf },
];

export const COLUMN = new Map(COLUMNS.map((c) => [c.key, c]));

const DEFAULT_SHOWN: ColumnKey[] = ['checked', 'date', 'party', 'purpose', 'amount', 'category', 'rule', 'comment'];

const DEFAULT_COMPACT_SHOWN: ColumnKey[] = ['checked', 'date', 'party', 'purpose', 'amount', 'category', 'comment'];
export const DEFAULT_COMPACT_COLUMNS: TableView['columns'] = [...DEFAULT_COMPACT_SHOWN.map((key) => ({ key, shown: true })), ...COLUMNS.filter((c) => !DEFAULT_COMPACT_SHOWN.includes(c.key)).map((c) => ({ key: c.key, shown: false }))];

/** The list "Umsätze": its filters are kept in the stored view; every other list filters for the session. */
export const MAIN_LIST = 'tx';

/** A transaction list that opened "Tabelle" or a column filter: its name and its rows (for the filter's choices). */
export interface TableList {
  list: string;
  rows: Transaction[];
  /** A rule table (then `rows` is empty): its rows, with its own columns, sorting and filters (lib/ruletable.ts). */
  rules?: RuleRow[];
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

/** Smallest width a column can be dragged to, in rem: the width of "Geprüft", a symbol only (2026-12-11). */
export const MIN_WIDTH = 3;

/** At most this many sort levels. */
export const MAX_SORT = 3;

/** Columns added later that join a stored view next to a sibling (shown on wide windows when the sibling is), not at the end. */
const JOINS: Partial<Record<ColumnKey, ColumnKey>> = { rule: 'category' };
/** Columns added later that join a stored view first and shown, on the phone too ("Geprüft", Vincent 2026-12-08: the phone shows it leftmost). */
const FRONT: ColumnKey[] = ['checked'];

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
      if (FRONT.includes(c.key)) {
        columns.unshift({ key: c.key, shown: true });
        continue;
      }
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
    if (!def || !f || (f as Filter).kind !== def.kind) continue;
    // Until 2026-12-08 the value was written "manuell"; the column "Art" filtered by other words before (OLD_SOURCE).
    const ff = f as Filter;
    if (def.key === 'rule' && ff.kind === 'choice') filters[def.key] = { ...ff, values: ff.values.map((x) => (x === 'manuell' ? MANUAL : x)) };
    else if (def.key === 'source' && ff.kind === 'choice') filters[def.key] = { ...ff, values: [...new Set(ff.values.flatMap((x) => OLD_SOURCE[x] ?? [x]))] };
    else if (ff.kind === 'amount') filters[def.key] = legacyAmount(ff);
    // Until 2026-12-17 the Kommentar had the sources "Virtuell" and "Manuell"; both are now the transaction's own.
    // On 2026-12-17 for one evening "Ohne" (`none`) meant "without a note of the chosen sources (none chosen: any)".
    else if (def.key === 'comment' && ff.kind === 'text') filters[def.key] = commentFilter(ff);
    else filters[def.key] = ff;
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
  const ruleColumns = readRuleColumns(v.ruleColumns);
  if (ruleColumns) out.ruleColumns = ruleColumns;
  const compactRuleColumns = readRuleColumns(v.compactRuleColumns);
  if (compactRuleColumns) out.compactRuleColumns = compactRuleColumns;
  if (v.autoWidths === true) out.autoWidths = true;
  if (v.compactAutoWidths === true) out.compactAutoWidths = true;
  if (v.yearFirst === true) out.yearFirst = true;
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
export function gridTemplate(cols: { key: string; min: number; grow: number }[], widths: Partial<Record<string, number>> = {}): { template: string; minRem: number } {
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
/** "Breiten automatisch" of a size class. */
export const isAutoWidth = (view: TableView, compact = false): boolean => !!(compact ? view.compactAutoWidths : view.autoWidths);
export function setAutoWidth(view: TableView, on: boolean, compact = false): TableView {
  const { [compact ? 'compactAutoWidths' : 'autoWidths']: _, ...rest } = view;
  return on ? { ...rest, [compact ? 'compactAutoWidths' : 'autoWidths']: true } : rest;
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

/**
 * "An Bildschirm anpassen" (Vincent, 2026-12-08): widths (rem) for the shown columns that fill `avail` rem. Columns that
 * don't grow (dates, amounts, …) get what their content needs (`need`, rem). The others share the rest: one whose
 * content needs less gets just that, the wide ones split what is left by their share (grow), none below FIT_FLOOR; when
 * everything fits, the room left over goes to them by share. fits: false when even that is too wide; the table then
 * keeps scrolling sideways. Widths are rounded down to 0.1 rem, so the sum never exceeds `avail`.
 */
export const FIT_FLOOR = 6;
export function fitWidths(cols: ColumnDef[], need: Partial<Record<ColumnKey, number>>, avail: number): { widths: Partial<Record<ColumnKey, number>>; fits: boolean } {
  const down = (rem: number) => Math.max(MIN_WIDTH, Math.floor(rem * 10) / 10);
  const widths: Partial<Record<ColumnKey, number>> = {};
  let rest = avail;
  for (const c of cols.filter((c) => !c.grow)) {
    widths[c.key] = down(Math.max(MIN_WIDTH, need[c.key] ?? c.min));
    rest -= widths[c.key]!;
  }
  const flex = cols.filter((c) => c.grow).map((c) => {
    const n = Math.max(MIN_WIDTH, need[c.key] ?? c.min);
    return { c, n, floor: Math.min(n, FIT_FLOOR) };
  });
  const floors = flex.reduce((s, x) => s + x.floor, 0);
  const needs = flex.reduce((s, x) => s + x.n, 0);
  const grows = flex.reduce((s, x) => s + x.c.grow, 0);
  let at: (x: (typeof flex)[number]) => number;
  if (rest < floors) at = (x) => x.floor;
  else if (rest >= needs) at = (x) => x.n + ((rest - needs) * x.c.grow) / grows;
  else {
    // Water filling: the level where the columns, each between its floor and its need, fill the rest exactly.
    const fill = (level: number) => flex.reduce((s, x) => s + Math.min(x.n, Math.max(x.floor, level * x.c.grow)), 0);
    let lo = 0;
    let hi = Math.max(...flex.map((x) => x.n / x.c.grow));
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (fill(mid) > rest) hi = mid;
      else lo = mid;
    }
    at = (x) => Math.min(x.n, Math.max(x.floor, lo * x.c.grow));
  }
  for (const x of flex) widths[x.c.key] = down(at(x));
  return { widths, fits: rest >= floors };
}

/** Sets the widths of some columns of a size class at once, keeping the others'. */
export function withSomeWidths(view: TableView, widths: Partial<Record<ColumnKey, number>>, compact = false): TableView {
  return withWidths(view, compact, { ...widthsOf(view, compact), ...widths });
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
  if (kind === 'amount') return { kind, abs: false, min: null, max: null };
  if (kind === 'number') return { kind, min: null, max: null };
  if (kind === 'date') return { kind, from: null, to: null };
  return { kind, values: [], none: false };
}

/**
 * The filter of a column filled in from one transaction's value (Vincent, 2026-12-17: "Filtern nach …" from a cell or a
 * field of the details): text the whole value, Betrag and Datum exactly that value as Ab and Bis, a choice that value
 * (an empty one "Ohne"), Kommentar its notes ticked (none: "ohne" for every source). `sources`: only these notes (the details' "Kommentar" and
 * "Nachverfolgen" are one column). Null where there is nothing to filter by (an empty text, amount or date).
 */
export function fieldFilter<T, C>(def: FieldDef<T, C>, t: T, ctx: C, sources?: NoteSource[]): Filter | null {
  if (def.notes) {
    const parts = def.notes(t, ctx).filter((n) => !sources?.length || sources.includes(n.source));
    const values = [...new Set(parts.map((n) => n.text).filter(Boolean))];
    if (!parts.length) return sources?.length ? null : { kind: 'text', text: '', without: [...NOTE_SOURCES] };
    return { kind: 'text', text: '', ...(sources?.length ? { sources: [...sources] } : {}), ...(values.length ? { values } : {}) };
  }
  const v = def.get(t, ctx);
  if (def.kind === 'amount') return typeof v === 'number' ? { kind: 'amount', abs: false, min: v, max: v } : null;
  if (def.kind === 'number') return typeof v === 'number' ? { kind: 'number', min: v, max: v } : null;
  const s = String(v ?? '').trim();
  if (def.kind === 'date') return s ? { kind: 'date', from: s, to: s } : null;
  if (def.kind === 'choice') return s ? { kind: 'choice', values: [s], none: false } : { kind: 'choice', values: [], none: true };
  return s ? { kind: 'text', text: s } : null;
}

export function isActive(f: Filter | undefined): f is Filter {
  if (!f) return false;
  if (f.kind === 'text') return f.text.trim() !== '' || !!f.sources?.length || !!f.without?.length || !!f.values?.length;
  if (f.kind === 'amount' || f.kind === 'number') return f.min !== null || f.max !== null;
  if (f.kind === 'date') return !!f.from || !!f.to;
  return f.values.length > 0 || f.none;
}

const fold = (s: string) => s.toLocaleLowerCase('de-DE');

/** Category matches a chosen one itself or as a sub-category ("A › B" matches "A"). */
function choiceMatches(key: string, value: string, f: Extract<Filter, { kind: 'choice' }>): boolean {
  if (!value) return f.none;
  return f.values.some((v) => value === v || (key === 'category' && value.startsWith(v + CATEGORY_SEP)));
}

export function passes<T, C>(def: FieldDef<T, C>, f: Filter, t: T, ctx: C): boolean {
  if (f.kind === 'text' && def.notes) return notePasses(f, def.notes(t, ctx));
  const v = def.get(t, ctx);
  if (f.kind === 'text') {
    const text = fold(String(v));
    // Values ticked in its list (Vincent, 2026-12-18): the whole value, case ignored; any of them.
    if (f.values?.length && !f.values.some((x) => fold(x) === text)) return false;
    return fold(f.text)
      .split(/\s+/)
      .filter(Boolean)
      .every((w) => text.includes(w));
  }
  if (f.kind === 'amount') {
    const n = f.abs ? Math.abs(Number(v)) : Number(v);
    if (f.min !== null && n < f.min) return false;
    if (f.max !== null && n > f.max) return false;
    return true;
  }
  if (f.kind === 'number') return v !== '' && (f.min === null || Number(v) >= f.min) && (f.max === null || Number(v) <= f.max);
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

/** Short text for a filter chip, e.g. "Betrag: absolut, ab 100,00 €". */
export function filterLabel(def: { label: string }, f: Filter): string {
  let what = '';
  if (f.kind === 'text') {
    const vals = f.values ?? [];
    const parts = [
      ...(f.sources ?? []).map((src) => NOTE_SOURCE[src].label),
      ...(f.without ?? []).map((src) => `ohne ${NOTE_SOURCE[src].label}`),
      ...(vals.length > 2 ? [...vals.slice(0, 2), `+${vals.length - 2}`] : vals),
      ...(f.text.trim() ? [`„${f.text.trim()}“`] : []),
    ];
    what = parts.join(', ');
  }
  else if (f.kind === 'amount') {
    const parts: string[] = [];
    if (f.abs) parts.push('absolut');
    if (f.min !== null) parts.push(`ab ${formatCents(f.min)}`);
    if (f.max !== null) parts.push(`bis ${formatCents(f.max)}`);
    what = parts.join(', ');
  } else if (f.kind === 'number') {
    what = f.min !== null && f.min === f.max ? String(f.min) : [f.min !== null ? `ab ${f.min}` : '', f.max !== null ? `bis ${f.max}` : ''].filter(Boolean).join(' ');
  } else if (f.kind === 'date') {
    what = [f.from ? `ab ${formatDate(f.from)}` : '', f.to ? `bis ${formatDate(f.to)}` : ''].filter(Boolean).join(' ');
  } else {
    const vals = [...f.values, ...(f.none ? ['Ohne'] : [])];
    what = vals.length > 2 ? `${vals.slice(0, 2).join(', ')} +${vals.length - 2}` : vals.join(', ');
  }
  return `${def.label}: ${what}`;
}

/**
 * How many rows each value of a choice filter would keep (Vincent, 2026-12-18: the count beside every value, as in
 * Kommentar): a category counts its sub-categories too, as its filter takes them.
 */
export function choiceCounts<T, C>(def: FieldDef<T, C>, rows: T[], ctx: C): Map<string, number> {
  const out = new Map<string, number>();
  const add = (v: string) => out.set(v, (out.get(v) ?? 0) + 1);
  for (const t of rows) {
    const v = String(def.get(t, ctx));
    if (!v) continue;
    add(v);
    if (def.key === 'category') {
      const parts = v.split(CATEGORY_SEP);
      for (let i = 1; i < parts.length; i++) add(parts.slice(0, i).join(CATEGORY_SEP));
    }
  }
  return out;
}

/**
 * The values to tick in a text column's filter (Vincent, 2026-12-18: "Name" lists its entries like Kommentar): every
 * value in use, case ignored, most used first, with how often it occurs.
 */
export function textValues<T, C>(def: FieldDef<T, C>, rows: T[], ctx: C): { text: string; n: number }[] {
  const count = new Map<string, { text: string; n: number }>();
  for (const t of rows) {
    const text = String(def.get(t, ctx) ?? '').trim();
    if (!text) continue;
    const k = fold(text);
    const c = count.get(k);
    if (c) c.n++;
    else count.set(k, { text, n: 1 });
  }
  return [...count.values()].sort((a, b) => b.n - a.n || a.text.localeCompare(b.text, 'de'));
}

/** Values to offer in a choice filter: every value in use, for categories also their parents. */
export function choiceValues<T, C extends OrderContext | null>(def: FieldDef<T, C>, rows: T[], ctx: C): string[] {
  const out = new Set<string>();
  for (const t of rows) {
    const v = String(def.get(t, ctx));
    if (!v) continue;
    out.add(v);
    if (def.key === 'category') {
      const parts = v.split(CATEGORY_SEP);
      for (let i = 1; i < parts.length; i++) out.add(parts.slice(0, i).join(CATEGORY_SEP));
    }
  }
  const order = categoryOrder(ctx?.vorgang);
  return [...out].sort((a, b) => order(a, b));
}

// ---------- Sorting ----------

const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

/** Newest and largest first by default for dates and amounts (and a rule's most Umsätze), A–Z for text. */
export function defaultDesc(def: { key: string; kind: Kind }): boolean {
  return def.kind === 'date' || def.kind === 'amount' || def.key === 'count';
}

function compareValues(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}

export function rowComparator(view: TableView, ctx: RowContext): (a: Transaction, b: Transaction) => number {
  const byLevels = levelComparator((view.sort.length ? view.sort : DEFAULT_VIEW.sort).map((s) => ({ def: COLUMN.get(s.key)!, desc: s.desc, abs: !!s.abs })), ctx);
  return (a, b) => byLevels(a, b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** By sort levels, the first deciding; 0 when all are equal. */
export function levelComparator<T, C extends OrderContext | null>(levels: { def: FieldDef<T, C>; desc: boolean; abs?: boolean }[], ctx: C): (a: T, b: T) => number {
  const value = (def: FieldDef<T, C>, abs: boolean | undefined, t: T) => {
    const v = def.get(t, ctx);
    return abs && typeof v === 'number' ? Math.abs(v) : v;
  };
  const order = categoryOrder(ctx?.vorgang);
  return (a, b) => {
    for (const { def, desc, abs } of levels) {
      const va = value(def, abs, a);
      const vb = value(def, abs, b);
      // Empty values always last, whatever the direction.
      const ea = va === '';
      const eb = vb === '';
      if (ea !== eb) return ea ? 1 : -1;
      // Categories have their own order: "Sonstige" and the Vorgänge last on their level, whatever the direction.
      const c = def.key === 'category' ? order(String(va), String(vb), desc) : compareValues(va, vb) * (desc ? -1 : 1);
      if (c) return c;
    }
    return 0;
  };
}

/** Rows that pass every active filter, sorted by the view. */
export function applyView(rows: Transaction[], view: TableView, ctx: RowContext, filters: TableView['filters'] = view.filters): Transaction[] {
  const active = activeFilters(view, filters);
  return rows.filter((t) => active.every(({ def, filter }) => passes(def, filter, t, ctx))).sort(rowComparator(view, ctx));
}

/**
 * The rows a column's value list counts (Vincent, 2026-12-18: "wie in Excel"): those every other active filter keeps;
 * the column's own filter doesn't narrow its list, so a ticked value can be unticked and others added.
 */
export function otherFiltersPass(rows: Transaction[], view: TableView, ctx: RowContext, filters: TableView['filters'], key: ColumnKey): Transaction[] {
  return withoutOwn(rows, activeFilters(view, filters), ctx, key);
}
export function withoutOwn<T, C>(rows: T[], active: { def: FieldDef<T, C>; filter: Filter }[], ctx: C, key: string): T[] {
  const others = active.filter((x) => x.def.key !== key);
  return others.length ? rows.filter((t) => others.every(({ def, filter }) => passes(def, filter, t, ctx))) : rows;
}

/** A sort choice of a column: its header's menu on the PC, its screen on the phone (Vincent, 2026-12-11). */
export interface SortChoice {
  /** The menu's words; `short` under the screen's heading "Sortieren". */
  label: string;
  short: string;
  desc: boolean;
  abs: boolean;
}

/** Both directions; the amount also by its absolute value ("Absolut", as in "Tabelle"). */
export function sortChoices(def: { kind: Kind }): SortChoice[] {
  const both: SortChoice[] = [
    { label: 'Aufsteigend sortieren', short: 'Aufsteigend', desc: false, abs: false },
    { label: 'Absteigend sortieren', short: 'Absteigend', desc: true, abs: false },
  ];
  if (def.kind !== 'amount') return both;
  return [...both, { label: 'Absolut aufsteigend sortieren', short: 'Absolut aufsteigend', desc: false, abs: true }, { label: 'Absolut absteigend sortieren', short: 'Absolut absteigend', desc: true, abs: true }];
}

/** Whether the view sorts by the column in that way, at any level. */
export function sortsBy(view: { sort: AnySortLevel[] }, key: string, c: Pick<SortChoice, 'desc' | 'abs'>): boolean {
  return view.sort.some((s) => s.key === key && s.desc === c.desc && !!s.abs === c.abs);
}

/**
 * Sorts by the column that way: by it alone, or (`add`, Shift on the PC) as the next level after the ones there; a
 * column that already is a level changes in its place. At MAX_SORT levels a new one is left out.
 */
export function sortBy(view: TableView, key: ColumnKey, c: Pick<SortChoice, 'desc' | 'abs'>, add = false): TableView {
  const level: SortLevel = c.abs ? { key, desc: c.desc, abs: true } : { key, desc: c.desc };
  const sort = withLevel(view.sort, level, add);
  return sort === view.sort ? view : { ...view, sort };
}
export function withLevel<L extends AnySortLevel>(sort: L[], level: L, add: boolean): L[] {
  if (!add) return [level];
  if (sort.some((s) => s.key === level.key)) return sort.map((s) => (s.key === level.key ? level : s));
  return sort.length >= MAX_SORT ? sort : [...sort, level];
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

/** "Tabelle": the columns dragged by their grip (one or more) before or after another one (lib/order.ts). */
export function placeColumns(view: TableView, keys: ReadonlySet<string>, target: string, where: Where, compact = false): TableView {
  const cols = columnsOf(view, compact);
  const next = moveTo(cols, (c) => c.key, keys, target, where);
  return next.every((c, i) => c === cols[i]) ? view : withColumns(view, compact, next);
}

export function toggleColumn(view: TableView, key: ColumnKey, compact = false): TableView {
  const columns = columnsOf(view, compact).map((c) => (c.key === key ? { ...c, shown: !c.shown } : c));
  if (!columns.some((c) => c.shown)) return view; // at least one column stays
  return withColumns(view, compact, columns);
}

export function setFilter(view: TableView, key: ColumnKey, f: Filter | null): TableView {
  return { ...view, filters: withFilter(view.filters, key, f) };
}
export function withFilter<K extends string>(all: Partial<Record<K, Filter>>, key: K, f: Filter | null): Partial<Record<K, Filter>> {
  const filters = { ...all };
  if (f && isActive(f)) filters[key] = f;
  else delete filters[key];
  return filters;
}

// ---------- Comment ----------

/** Where a note comes from: the transaction's own Kommentar, its rule's Kommentar, its follow-up. */
export type NoteSource = 'own' | 'rule' | 'followUp';

/**
 * Each source's name and icon (Vincent, 2026-12-08: a symbol in front instead of "Regel:"), the same as the action that
 * sets it: "Kommentar", "Regel", "Nachverfolgen". In this order in the column and in the filter. The rule's Kommentar
 * keeps its own symbol (Vincent, 2026-12-17).
 */
export const NOTE_SOURCE: Record<NoteSource, { label: string; icon: 'comment' | 'rule' | 'flag' }> = {
  own: { label: 'Kommentar', icon: 'comment' },
  rule: { label: 'Regel', icon: 'rule' },
  followUp: { label: 'Nachverfolgen', icon: 'flag' },
};
export const NOTE_SOURCES = Object.keys(NOTE_SOURCE) as NoteSource[];


/** One line of a list's own column: a symbol (where it comes from, NOTE_SOURCE's icons) and its text. */
export interface OwnLine {
  /** None: a plain line (the rule's Name, as the column "Regel" shows it). */
  icon?: 'comment' | 'label' | 'rule' | 'flag';
  /** Read out for the symbol. */
  label: string;
  text: string;
  /** Differs from the other side: marked (Bereinigen, Vincent 2026-12-09). */
  diff?: boolean;
}

/**
 * A column only one list has (Vincent, 2026-12-09, his choice: Bereinigen's "Manuell" and "Regel"): it stands after
 * "Kategorie" (on the phone first, both in view without swiping) and takes the place of the shared columns
 * it would repeat. Its head is a plain label (no sort, filter or
 * width), as the stored layout knows only the shared columns.
 */
export interface OwnColumn {
  key: string;
  label: string;
  min: number;
  grow: number;
  lines(t: Transaction): OwnLine[];
}

export interface NotePart {
  source: NoteSource;
  text: string;
  /** Nachverfolgen only: its date. */
  due?: string;
}

export interface CommentParts {
  /** The transaction's own Kommentar (ownComment). */
  comment?: string;
  /** Kommentar of the rule that gave the category; never its Name. */
  ruleComment?: string;
  followUp?: string;
  followUpDue?: string;
}

/**
 * All notes on a transaction for the column "Kommentar", one per source: its own, its rule's, its follow-up. A follow-up
 * shows even without text.
 */
export function noteParts(p: CommentParts): NotePart[] {
  const out: NotePart[] = [];
  const own = p.comment?.trim();
  const rc = p.ruleComment?.trim();
  if (own) out.push({ source: 'own', text: own });
  if (rc) out.push({ source: 'rule', text: rc });
  if (p.followUp !== undefined) out.push({ source: 'followUp', text: p.followUp.trim(), ...(p.followUpDue ? { due: p.followUpDue } : {}) });
  return out;
}

/** A stored Kommentar filter in today's form (see `normalizeView`). */
function commentFilter(ff: Extract<Filter, { kind: 'text' }>): Filter {
  const own = (xs: NoteSource[] | undefined) => [...new Set((xs ?? []).map((x) => ((x as string) === 'virtual' || (x as string) === 'manual' ? 'own' : x)))];
  const { none, ...rest } = ff as typeof ff & { none?: boolean };
  let sources = own(rest.sources);
  let without = own(rest.without);
  if (none) {
    without = [...new Set([...without, ...(sources.length ? sources : NOTE_SOURCES)])];
    sources = [];
  }
  const out: Extract<Filter, { kind: 'text' }> = { ...rest };
  delete out.sources;
  delete out.without;
  if (sources.length) out.sources = NOTE_SOURCES.filter((x) => sources.includes(x));
  if (without.length) out.without = NOTE_SOURCES.filter((x) => without.includes(x));
  return out;
}

/** The notes as one text: for sorting, and the words "Enthält" looks for. */
export const noteText = (parts: NotePart[]): string => parts.map((n) => n.text).filter(Boolean).join('\n');

/**
 * The Kommentar filter (Vincent, 2026-12-08: only the follow-ups noted "Nuts"): the chosen sources (none = all), then the
 * notes ticked (exact, case ignored), then the words of "Enthält", each only among the notes of the chosen sources.
 * A source set to "ohne" (Vincent, 2026-12-17: "ohne Nachverfolgen, aber mit Regel") drops every row with a note of it;
 * the rest looks only at the other sources.
 */
export function notePasses(f: Extract<Filter, { kind: 'text' }>, all: NotePart[]): boolean {
  if (f.without?.length && all.some((n) => f.without!.includes(n.source))) return false;
  if (f.without?.length) all = all.filter((n) => !f.without!.includes(n.source));
  const parts = f.sources?.length ? all.filter((n) => f.sources!.includes(n.source)) : all;
  if (f.sources?.length && !parts.length) return false;
  if (f.values?.length) {
    const want = new Set(f.values.map(fold));
    if (!parts.some((n) => want.has(fold(n.text)))) return false;
  }
  const text = fold(noteText(parts));
  return fold(f.text)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => text.includes(w));
}

/**
 * The notes to tick in the Kommentar filter: every text of the chosen sources (none = all), most used first, with the
 * sources it comes from (Vincent, 2026-12-18: their symbols beside it), in NOTE_SOURCES order.
 */
export function noteValues<T>(rows: T[], notes: (t: T) => NotePart[], sources: NoteSource[] = []): { text: string; n: number; sources: NoteSource[] }[] {
  const count = new Map<string, { text: string; n: number; from: Set<NoteSource> }>();
  for (const t of rows)
    for (const n of notes(t)) {
      if (!n.text || (sources.length && !sources.includes(n.source))) continue;
      const k = fold(n.text);
      const c = count.get(k);
      if (c) {
        c.n++;
        c.from.add(n.source);
      } else count.set(k, { text: n.text, n: 1, from: new Set([n.source]) });
    }
  return [...count.values()]
    .map(({ text, n, from }) => ({ text, n, sources: NOTE_SOURCES.filter((x) => from.has(x)) }))
    .sort((a, b) => b.n - a.n || a.text.localeCompare(b.text, 'de'));
}

/**
 * An amount filter as stored: one with `abs` as it is; one written before 2026-12-16 with `sign` and Ab/Bis absolute
 * becomes the same filter in the new form ("positiv" = Normal from 0,01 €, "negativ" = Normal up to −0,01 €).
 */
export function legacyAmount(f: Filter & { kind: 'amount' }): Filter {
  const old = f as unknown as { sign?: string; abs?: unknown; min: number | null; max: number | null };
  if (typeof old.abs === 'boolean') return { kind: 'amount', abs: old.abs, min: old.min, max: old.max };
  if (old.sign === 'pos') return { kind: 'amount', abs: false, min: Math.max(old.min ?? 1, 1), max: old.max };
  if (old.sign === 'neg') return { kind: 'amount', abs: false, min: old.max === null ? null : -old.max, max: old.min === null ? -1 : -Math.max(old.min, 1) };
  return { kind: 'amount', abs: true, min: old.min, max: old.max };
}
