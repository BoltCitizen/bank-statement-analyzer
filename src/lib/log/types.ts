/**
 * One line of log/<device>.jsonl. Each device appends only to its own file.
 * Current state = all CSVs + all device logs merged by time (see merge.ts).
 */
import type { TableView } from '../table';

/**
 * Format of the lines this app writes (field "v" on every line; a line without one is format 1, from before 2026-12-07).
 * Raise it when the meaning of a line changes, and add the step that reads the older lines in log/format.ts. A device
 * that finds lines of a newer format keeps them out and writes nothing until the app is updated.
 * 2 (2026-12-08): category names keep case and spaces as typed; format 1 had them hyphen-joined and capitalized.
 * 3 (2026-12-08): category numbers are stored ("categoryNumber"); categories named in older lines keep the automatic
 * numbers those lines give (catsearch.ts legacyNumbers).
 * 4 (2026-12-16): category levels are separated by " › " instead of " · ", so "·" can be part of a Name.
 * 5 (2026-12-17): the Kommentar is the transaction's own ("comment" lines), no longer part of the manual
 * categorization: a "categorize" line without a category leaves it as it is.
 */
export const LOG_FORMAT = 5;

/** The first format that stores category numbers: categories of older lines keep their automatic numbers. */
export const NUMBERS_FORMAT = 3;

export type LogEntry = DeviceEntry | CategorizeEntry | UndoEntry | ImportEntry | RuleEntry | FollowUpEntry | VirtualEntry | MigrationEntry | ExclusionEntry | CategoryNoteEntry | CategoryNumberEntry | CategoryVorgangEntry | ViewEntry | GroupIgnoreEntry | GroupColumnsEntry | RuleSettingsEntry | CpiEntry | CheckEntry | CommentEntry | SplitEntry;

interface Base {
  /** Unique: "<device>:<seq>". */
  id: string;
  device: string;
  /** Counts up per device, starting at 1. */
  seq: number;
  /** ISO time of the change on the writing device. */
  ts: string;
  /** All entries of one user action share it; undo works on whole actions. */
  action: string;
  /** Format of the line (LOG_FORMAT when written); missing means 1. */
  v?: number;
}

/** First entry of every device log: its display name. */
export interface DeviceEntry extends Base {
  type: 'device';
  name: string;
}

/**
 * The transaction's own Kommentar (Vincent, 2026-12-17: "Das Kommentarfeld wird universell für alle TAs möglich"),
 * whatever gives its category; "" takes it away. A rule's Kommentar is separate (RuleEntry.note).
 */
export interface CommentEntry extends Base {
  type: 'comment';
  tx: string;
  comment: string;
}

/** Manual categorization of one transaction; category null clears it (before format 5 with its Kommentar). */
export interface CategorizeEntry extends Base {
  type: 'categorize';
  tx: string;
  category: string | null;
  /** Id of the categorization of this tx the writer saw as current, or null. Used to see conflicts. */
  prev: string | null;
  /**
   * Kommentar with the categorization (the Python app's mc_comment), only in lines before format 5 and migrated ones;
   * newer lines write a "comment" line. "" takes it away; missing keeps the one before (merge.ts).
   */
  comment?: string;
  migrated?: boolean;
}

/** Follow-up note on a transaction (stage 4 shows them; migrated ones are kept from the start). */
export interface FollowUpEntry extends Base {
  type: 'followup';
  tx: string;
  /** null takes the follow-up away. */
  note: string | null;
  /** Optional ISO date it is due. */
  due?: string | null;
  /** Marked done: no longer shown or matched by "f exists". */
  done?: boolean;
  /**
   * The rule whose Nachverfolgen note this is (rules/followup.ts). Written once per transaction and rule, when the
   * rule starts to categorize the transaction; the note then belongs to the transaction.
   */
  rule?: string;
  migrated?: boolean;
}

/**
 * "Geprüft" (Vincent, 2026-12-08): the user checked this transaction's category by hand, always as its own step, never by
 * a rule or together with "Manuell". It holds only for the category it was given with: a step that changes the category
 * writes a line taking it back (Vincent, 2026-12-12: it stays gone; checked.ts checkRepairs), and a check with another
 * category than the transaction's counts as not checked. A follow-up line with a note written after it takes it back
 * (merge.ts); closing it (done) doesn't bring it back. Renaming, moving and merging a category carry it along.
 */
export interface CheckEntry extends Base {
  type: 'check';
  tx: string;
  /** false takes the check back. */
  checked: boolean;
  /** The category it was checked with (null: none); only with checked. */
  category?: string | null;
}

