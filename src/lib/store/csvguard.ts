import type { FileStore } from './types';

/**
 * The app never works in a folder that holds CSV files: bank statements stay
 * where they are and come in only through the file picker. Only names are
 * looked at, no file is opened. Returns the first CSV found, or null.
 */
export async function findCsv(store: FileStore, dir = '', depth = 4): Promise<string | null> {
  for (const e of await store.list(dir)) {
    const path = dir ? `${dir}/${e.name}` : e.name;
    if (e.kind === 'file' && e.name.toLowerCase().endsWith('.csv')) return path;
    if (e.kind === 'directory' && depth > 1) {
      const found = await findCsv(store, path, depth - 1);
      if (found) return found;
    }
  }
  return null;
}

export const CSV_FOLDER_ERROR = (path: string) =>
  `Dieser Ordner enthält CSV-Dateien (${path}). Die App arbeitet nie in einem Ordner mit Kontoauszügen. Bitte einen eigenen Ordner ohne CSV-Dateien wählen; Auszüge kommen nur über „Importieren“ hinein.`;
