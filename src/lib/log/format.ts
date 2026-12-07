import { LOG_FORMAT, type LogEntry } from './types';

/**
 * Reads lines of older formats as the current one (Vincent, 2026-12-07: changes of the app's own format must stay
 * unproblematic). UPGRADES[n] turns a line of format n into format n + 1; there is none yet, format 1 is the first.
 */
const UPGRADES: Record<number, (e: LogEntry) => LogEntry> = {};

/** The line's format: its "v", or 1 for lines written before the field existed. */
export function formatOf(e: { v?: unknown }): number {
  return e.v === undefined ? 1 : typeof e.v === 'number' && Number.isInteger(e.v) && e.v >= 1 ? e.v : NaN;
}

/** A line of this format or older, as the current format. */
export function upgrade(e: LogEntry): LogEntry {
  let out = e;
  for (let v = formatOf(e); v < LOG_FORMAT; v++) {
    const step = UPGRADES[v];
    if (!step) throw new Error(`Kein Übergang von Format ${v}`);
    out = { ...step(out), v: v + 1 };
  }
  return out;
}

export const NEWER_FORMAT = (file: string, lines: number) =>
  `${file}: ${lines} ${lines === 1 ? 'Zeile' : 'Zeilen'} einer neueren App-Version. Bitte die App aktualisieren (Einstellungen), bis dahin speichert sie nichts.`;
