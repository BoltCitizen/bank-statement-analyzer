/** What src/ui/DateField.svelte does with typed text. Free of the DOM. */

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * A date that doesn't exist becomes the nearest one that does (Vincent, 2026-12-22: "still korrigiert, sobald man
 * erkennen kann, dass das Datum falsch ist"): 31.04. → 30.04., 29.02.2025 → 28.02.2025, 32. → 31., month 13 → 12.
 * While typing (final false) only what no further character could make right: "31.1" may still become 31.10., "29.02."
 * waits for its year, a lone 0 for its second digit. The text keeps its length, so the cursor can stay where it is.
 * A year typed first ("2026-04-31") is read so in either format. yearFirst: the format is JJJJ-MM-TT, so digits alone and
 * two digits before a hyphen are a year too; only dots, commas and slashes still start with the day.
 */
export function correctDate(text: string, final = false, yearFirst = false): string {
  const first = /^(\s*)(\d{4})([.,/-])(\d{1,2})(?:([.,/-])(\d{0,2}))?(\s*)$/.exec(text) ?? (yearFirst ? /^(\s*)(\d{4})()(\d{2})()(\d{0,2})(\s*)$/.exec(text) : null);
  if (first) return correctYearFirst(first, final);
  if (yearFirst && !/^\s*\d{1,2}[.,/]/.test(text)) return text;
  const m = /^(\s*)(\d{1,2})(?:([.,/-])(?:(\d{1,2})(?:([.,/-])(\d*))?)?)?(\s*)$/.exec(text);
  const plain = m ? null : /^(\s*)(\d{2})()(\d{1,2})()(\d*)(\s*)$/.exec(text);
  const p = m ?? plain;
  if (!p) return text;
  const [lead, d, sep1 = '', mo = '', sep2 = '', y = '', tail] = [p[1]!, p[2]!, p[3], p[4], p[5], p[6], p[7]!];
  const width = (n: number, like: string) => String(n).padStart(like.length, '0');
  const zeroOk = (s: string) => s.length < 2 && !final;

  let month = Number(mo);
  if (month > 12) month = 12;
  if (month === 0 && mo && !zeroOk(mo)) month = 1;
  // One digit: 2 to 9 can't grow into a month, 1 only counts once something follows it.
  const monthKnown = month > 0 && (mo.length === 2 || (!!sep1 && (month > 1 || !!sep2 || final)));
  const year = y.length === 4 ? Number(y) : final && y.length === 2 ? 2000 + Number(y) : null;
  const most = monthKnown ? daysIn(year ?? 2000, month) : 31; // 2000: a leap year, so 29.02. waits for the year

  let day = Math.min(Number(d), most);
  if (day === 0 && !zeroOk(d)) day = 1;
  return lead + width(day, d) + sep1 + (mo && width(month, mo)) + sep2 + y + tail;
}

/** The same for a year typed first: its parts are start, year, separator, month, separator, day and end. */
function correctYearFirst(p: RegExpExecArray, final: boolean): string {
  const [lead, y, sep1, mo, sep2 = '', d = '', tail] = [p[1]!, p[2]!, p[3]!, p[4]!, p[5], p[6], p[7]!];
  // A lone 0 waits for its second digit, unless something follows it.
  const fix = (s: string, most: number, done: boolean) => (!s || (Number(s) === 0 && s.length < 2 && !done) ? s : String(Math.min(Math.max(Number(s), 1), most)).padStart(s.length, '0'));
  const month = fix(mo, 12, final || !!sep2);
  return lead + y + sep1 + month + sep2 + fix(d, daysIn(Number(y), Number(month)), final) + tail;
}

/** Whether a date is typed in full, so that it can be taken while still typing: its year has four digits, and a day at the end two. */
export function isWhole(text: string): boolean {
  return /^\d{8}$|^\d{1,2}\D\d{1,2}\D\d{4}$|^\d{4}\D\d{1,2}\D\d{2}$/.test(text.trim());
}

/** ISO date; "" for empty, null when it is no date. Two-digit years are 20xx. */
export function parseTyped(text: string, yearFirst = false): string | null {
  const s = text.trim();
  if (!s) return '';
  const byYear = /^(\d{4})[.,/-](\d{1,2})[.,/-](\d{1,2})$/.exec(s) ?? (yearFirst ? (/^(\d{2})-(\d{1,2})-(\d{1,2})$/.exec(s) ?? /^(\d{4}|\d{2})(\d{2})(\d{2})$/.exec(s)) : null);
  const byDay = byYear ? null : (/^(\d{1,2})[.,/-](\d{1,2})[.,/-](\d{2}|\d{4})$/.exec(s) ?? (yearFirst ? null : /^(\d{2})(\d{2})(\d{2}|\d{4})$/.exec(s)));
  const m = byYear ? [byYear[3]!, byYear[2]!, byYear[1]!] : byDay && [byDay[1]!, byDay[2]!, byDay[3]!];
  if (!m) return null;
  const [d, mo, y] = [Number(m[0]), Number(m[1]), Number(m[2]!.length === 2 ? `20${m[2]}` : m[2])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}
