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

/**
 * Separator of category levels: "Ausgaben › Wohnen" (Vincent, 2026-12-16: the "·" looked too much like a dot, and he
 * wants dots in names; his choice "›", Material's breadcrumb). Since log format 4 it is stored too; "›" can't be in a Name.
 */
export const CATEGORY_SEP = ' › ';

/** The separator until log format 3 and in the Python app's files ("Ausgaben · Wohnen"). Only for reading those. */
export const LEGACY_SEP = ' · ';

/** The category one level up, '' for a top-level one: "Ausgaben › Wohnen" → "Ausgaben". */
export function parentOf(path: string): string {
  const i = path.lastIndexOf(CATEGORY_SEP);
  return i < 0 ? '' : path.slice(0, i);
}

/** A Name below parent ('' = the top level). */
export function joinCategory(parent: string, name: string): string {
  return parent ? parent + CATEGORY_SEP + name : name;
}

/** Each level gets the spelling: "ausgaben ›  Sport  & Gesundheit" → "Ausgaben › Sport & Gesundheit". */
export function normalizeCategory(input: string): string {
  return input
    .split('›')
    .map((p) => normalizeName(p))
    .filter(Boolean)
    .join(CATEGORY_SEP);
}

/** A category as the Python app wrote it ("Ausgaben · Wohnen"), in this app's spelling ("Ausgaben › Wohnen"). */
export function pythonCategory(input: string): string {
  return normalizeCategory(fromLegacy(input));
}

/**
 * A category of a line older than format 4: its levels were split by "·", which can't be in a Name until then;
 * a "›" inside an old Name (possible, never blocked) becomes "-" so it can't split it.
 */
export function fromLegacy(category: string): string {
  return category
    .split('·')
    .map((p) => p.replaceAll('›', '-').trim())
    .filter(Boolean)
    .join(CATEGORY_SEP);
}

/** Each level gets the spelling, levels split by "·" (formats 1 to 3; only the format upgrade uses it). */
export function normalizeLegacyCategory(input: string): string {
  return input
    .split('·')
    .map((p) => normalizeName(p))
    .filter(Boolean)
    .join(LEGACY_SEP);
}

export function categoryKey(input: string): string {
  return input
    .split('›')
    .map((p) => nameKey(p))
    .filter(Boolean)
    .join(CATEGORY_SEP);
}

/**
 * Takes the spelling of an existing equal category if there is one, level by level: a new sub-category below an
 * existing level keeps that level's spelling ("ausgaben › kfz › Tanken" beside "Ausgaben › KFZ" → "Ausgaben › KFZ ›
 * Tanken"), so one level never stands in two spellings (log/spelling.ts).
 */
export function canonicalCategory(input: string, existing: Iterable<string>): string {
  const key = categoryKey(input);
  const spelled = new Map<string, string>();
  for (const c of existing) {
    if (categoryKey(c) === key) return c;
    const parts = c.split(CATEGORY_SEP);
    for (let i = 1; i <= parts.length; i++) {
      const k = categoryKey(parts.slice(0, i).join(CATEGORY_SEP));
      if (!spelled.has(k)) spelled.set(k, parts[i - 1]!);
    }
  }
  const parts = normalizeCategory(input).split(CATEGORY_SEP);
  return parts.map((p, i) => spelled.get(categoryKey(parts.slice(0, i + 1).join(CATEGORY_SEP))) ?? p).join(CATEGORY_SEP);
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
    .join(LEGACY_SEP);
}
