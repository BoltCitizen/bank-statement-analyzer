import { CATEGORY_SEP, categoryKey } from '../names';
import type { LogEntry } from './types';

/**
 * One spelling per category level when the lines are read (Vincent, 2026-12-16: "Unter Kategorien … kann sie aber nicht
 * zum Vorgang machen"). Names compare without case and treat space, hyphen and underscore alike (names.ts), but lines
 * may spell the same level differently: older lines (format 1 had "Kfz" where the Python app had "KFZ"), or a new
 * sub-category typed below a level in another spelling ("ausgaben › kfz › Tanken" beside "Ausgaben › KFZ"). Taken as
 * written, the tree showed the level twice and its numbers, its screen's switch "Vorgang", "Name ändern", "Verschieben"
 * and "Zusammenführen" missed the second spelling. So every category a line names gets, level by level, the spelling
 * that the newest line still in force gives that level ("Name ändern" may change only the case). Lines that take
 * something away (no category, a deleted rule, a number or Vorgang taken back, an empty note, a check taken back) and
 * undone actions don't count. The lines in the files never change.
 */
export function unifySpellings(entries: readonly LogEntry[], undone: ReadonlySet<string>): LogEntry[] {
  // categoryKey of a level path → its spelling there; later lines win (entries come oldest first).
  const spelled = new Map<string, string>();
  for (const e of entries) {
    if (e.type === 'device' || undone.has(e.action)) continue;
    const c = assertedCategory(e);
    if (!c) continue;
    const parts = c.split(CATEGORY_SEP);
    for (let i = 1; i <= parts.length; i++) spelled.set(categoryKey(parts.slice(0, i).join(CATEGORY_SEP)), parts[i - 1]!);
  }
  if (!spelled.size) return [...entries];
  const fix = (c: string): string => {
    const parts = c.split(CATEGORY_SEP);
    const out = parts.map((p, i) => spelled.get(categoryKey(parts.slice(0, i + 1).join(CATEGORY_SEP))) ?? p);
    return out.every((p, i) => p === parts[i]) ? c : out.join(CATEGORY_SEP);
  };
  return entries.map((e) => respell(e, fix));
}

/** The category a line gives (not one it takes away), or null. */
function assertedCategory(e: LogEntry): string | null {
  switch (e.type) {
    case 'categorize':
      return e.category;
    case 'rule':
      return e.deleted ? null : e.category;
    case 'categoryNumber':
      return e.n === null ? null : e.category;
    case 'categoryVorgang':
      return e.state ? e.category : null;
    case 'categoryNote':
      return e.note ? e.category : null;
    case 'check':
      return e.checked ? (e.category ?? null) : null;
    default:
      return null;
  }
}

/** The line with every category it names respelled; the same object when nothing changes. */
function respell(e: LogEntry, fix: (c: string) => string): LogEntry {
  switch (e.type) {
    case 'categorize': {
      if (e.category === null) return e;
      const category = fix(e.category);
      return category === e.category ? e : { ...e, category };
    }
    case 'check': {
      if (!e.category) return e;
      const category = fix(e.category);
      return category === e.category ? e : { ...e, category };
    }
    case 'rule':
    case 'categoryNote':
    case 'categoryNumber':
    case 'categoryVorgang': {
      const category = fix(e.category);
      return category === e.category ? e : { ...e, category };
    }
    case 'view': {
      const f = e.table.filters?.category;
      if (f?.kind !== 'choice') return e;
      const values = f.values.map(fix);
      if (values.every((v, i) => v === f.values[i])) return e;
      return { ...e, table: { ...e.table, filters: { ...e.table.filters, category: { ...f, values } } } };
    }
    default:
      return e;
  }
}
