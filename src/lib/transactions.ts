import { parseAmount, parseDate, rowFor, type RawRow } from './dkb/statement';
import type { ImportEntry, ImportedRow, SplitPart, VirtualEntry } from './log/types';
import type { RulePartSpec } from './rules/split';

export interface Transaction {
  id: string;
  /** All keys this transaction has had (first one first). */
  keys: string[];
  /** ISO date. */
  date: string;
  amountCents: number;
  payer: string;
  payee: string;
  purpose: string;
  /** True while the bank lists it as "Vorgemerkt" (shown with ≈). */
  pending: boolean;
  /** Raw row mapped to the current DKB columns, from the latest file that had it. */
  row: RawRow;
  /** Python app uids this transaction had, for migration. */
  uids: string[];
  /** File hashes that brought this transaction. */
  files: string[];
  /** Entered in the app, not from a statement. */
  virtual?: boolean;
  /** A virtual one's Richtung "Einnahme" at 0 € (VirtualEntry.income); read it with isIncome. */
  income?: boolean;
  /**
   * A part of a split transaction ("Aufteilen", Vincent 2026-12-20): `of` is the split one's id, `n` its place (from 1)
   * among `count` parts, `total` the split one's amount. It lists like any transaction, with its own amount.
   */
  part?: { of: string; n: number; count: number; total: number; rule?: RulePartSpec };
}

/**
 * The rows of parts: no rule decides a part (Vincent, 2026-12-20: "meistens würde eine Regel beiden Anteilen dieselbe
 * Kategorie geben"), so evaluate() matches none of them, wherever a rule is matched.
 */
export const partRows = new WeakSet<object>();

/**
 * Every split transaction replaced by its parts, in its place: each part has the split one's fields, its own id and
 * amount (also in its row's "Betrag (€)").
 */
export function splitParts(list: Transaction[], splits: Map<string, SplitPart[]>): Transaction[] {
  if (!splits.size) return list;
  const out: Transaction[] = [];
  for (const t of list) {
    const parts = splits.get(t.id);
    if (!parts) {
      out.push(t);
      continue;
    }
    out.push(...partsOf(t, parts));
  }
  return out;
}

/**
 * The parts of one transaction, in its place: each has its fields, its own id and amount (also in its row's
 * "Betrag (€)"); `specs` gives a rule's parts what they take from it (rules/split.ts).
 */
export function partsOf(t: Transaction, parts: readonly SplitPart[], specs?: readonly RulePartSpec[]): Transaction[] {
  if (t.virtual && t.amountCents === 0) t = transferWhole(t);
  return parts.map((p, i) => {
    const row = { ...t.row, 'Betrag (€)': (p.cents / 100).toFixed(2).replace('.', ',') };
    // A part against the split one's sign keeps its other party as its Name: payer and payee change places (a 0 € part
    // of a rule keeps them as they are).
    const turned = p.cents !== 0 && p.cents < 0 !== t.amountCents < 0;
    if (turned) [row['Zahlungspflichtige*r'], row['Zahlungsempfänger*in']] = [t.row['Zahlungsempfänger*in'], t.row['Zahlungspflichtige*r']];
    partRows.add(row);
    const parties = turned ? { payer: t.payee, payee: t.payer } : {};
    const rule = specs?.[i];
    return { ...t, ...parties, id: p.id, keys: [], uids: [], amountCents: p.cents, row, part: { of: t.id, n: i + 1, count: parts.length, total: t.amountCents, ...(rule ? { rule } : {}) } };
  });
}

/** Builds the transactions from all import entries that are not undone, in log order. */
export function buildTransactions(imports: ImportEntry[]): Map<string, Transaction> {
  const tx = new Map<string, Transaction>();
  for (const imp of imports) {
    const toRow = (r: ImportedRow): RawRow => rowFor(imp.format, r.cells);
    for (const r of imp.rows) {
      const existing = tx.get(r.id);
      if (existing) {
        // Two devices imported the same booking before syncing: same id, one transaction.
        addOnce(existing.files, imp.file);
        if (r.uid) addOnce(existing.uids, r.uid);
        continue;
      }
      tx.set(r.id, make(r, toRow(r), imp.file));
    }
    for (const r of imp.relinked) {
      const t = tx.get(r.id);
      if (!t) continue;
      Object.assign(t, fields(toRow(r)));
      addOnce(t.keys, r.key);
      addOnce(t.files, imp.file);
      if (r.uid) addOnce(t.uids, r.uid);
    }
    for (const id of imp.booked) {
      const t = tx.get(id);
      if (t) t.pending = false;
    }
  }
  return tx;
}

