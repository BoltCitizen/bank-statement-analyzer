/**
 * Spelling of names people refer to (categories). Vincent, 2026-12-08: a name keeps its case and its spaces as typed
 * ("BVE", "Sport & Gesundheit"); only the white space is tidied (trimmed, runs become one space) and the first letter
 * is upper case. Until then every word was capitalized and joined by hyphens ("Sport-&-Gesundheit"), see
 * legacyNormalizeCategory and the format upgrade in log/format.ts.
 */
export function normalizeName(input: string): string {
  const s = input.normalize('NFC').replace(/\s+/gu, ' ').trim();
  return s.charAt(0).toLocaleUpperCase('de-DE') + s.slice(1);
}

/**
 * Key for comparing names: case does not count, and a space, a hyphen or an underscore are the same, so a name
 * typed with spaces is the same as its old hyphenated spelling ("Sport & Gesundheit" = "Sport-&-Gesundheit").
 */
export function nameKey(input: string): string {
  return normalizeName(input)
    .toLocaleLowerCase('de-DE')
    .replace(/[\s_\-–—]+/gu, ' ')
    .trim();
}

/** Takes the spelling of an existing equal name if there is one. */
export function canonicalName(input: string, existing: Iterable<string>): string {
  const key = nameKey(input);
  for (const name of existing) {
    if (nameKey(name) === key) return name;
  }
  return normalizeName(input);
}

/** Separator of category levels, as in the Python app ("Ausgaben · Wohnen"). */
export const CATEGORY_SEP = ' · ';

/** The category one level up, '' for a top-level one: "Ausgaben · Wohnen" → "Ausgaben". */
export function parentOf(path: string): string {
  const i = path.lastIndexOf(CATEGORY_SEP);
  return i < 0 ? '' : path.slice(0, i);
}

/** A Name below parent ('' = the top level). */
export function joinCategory(parent: string, name: string): string {
  return parent ? parent + CATEGORY_SEP + name : name;
}

/** Each level gets the spelling: "ausgaben ·  Sport  & Gesundheit" → "Ausgaben · Sport & Gesundheit". */
export function normalizeCategory(input: string): string {
  return input
    .split('·')
    .map((p) => normalizeName(p))
    .filter(Boolean)
    .join(CATEGORY_SEP);
}

export function categoryKey(input: string): string {
  return input
    .split('·')
    .map((p) => nameKey(p))
    .filter(Boolean)
    .join(CATEGORY_SEP);
}

/** Takes the spelling of an existing equal category if there is one. */
export function canonicalCategory(input: string, existing: Iterable<string>): string {
  const key = categoryKey(input);
  for (const c of existing) if (categoryKey(c) === key) return c;
  return normalizeCategory(input);
}

/**
 * The spelling the app enforced until 2026-12-08 (log format 1): words joined by hyphens, each word starting upper
 * case, the rest lower case ("kh_salat" → "Kh-Salat", "BVE" → "Bve"). Only the format upgrade uses it, to find the
 * old spelling of a name; never change it.
 */
export function legacyNormalizeCategory(input: string): string {
  const name = (s: string) =>
    s
      .normalize('NFC')
      .split(/[\s_\-–—/]+/u)
      .filter(Boolean)
      .map((w) => w.charAt(0).toLocaleUpperCase('de-DE') + w.slice(1).toLocaleLowerCase('de-DE'))
      .join('-');
  return input
    .split('·')
    .map(name)
    .filter(Boolean)
    .join(CATEGORY_SEP);
}
