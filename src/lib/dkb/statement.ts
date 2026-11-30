import { parseCsv } from './csv';

/** The 12 columns of a DKB statement, in file order. The Python app hashes them in this order. */
export const COLUMNS = [
  'Buchungsdatum',
  'Wertstellung',
  'Status',
  'Zahlungspflichtige*r',
  'Zahlungsempfänger*in',
  'Verwendungszweck',
  'Umsatztyp',
  'IBAN',
  'Betrag (€)',
  'Gläubiger-ID',
  'Mandatsreferenz',
  'Kundenreferenz',
] as const;

export type Column = (typeof COLUMNS)[number];
export type RawRow = Record<Column, string>;

export interface Statement {
  /** Id of the format that read the file (see FORMATS). */
  format: string;
  account: string;
  /** ISO dates from the "Zeitraum:" line, if the file has one. */
  from: string | null;
  to: string | null;
  /** The header exactly as in the file, and each row's raw cells in file order. */
  columns: string[];
  cells: string[][];
  /** The same rows mapped onto the current DKB columns. */
  rows: RawRow[];
}

export class FormatError extends Error {
  override name = 'FormatError';
}

/**
 * Known statement formats, recognized by their header line. A new DKB format
 * gets its own entry here; a file with an unknown header is refused and the
 * header is shown, never guessed.
 */
interface Format {
  id: string;
  label: string;
  columns: readonly string[];
  toRow(cells: string[]): RawRow;
}

const LEGACY_COLUMNS = [
  'Buchungstag',
  'Wertstellung',
  'Buchungstext',
  'Auftraggeber / Begünstigter',
  'Verwendungszweck',
  'Kontonummer',
  'BLZ',
  'Betrag (EUR)',
  'Gläubiger-ID',
  'Mandatsreferenz',
  'Kundenreferenz',
] as const;

export const FORMATS: Format[] = [
  {
    id: 'dkb-giro-2023',
    label: 'DKB Girokonto (seit 2023)',
    columns: COLUMNS,
    toRow: (cells) => Object.fromEntries(COLUMNS.map((c, j) => [c, cells[j] ?? ''])) as RawRow,
  },
  {
    // Layout from public descriptions of DKB's export before 2023, not yet checked against a real file.
    id: 'dkb-giro-alt',
    label: 'DKB Girokonto (bis 2023)',
    columns: LEGACY_COLUMNS,
    toRow: (c) => {
      const amount = c[7] ?? '';
      const party = c[3] ?? '';
      const out = amount.trim().startsWith('-');
      return {
        Buchungsdatum: c[0] ?? '',
        Wertstellung: c[1] ?? '',
        Status: 'Gebucht',
        'Zahlungspflichtige*r': out ? '' : party,
        'Zahlungsempfänger*in': out ? party : '',
        Verwendungszweck: c[4] ?? '',
        Umsatztyp: c[2] ?? '',
        IBAN: c[5] ?? '',
        'Betrag (€)': amount,
        'Gläubiger-ID': c[8] ?? '',
        Mandatsreferenz: c[9] ?? '',
        Kundenreferenz: c[10] ?? '',
      };
    },
  },
];

/** Maps raw cells of a stored import back onto the current DKB columns. */
export function rowFor(formatId: string, cells: string[]): RawRow {
  const f = FORMATS.find((x) => x.id === formatId);
  if (!f) throw new FormatError(`Unbekanntes Format im Log: ${formatId}`);
  return f.toRow(cells);
}

/** UTF-8 if the bytes are valid UTF-8, else Windows-1252 (older DKB exports). */
export function decodeStatement(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Reads a statement: finds the header among the first lines, then every row below it. */
export function parseStatement(text: string): Statement {
  if (text.includes('\u0000')) throw new FormatError('Keine CSV-Datei.');
  const lines = parseCsv(text, ';');
  const headerAt = lines.slice(0, 12).findIndex((l) => FORMATS.some((f) => sameHeader(l, f.columns)));
  if (headerAt < 0) {
    const guess = lines.slice(0, 12).find((l) => l.filter((c) => c.trim()).length >= 5);
    throw new FormatError(
      guess
        ? `Unbekanntes CSV-Format. Spalten: ${guess.filter((c) => c !== '').join(' · ')}`
        : 'Unbekanntes CSV-Format: keine Spaltenzeile gefunden.',
    );
  }
  const header = lines[headerAt]!;
  const format = FORMATS.find((f) => sameHeader(header, f.columns))!;
  const pre = lines.slice(0, headerAt);
  const account = pre.find((l) => l[0] === 'Girokonto')?.[1] ?? '';
  const period = pre.find((l) => l[0] === 'Zeitraum:')?.[1]?.split(/\s*[–-]\s*/);
  const columns = header.slice(0, format.columns.length);
  const cells: string[][] = [];
  lines.slice(headerAt + 1).forEach((l, i) => {
    if (l.every((c) => c.trim() === '')) return;
    const used = l.length > columns.length && l.slice(columns.length).every((c) => c === '') ? l.slice(0, columns.length) : l;
    if (used.length !== columns.length) {
      throw new FormatError(`Zeile ${headerAt + i + 2} hat ${l.length} statt ${columns.length} Spalten.`);
    }
    cells.push(used);
  });
  return {
    format: format.id,
    account,
    from: period?.length === 2 ? parseDate(period[0]!) : null,
    to: period?.length === 2 ? parseDate(period[1]!) : null,
    columns,
    cells,
    rows: cells.map((c, i) => {
      const row = format.toRow(c);
      try {
        parseDate(row['Buchungsdatum']);
        parseAmount(row['Betrag (€)']);
      } catch (e) {
        throw new FormatError(`Zeile ${headerAt + i + 2}: ${(e as Error).message}`);
      }
      return row;
    }),
  };
}

function sameHeader(line: string[], columns: readonly string[]): boolean {
  const used = line.length > columns.length && line.slice(columns.length).every((c) => c === '') ? line.slice(0, columns.length) : line;
  return used.length === columns.length && used.every((h, i) => h.trim() === columns[i]);
}

/** "-2.200,20 €" → -220020. Strips NBSP, "€" and thousands dots like the Python app. */
export function parseAmount(raw: string): number {
  const s = raw.replace(/[ \s€]/g, '').replace(/\./g, '').replace(',', '.');
  if (!/^[-+]?\d+(\.\d{1,2})?$/.test(s)) throw new FormatError(`Betrag nicht lesbar: „${raw}“.`);
  return Math.round(Number(s) * 100);
}

/** "01.04.26" or "01.04.2026" → "2026-04-01". */
export function parseDate(raw: string): string {
  const m = /^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/.exec(raw.trim());
  if (!m) throw new FormatError(`Datum nicht lesbar: „${raw}“.`);
  const year = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
  return `${year}-${m[2]}-${m[1]}`;
}