function make(r: ImportedRow, row: RawRow, file: string): Transaction {
  return { id: r.id, keys: [r.key], uids: r.uid ? [r.uid] : [], files: [file], ...fields(row) };
}

function fields(row: RawRow) {
  return {
    row,
    date: parseDate(row['Buchungsdatum']),
    amountCents: parseAmount(row['Betrag (€)']),
    payer: row['Zahlungspflichtige*r'].trim(),
    payee: row['Zahlungsempfänger*in'].trim(),
    purpose: row['Verwendungszweck'].trim(),
    pending: row['Status'].trim().toLowerCase() === 'vorgemerkt',
  };
}

function addOnce(list: string[], v: string): void {
  if (!list.includes(v)) list.push(v);
}

/**
 * "Umbuchung" (Vincent, 2026-12-26): a virtual transaction of 0 € that only holds its parts, which move money between
 * categories. It never lists itself; this is one of its parts. It is the only virtual kind that can still be made.
 */
export const TRANSFER = 'Umbuchung';
export const isTransfer = (t: Pick<Transaction, 'virtual' | 'part'>): boolean => !!t.virtual && t.part?.total === 0;

/** An Umbuchung has no Von/An: what one from before 2026-12-26 had there shows before its Verwendungszweck, so nothing gets hidden. */
export function transferPurpose(t: Pick<Transaction, 'payer' | 'payee' | 'purpose'>): string {
  const all = [t.payer, t.payee, t.purpose].filter((x) => x && x.toLowerCase() !== TRANSFER.toLowerCase());
  return [...new Set(all)].join(' · ');
}

function transferWhole(t: Transaction): Transaction {
  const purpose = transferPurpose(t);
  return { ...t, payer: '', payee: '', purpose, row: { ...t.row, 'Zahlungspflichtige*r': '', 'Zahlungsempfänger*in': '', Verwendungszweck: purpose } };
}

/** The party shown for a transaction: whoever got the money for an expense, whoever paid for income; "Umbuchung" for one. */
export function counterparty(t: Pick<Transaction, 'amountCents' | 'payer' | 'payee' | 'purpose' | 'virtual' | 'part'>): string {
  if (isTransfer(t)) return TRANSFER;
  return (t.amountCents < 0 ? t.payee : t.payer) || t.purpose;
}

/** Virtual transactions still to list: not deleted (and not linked, a feature that is gone; old entries stay hidden). */
/** The order of every transaction list: newest first, on the same day the larger amount first. */
export const newestFirst = (a: Transaction, b: Transaction): number => (a.date === b.date ? b.amountCents - a.amountCents : a.date < b.date ? 1 : -1);

/** Whether a transaction is income: by its sign, at 0 € by a virtual one's Richtung (Vincent, 2026-12-20). */
export const isIncome = (t: Pick<Transaction, 'amountCents' | 'income'>): boolean => t.amountCents > 0 || (t.amountCents === 0 && !!t.income);

export function virtualTransactions(entries: Iterable<VirtualEntry>): Transaction[] {
  const out: Transaction[] = [];
  for (const v of entries) {
    if (v.deleted || v.linked) continue;
    const row = Object.fromEntries(Object.entries(v.cells)) as RawRow;
    for (const k of ['Buchungsdatum', 'Wertstellung', 'Status', 'Zahlungspflichtige*r', 'Zahlungsempfänger*in', 'Verwendungszweck', 'Umsatztyp', 'IBAN', 'Betrag (€)', 'Gläubiger-ID', 'Mandatsreferenz', 'Kundenreferenz'] as const) row[k] ??= '';
    try {
      out.push({ id: v.vid, keys: [], uids: [], files: [], ...fields(row), pending: false, virtual: true, ...(v.income ? { income: true } : {}) });
    } catch {
      // unreadable date or amount: left out (the migration checks them)
    }
  }
  return out;
}
