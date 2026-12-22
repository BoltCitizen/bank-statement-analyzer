/** What src/ui/DateField.svelte does with typed text. Free of the DOM. */

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * A date that doesn't exist becomes the nearest one that does (Vincent, 2026-12-22: "still korrigiert, sobald man
 * erkennen kann, dass das Datum falsch ist"): 31.04. → 30.04., 29.02.2025 → 28.02.2025, 32. → 31., month 13 → 12.
 * While typing (final false) only what no further character could make right: "31.1" may still become 31.10., "29.02."
 * waits for its year, a lone 0 for its second digit. The text keeps its length, so the cursor can stay where it is.
 */
export function correctDate(text: string, final = false): string {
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

/** ISO date; "" for empty, null when it is no date. Two-digit years are 20xx. */
export function parseTyped(text: string): string | null {
  const s = text.trim();
  if (!s) return '';
  const m = /^(\d{1,2})[.,/-](\d{1,2})[.,/-](\d{2}|\d{4})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{2}|\d{4})$/.exec(s);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3]!.length === 2 ? `20${m[3]}` : m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}
