/**
 * Archived sub-categories (Vincent, 2026-12-08: "Archivieren" of a finished one, e.g. "Ausgaben · Urlaub · Teneriffa
 * 2026"). An archived category and everything below it count into its Oberkategorie in Auswertung without being shown
 * there, are not offered in "Kategorie wählen" (only "Manuell" shows them after the chip "Archivierte"), and no rule may
 * lead to them. Only a sub-category can be archived: a top-level one has nothing to count into.
 */
import { CATEGORY_SEP, categoryKey } from './names';

/**
 * The archived level of a category, in the spelling of path: the category itself or the highest of its Oberkategorien
 * that is archived ("Ausgaben · Urlaub · Teneriffa 2026 · Flug" → "Ausgaben · Urlaub · Teneriffa 2026"), or null.
 * archived holds the archived categories by categoryKey; a top-level one there is ignored.
 */
export function archivedLevel(path: string, archived: ReadonlyMap<string, string>): string | null {
  if (!archived.size || !path) return null;
  const parts = path.split(CATEGORY_SEP);
  for (let i = 2; i <= parts.length; i++) {
    const level = parts.slice(0, i).join(CATEGORY_SEP);
    if (archived.has(categoryKey(level))) return level;
  }
  return null;
}

/** A category's path split where its archived part starts: ["Ausgaben · Urlaub · ", "Teneriffa 2026"], or null. */
export function archivedSplit(path: string, archived: ReadonlyMap<string, string>): [string, string] | null {
  const level = archivedLevel(path, archived);
  if (!level) return null;
  const at = level.lastIndexOf(CATEGORY_SEP) + CATEGORY_SEP.length;
  return [path.slice(0, at), path.slice(at)];
}
