import { sha256 } from '../hash';
import { COLUMNS, parseAmount, parseDate, type RawRow } from './statement';

/** Values pandas reads as NaN by default; the Python app hashed them as "". */
const PANDAS_NA = new Set([
  '', '#N/A', '#N/A N/A', '#NA', '-1.#IND', '-1.#QNAN', '-NaN', '-nan', '1.#IND', '1.#QNAN',
  '<NA>', 'N/A', 'NA', 'NULL', 'NaN', 'None', 'n/a', 'nan', 'null',
]);

/**
 * The Python app's uid, byte for byte: sha256 over every column in file order,
 * each as name + "\0" + value + "\x1f", NaN-like values as "". Used only to
 * match the old app's state during migration.
 */
export function legacyUid(row: RawRow): Promise<string> {
  let s = '';
  for (const c of COLUMNS) {
    const v = row[c];
    s += `${c}\u0000${PANDAS_NA.has(v) ? '' : v}\u001f`;
  }
  return sha256(s);
}

export function normText(s: string): string {
  return s.normalize('NFC').replace(/[\s ]+/g, ' ').trim().toLocaleLowerCase('de-DE');
}

/**
 * What identifies a booking across overlapping statements and formats:
 * date, amount, counterparty (payee of an expense, payer of an income) and
 * purpose, each normalized. Status, Wertstellung, references and the other
 * party are left out: they change (pending → booked) or not every format has them.
 */
export function fingerprint(row: RawRow): string {
  const cents = parseAmount(row['Betrag (€)']);
  const party = cents < 0 ? row['Zahlungsempfänger*in'] : row['Zahlungspflichtige*r'];
  return [parseDate(row['Buchungsdatum']), String(cents), normText(party), normText(row['Verwendungszweck'])].join('\u001f');
}

/**
 * Keys for the rows of one statement: fingerprint plus an occurrence number,
 * so two identical bookings on one day stay two transactions.
 */
export function rowKeys(rows: RawRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const fp = fingerprint(r);
    const n = (seen.get(fp) ?? 0) + 1;
    seen.set(fp, n);
    return `${fp}#${n}`;
  });
}

/** A transaction's id is derived from the key it had when first imported, so every device computes the same id. */
export async function idForKey(key: string): Promise<string> {
  return `t${(await sha256(key)).slice(0, 16)}`;
}
