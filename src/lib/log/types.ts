/**
 * One line of log/<device>.jsonl. Each device appends only to its own file.
 * Current state = all CSVs + all device logs merged by time (see merge.ts).
 */
export type LogEntry = DeviceEntry | CategorizeEntry | UndoEntry | ImportEntry;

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
}

/** First entry of every device log: its display name. */
export interface DeviceEntry extends Base {
  type: 'device';
  name: string;
}

/** Manual categorization of one transaction; category null clears it. */
export interface CategorizeEntry extends Base {
  type: 'categorize';
  tx: string;
  category: string | null;
  /** Id of the categorization of this tx the writer saw as current, or null. Used to see conflicts. */
  prev: string | null;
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

export type NewEntry =
  | Omit<ImportEntry, keyof Base>
  | Omit<DeviceEntry, keyof Base>
  | Omit<CategorizeEntry, keyof Base>
  | Omit<UndoEntry, keyof Base>;