/** A transaction that is not on a statement (stage 4). Cells use the current DKB columns. */
export interface VirtualEntry extends Base {
  type: 'virtual';
  vid: string;
  cells: Record<string, string>;
  comment: string;
  /** Legacy: "Erwartet" was removed (2026-11-30); old entries show as plain virtual transactions. */
  expected?: boolean;
  /** The real booking it turned into; it is then no longer listed itself. */
  linked?: string | null;
  deleted?: boolean;
  migrated?: boolean;
  /**
   * A 0 € one's Richtung (Vincent, 2026-12-20: saved as "Einnahme", it came back as "Ausgabe"): true for Einnahme,
   * written only at 0 €; missing means Ausgabe. Every other amount says it by its sign.
   */
  income?: boolean;
}

/**
 * "Aufteilen" (Vincent, 2026-12-20): a transaction (from a statement or virtual) split into parts, each listed in its
 * place as a transaction of its own (transactions.ts splitParts) with its own id, so a part's category, Kommentar,
 * Nachverfolgen and Geprüft are lines on that id like any transaction's. No rule decides a part (only "Manuell" does).
 * The parts' amounts add up to the transaction's. The newest line per tx wins; parts null ends the split, and the
 * transaction is listed again with what it had before. A part keeps its id while it stays; a new part gets a new one,
 * never one used before.
 */
export interface SplitEntry extends Base {
  type: 'split';
  tx: string;
  parts: SplitPart[] | null;
}

/**
 * One part of a rule's split (not the rest): a fixed amount in cents (its sign as typed, so it may be against the
 * transaction's) or a share in percent of each transaction's amount, with its own category (none: the part waits in
 * Kategorisieren), Kommentar and Nachverfolgen.
 */
export interface RuleSplitPart {
  /** Stable number of the part within its rule (Vincent, 2026-12-20): lines set on a part stay when others come or go. Missing: its place (from 1). */
  id?: number;
  cents?: number;
  pct?: number;
  category?: string;
  note?: string;
  followUp?: string;
}

export interface SplitPart {
  id: string;
  cents: number;
}

/** The Python app's state files, kept unchanged with the migration so nothing is lost. */
export interface MigrationEntry extends Base {
  type: 'migration';
  files: Record<string, string>;
  report: string[];
}

/** A text fragment never offered as a rule suggestion (the Python app's suggestion_exclusions.csv). */
export interface ExclusionEntry extends Base {
  type: 'exclusion';
  /** Rule field name, e.g. "verwendungszweck". */
  field: string;
  value: string;
  deleted?: boolean;
  migrated?: boolean;
}

/*
 * Retired line type (no longer read; old lines stay in the files and are skipped like any unknown type):
 * "case" (2026-11-30 to 2026-12-08): a reimbursement case of the view "Erstattungen" with its expense and reimbursement
 * ids. Vincent, 2026-12-08: the view goes, Vorgänge (sub-categories) do its job; he had stored none.
 */

/** A note on a category (the Python app's user_notes); an empty note removes it. */
export interface CategoryNoteEntry extends Base {
  type: 'categoryNote';
  category: string;
  note: string;
  migrated?: boolean;
}

/**
 * A category's number on its level (Vincent, 2026-12-08: fixed, set automatically for a new category, changed only by
 * hand; since 2026-12-11 never shown, only the order on its level, changed by dragging in Auswertung): its full number is its
 * parent's, a dot and n ("1.2"). The newest one per category (by key) wins;
 * n null takes it away (the category was renamed).
 */
export interface CategoryNumberEntry extends Base {
  type: 'categoryNumber';
  category: string;
  n: number | null;
}

/**
 * A sub-category marked as a Vorgang (Vincent, 2026-12-08: a holiday, a refund still to come, money lent), "offen"
 * (open) while bookings are still missing and "abgeschlossen" (closed) once it is complete. A closed one counts into its
 * Oberkategorie in Auswertung without being shown (unless "Vorgänge" shows it), "Kategorie wählen" offers it only in
 * "Manuell" after the chip "Abgeschlossene", and no rule is newly led to it (reopen.ts); its sub-categories are closed with it. The newest
 * line per category (by key) wins; state null: no longer a Vorgang.
 */
export interface CategoryVorgangEntry extends Base {
  type: 'categoryVorgang';
  category: string;
  state: 'open' | 'closed' | null;
}

/**
 * A word or value never used for grouping in "Kategorisieren" (the Python app's
 * ignored_volume_entries.csv). Words are stored casefolded.
 */
export interface GroupIgnoreEntry extends Base {
  type: 'groupIgnore';
  /** DKB column, e.g. "Verwendungszweck". */
  column: string;
  value: string;
  deleted?: boolean;
  migrated?: boolean;
}

