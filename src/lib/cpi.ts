/**
 * Inflation: the consumer price index (VPI, 2020 = 100) per month, to show
 * amounts in prices of one reference month ("Real"). The app ships an index
 * and takes newer values from a CSV file the user imports; it never fetches.
 */
import { BUNDLED_CPI } from './cpi-data';

/** Month "YYYY-MM" → index value. */
export type Cpi = Map<string, number>;

/** Where to get the file; shown behind "?" in Auswertung. */
export const CPI_SERIES = 'BBDP1.M.DE.N.VPI.C.A00000.I20.A';

export class CpiFormatError extends Error {
  override name = 'CpiFormatError';
}

/**
 * Reads the Bundesbank CSV of the VPI series (semicolons, "YYYY-MM;126,5;flag").
 * Rows the Bundesbank flags (its own estimates) are left out. A file of another
 * series, another base year or without any month is refused as a whole.
 */
export function parseCpiCsv(text: string): Map<string, number> {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const cells = (l: string) => l.split(';').map((c) => c.trim().replace(/^"|"$/g, ''));
  const head = lines.slice(0, 20).map(cells);
  const unit = head.find((c) => c[0] === 'Einheit')?.[1];
  if (!head.slice(0, 3).some((c) => c.includes(CPI_SERIES))) {
    throw new CpiFormatError(`Das ist keine Datei der Zeitreihe ${CPI_SERIES}.`);
  }
  if (unit !== undefined && unit !== '2020=100') {
    throw new CpiFormatError(`Basisjahr „${unit}“ passt nicht, gebraucht wird 2020=100.`);
  }
  const out = new Map<string, number>();
  for (const l of lines) {
    const c = cells(l);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c[0] ?? '')) continue;
    if (c[2]) continue; // flagged (e.g. "Geschätzter Wert")
    const v = Number((c[1] ?? '').replace(/\./g, '').replace(',', '.'));
    if (!c[1] || !Number.isFinite(v) || v <= 0) continue;
    out.set(c[0]!, v);
  }
  if (!out.size) throw new CpiFormatError('Die Datei enthält keine Monatswerte.');
  return out;
}

/** The bundled index with imported values on top (a later import wins per month). */
export function mergeCpi(imported: Iterable<Record<string, number>>): Cpi {
  const cpi: Cpi = new Map(BUNDLED_CPI);
  for (const values of imported) for (const [m, v] of Object.entries(values)) cpi.set(m, v);
  return new Map([...cpi.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
}

/** Newest month of the index, "YYYY-MM". */
export function latestMonth(cpi: Cpi): string | null {
  return [...cpi.keys()].at(-1) ?? null;
}

/**
 * Converts amounts into prices of the reference month. A month without a value
 * (newer than the index, or older) uses the nearest month there is and counts
 * as estimated.
 */
export function deflator(cpi: Cpi, ref: string): (date: string) => { factor: number; estimated: boolean } {
  const months = [...cpi.keys()];
  const first = months[0]!;
  const last = months.at(-1)!;
  const at = (m: string) => cpi.get(m) ?? cpi.get(m < first ? first : last)!;
  const base = at(ref);
  return (date) => {
    const m = date.slice(0, 7);
    return { factor: base / at(m), estimated: !cpi.has(m) };
  };
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** "2026-10" → "Okt 2026". */
export function monthLabel(m: string): string {
  return `${MONTH_NAMES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
}
