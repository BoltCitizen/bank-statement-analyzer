import { LOG_FORMAT, type LogEntry } from './types';
import { CATEGORY_SEP, legacyNormalizeCategory, normalizeCategory } from '../names';
import { pythonCategories } from '../migration';

/**
 * What an upgrade step may need beyond the line itself, taken from all lines of all devices.
 * spellings: old spelling of a category level path (format 1) → its spelling as the Python app had it.
 */
export interface UpgradeContext {
  spellings: Map<string, string>;
}

/**
 * Reads lines of older formats as the current one (Vincent, 2026-12-07: changes of the app's own format must stay
 * unproblematic). UPGRADES[n] turns a line of format n into format n + 1. The lines in the files never change: the
 * device keeps them as read and upgrades a copy for merging (merge.ts).
 */
const UPGRADES: Record<number, (e: LogEntry, ctx: UpgradeContext) => LogEntry> = {
  /**
   * 1 → 2 (2026-12-08): category names keep case and spaces (Vincent: "BVE", "Sport & Gesundheit"). Format 1 wrote them
   * in the enforced spelling ("Bve", "Sport-&-Gesundheit"); where the Python app's files kept with the migration know the
   * original, the name gets it back, also for sub-categories made in the app below such a name. Other names stay as
   * written; "Name & Nummer ändern" in Auswertung changes them.
   */
  1: (e, ctx) => {
    const fix = (c: string) => respell(c, ctx.spellings);
    switch (e.type) {
      case 'categorize':
        return e.category === null ? e : { ...e, category: fix(e.category) };
      case 'rule':
      case 'categoryNote':
        return { ...e, category: fix(e.category) };
      case 'view': {
        const f = e.table.filters?.category;
        if (f?.kind !== 'choice') return e;
        return { ...e, table: { ...e.table, filters: { ...e.table.filters, category: { ...f, values: f.values.map(fix) } } } };
      }
      default:
        return e;
    }
  },
  /**
   * 2 → 3 (2026-12-08): category numbers are stored. The lines themselves don't change; merge.ts keeps the categories
   * named in lines older than format 3 (NUMBERS_FORMAT), which keep the automatic numbers they showed then.
   */
  2: (e) => e,
};

/** The line's format: its "v", or 1 for lines written before the field existed. */
export function formatOf(e: { v?: unknown }): number {
  return e.v === undefined ? 1 : typeof e.v === 'number' && Number.isInteger(e.v) && e.v >= 1 ? e.v : NaN;
}

// The Python files are read once per migration line, not on every merge.
const categoriesOf = new WeakMap<object, string[]>();

/** What the upgrade steps need, from all lines (any format). */
export function upgradeContext(entries: readonly LogEntry[]): UpgradeContext {
  const spellings = new Map<string, string>();
  for (const e of entries) {
    if (e.type !== 'migration') continue;
    let originals = categoriesOf.get(e);
    if (!originals) categoriesOf.set(e, (originals = pythonCategories(e.files)));
    for (const original of originals) {
      const levels = normalizeCategory(original).split(CATEGORY_SEP).filter(Boolean);
      for (let i = 1; i <= levels.length; i++) {
        const path = levels.slice(0, i).join(CATEGORY_SEP);
        const old = legacyNormalizeCategory(path);
        if (!spellings.has(old)) spellings.set(old, path);
      }
    }
  }
  return { spellings };
}

/** A format-1 category with the longest known level path in its original spelling. */
function respell(category: string, spellings: Map<string, string>): string {
  if (!spellings.size) return category;
  const levels = category.split(CATEGORY_SEP);
  for (let i = levels.length; i >= 1; i--) {
    const hit = spellings.get(levels.slice(0, i).join(CATEGORY_SEP));
    if (hit !== undefined) return [hit, ...levels.slice(i)].join(CATEGORY_SEP);
  }
  return category;
}

/** A line of this format or older, as the current format. */
export function upgrade(e: LogEntry, ctx: UpgradeContext = { spellings: new Map() }): LogEntry {
  let out = e;
  for (let v = formatOf(e); v < LOG_FORMAT; v++) {
    const step = UPGRADES[v];
    if (!step) throw new Error(`Kein Übergang von Format ${v}`);
    out = { ...step(out, ctx), v: v + 1 };
  }
  return out;
}

/** All lines as the current format; the context comes from all of them. */
export function upgradeAll(entries: readonly LogEntry[]): LogEntry[] {
  if (entries.every((e) => formatOf(e) === LOG_FORMAT)) return [...entries];
  const ctx = upgradeContext(entries);
  return entries.map((e) => upgrade(e, ctx));
}

export const NEWER_FORMAT = (file: string, lines: number) =>
  `${file}: ${lines} ${lines === 1 ? 'Zeile' : 'Zeilen'} einer neueren App-Version. Bitte die App aktualisieren (Einstellungen), bis dahin speichert sie nichts.`;