/** "Gruppieren nach": the columns groups come from in "Kategorisieren" (the Python app's active columns). The newest one wins. */
export interface GroupColumnsEntry extends Base {
  type: 'groupColumns';
  columns: string[];
}

/** Einstellungen → "Neue Regel": whether proposals include the Umsatztyp. The newest one wins. */
export interface RuleSettingsEntry extends Base {
  type: 'ruleSettings';
  umsatztyp: boolean;
}

/** Consumer price index values from a file the user imported (Auswertung → Inflation). A later import wins per month. */
export interface CpiEntry extends Base {
  type: 'cpi';
  /** File name, for display only. */
  name: string;
  /** "YYYY-MM" → index value (2020 = 100). */
  values: Record<string, number>;
}

/** Layout of the "Umsätze" table (columns, sort, filters). The newest one wins on every device; never undone. */
export interface ViewEntry extends Base {
  type: 'view';
  table: TableView;
}

/** Takes back one earlier action (all its entries). Never undone itself; log entries are never deleted. */
export interface UndoEntry extends Base {
  type: 'undo';
  undoes: string;
}

/** One imported row, copied from the file as it was, so the source file never matters again. */
export interface ImportedRow {
  /** Transaction id; the same on every device (derived from the key at first import). */
  id: string;
  /** Normalized fingerprint + "#" + occurrence. */
  key: string;
  /** Raw cells in the file's column order. */
  cells: string[];
  /** The Python app's uid for this row (current DKB format only), for migration. */
  uid?: string;
}

/** A row whose key is new, but which is the same booking as an existing transaction (the bank reformatted it). */
export interface RelinkedRow extends ImportedRow {
  /** Key the transaction had before. */
  from: string;
}

/**
 * Import of one statement file: only rows not seen before are stored.
 * A changed or overlapping file only adds rows; it never changes or deletes existing ones.
 */
export interface ImportEntry extends Base {
  type: 'import';
  /** sha256 of the file's bytes: the same file is imported once. */
  file: string;
  name: string;
  format: string;
  account: string;
  from: string | null;
  to: string | null;
  columns: string[];
  rows: ImportedRow[];
  relinked: RelinkedRow[];
  /** Existing transactions that were pending and are booked in this file. */
  booked: string[];
}

/**
 * Sets (or deletes) one rule. The newest entry per rule id wins. Rules apply in
 * order of pos; the first match decides; a manual category always wins.
 */
export interface RuleEntry extends Base {
  type: 'rule';
  rule: string;
  /** Condition in canonical form (rule language of the Python app). */
  when: string;
  category: string;
  /** The rule's name (the Python app's rule_comment; labelled "Name" since 2026-12-07). */
  comment: string;
  /** The rule's Kommentar, shown as "Regel: …" in the Kommentar column (falls back to the name). */
  note?: string;
  /** Nachverfolgen note for every transaction the rule starts to categorize, now and with later imports (rules/followup.ts). */
  followUp?: string;
  /**
   * "Aufteilen per Regel" (Vincent, 2026-12-20): the rule splits every transaction it decides into these parts and a
   * last one, the rest, which has the rule's own category, Kommentar (note) and Nachverfolgen (followUp). Missing or
   * empty: the rule doesn't split. See rules/split.ts.
   */
  split?: RuleSplitPart[];
  pos: number;
  deleted?: boolean;
  migrated?: boolean;
}

export type NewEntry =
  | Omit<GroupColumnsEntry, keyof Base>
  | Omit<RuleSettingsEntry, keyof Base>
  | Omit<CpiEntry, keyof Base>
  | Omit<GroupIgnoreEntry, keyof Base>
  | Omit<ViewEntry, keyof Base>
  | Omit<CategoryNoteEntry, keyof Base>
  | Omit<CategoryNumberEntry, keyof Base>
  | Omit<CategoryVorgangEntry, keyof Base>
  | Omit<ExclusionEntry, keyof Base>
  | Omit<FollowUpEntry, keyof Base>
  | Omit<VirtualEntry, keyof Base>
  | Omit<MigrationEntry, keyof Base>
  | Omit<RuleEntry, keyof Base>
  | Omit<ImportEntry, keyof Base>
  | Omit<DeviceEntry, keyof Base>
  | Omit<CategorizeEntry, keyof Base>
  | Omit<UndoEntry, keyof Base>
  | Omit<CheckEntry, keyof Base>
  | Omit<CommentEntry, keyof Base>
  | Omit<SplitEntry, keyof Base>;
