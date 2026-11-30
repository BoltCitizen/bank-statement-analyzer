import { idForKey, legacyUid, normText, rowKeys } from './dkb/identity';
import { decodeStatement, parseStatement, type RawRow, type Statement } from './dkb/statement';
import { sha256 } from './hash';
import type { ImportEntry, ImportedRow, RelinkedRow } from './log/types';
import type { Transaction } from './transactions';

type Plan = Omit<ImportEntry, 'id' | 'device' | 'seq' | 'ts' | 'action'>;

/** A new row that might be an existing transaction the bank reformatted. The user decides. */
export interface OpenMatch {
  row: ImportedRow;
  raw: RawRow;
  candidates: Transaction[];
}

export interface ImportPreview {
  /** Already imported (same bytes): nothing to do. */
  duplicateFile: boolean;
  plan: Plan;
  /** Rows already known from earlier files. */
  known: number;
  open: OpenMatch[];
  /** Existing transactions in the file's period that this file doesn't list (before open matches are resolved). */
  missing: Transaction[];
}

/**
 * Reads a statement and works out what is new. Nothing is written here.
 * Rows already known are skipped; rows that look like a reformatted existing
 * booking are re-linked when the match is unique, and left to the user otherwise.
 */
export async function previewImport(
  bytes: Uint8Array,
  name: string,
  existing: Map<string, Transaction>,
  knownFiles: Set<string>,
): Promise<ImportPreview> {
  const file = await sha256(bytes);
  const text = decodeStatement(bytes);
  const st = parseStatement(text);
  const keys = rowKeys(st.rows);
  const byKey = new Map<string, Transaction>();
  for (const t of existing.values()) for (const k of t.keys) byKey.set(k, t);

  const fileKeys = new Set(keys);
  const rows: ImportedRow[] = [];
  const booked: string[] = [];
  const fresh: { row: ImportedRow; raw: RawRow }[] = [];
  let known = 0;
  for (let i = 0; i < st.rows.length; i++) {
    const raw = st.rows[i]!;
    const key = keys[i]!;
    const t = byKey.get(key);
    if (t) {
      known++;
      if (t.pending && raw['Status'].trim().toLowerCase() === 'gebucht') booked.push(t.id);
      continue;
    }
    const row: ImportedRow = { id: await idForKey(key), key, cells: st.cells[i]! };
    if (st.format === 'dkb-giro-2023') row.uid = await legacyUid(raw);
    fresh.push({ row, raw });
  }

  // Existing transactions this file should list (its period) but doesn't.
  const inPeriod = (date: string) => (!st.from || date >= st.from) && (!st.to || date <= st.to);
  const vanished = [...existing.values()].filter((t) => inPeriod(t.date) && !t.keys.some((k) => fileKeys.has(k)));

  const relinked: RelinkedRow[] = [];
  const open: OpenMatch[] = [];
  const claimed = new Map<string, number>();
  const matches = fresh.map(({ raw }) => candidatesFor(raw, vanished));
  for (const m of matches) if (m.sure) claimed.set(m.sure.id, (claimed.get(m.sure.id) ?? 0) + 1);
  fresh.forEach(({ row, raw }, i) => {
    const m = matches[i]!;
    if (m.sure && claimed.get(m.sure.id) === 1) {
      relinked.push({ ...row, id: m.sure.id, from: m.sure.keys.at(-1)! });
    } else if (m.all.length) {
      open.push({ row, raw, candidates: m.all });
    } else {
      rows.push(row);
    }
  });
  const relinkedIds = new Set(relinked.map((r) => r.id));
  return {
    duplicateFile: knownFiles.has(file),
    plan: {
      type: 'import',
      file,
      name,
      format: st.format,
      account: st.account,
      from: st.from,
      to: st.to,
      columns: st.columns,
      rows,
      relinked,
      booked,
    },
    known,
    open,
    missing: vanished.filter((t) => !relinkedIds.has(t.id)),
  };
}

/**
 * Candidates: same date and amount, and no longer in the file. A single one is
 * sure if IBAN or purpose also agree; several are narrowed by IBAN, then by
 * Kundenreferenz. Anything else is left to the user.
 */
function candidatesFor(raw: RawRow, vanished: Transaction[]): { sure: Transaction | null; all: Transaction[] } {
  const date = raw['Buchungsdatum'];
  const all = vanished.filter(
    (t) => normText(t.row['Buchungsdatum']) === normText(date) && normText(t.row['Betrag (€)']) === normText(raw['Betrag (€)']),
  );
  const same = (t: Transaction, c: 'IBAN' | 'Kundenreferenz' | 'Verwendungszweck') =>
    normText(raw[c]) !== '' && normText(t.row[c]) === normText(raw[c]);
  if (all.length === 1) {
    const t = all[0]!;
    return { sure: same(t, 'IBAN') || same(t, 'Verwendungszweck') ? t : null, all };
  }
  let narrowed = all.filter((t) => same(t, 'IBAN'));
  if (narrowed.length > 1) narrowed = narrowed.filter((t) => same(t, 'Kundenreferenz'));
  return { sure: narrowed.length === 1 ? narrowed[0]! : null, all };
}

/** Applies the user's choices for open matches: an id links the row to that transaction, null imports it as new. */
export function resolveOpen(plan: Plan, open: OpenMatch[], choices: (string | null)[]): Plan {
  const rows = [...plan.rows];
  const relinked = [...plan.relinked];
  open.forEach((o, i) => {
    const id = choices[i];
    const target = id ? o.candidates.find((c) => c.id === id) : undefined;
    if (target) relinked.push({ ...o.row, id: target.id, from: target.keys.at(-1)! });
    else rows.push(o.row);
  });
  return { ...plan, rows, relinked };
}

export type { Statement };
