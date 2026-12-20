import type { Node, TextField } from './ast';
import { parseAmount, parseDate, type RawRow } from '../dkb/statement';
import { partRows } from '../transactions';

/** What a rule can look at: the bank row plus the app's own notes. */
export interface RuleInput {
  row: Partial<RawRow>;
  /** Comment shown with the transaction ("cm"). */
  comment?: string;
  /** Follow-up note, or null if there is none ("f"). */
  followUp?: string | null;
}

/** Python's str.casefold for the cases that matter here. */
export function casefold(s: string): string {
  return s.toLowerCase().replace(/ß/g, 'ss').replace(/ẞ/g, 'ss');
}

const LETTER = /\p{L}/u;

/** "contains" only matches where the characters around the match are not letters (digits are fine). */
export function containsWord(hay: string, needle: string): boolean {
  const h = casefold(hay);
  const n = casefold(needle);
  if (!n) return true;
  for (let i = h.indexOf(n); i >= 0; i = h.indexOf(n, i + 1)) {
    const before = h[i - 1];
    const after = h[i + n.length];
    if ((!before || !LETTER.test(before)) && (!after || !LETTER.test(after))) return true;
  }
  return false;
}

function textOf(field: TextField, x: RuleInput): string[] {
  const r = x.row;
  const g = (k: keyof RawRow) => r[k] ?? '';
  switch (field) {
    case 'zahlungspflichtiger':
      return [g('Zahlungspflichtige*r')];
    case 'zahlungsempfaenger':
      return [g('Zahlungsempfänger*in')];
    case 'zahlungspartei':
      return [g('Zahlungspflichtige*r'), g('Zahlungsempfänger*in')];
    case 'verwendungszweck':
      return [g('Verwendungszweck')];
    case 'umsatztyp':
      return [g('Umsatztyp')];
    case 'iban':
      return [g('IBAN')];
    case 'glaeubiger_id':
      return [g('Gläubiger-ID')];
    case 'mandatsreferenz':
      return [g('Mandatsreferenz')];
    case 'kundenreferenz':
      return [g('Kundenreferenz')];
    case 'comment':
      return [x.comment ?? ''];
    case 'f':
      return [x.followUp ?? ''];
    case 'text':
      return [
        [
          g('Zahlungspflichtige*r'),
          g('Zahlungsempfänger*in'),
          g('Verwendungszweck'),
          g('IBAN'),
          g('Gläubiger-ID'),
          g('Mandatsreferenz'),
          g('Kundenreferenz'),
          x.comment ?? '',
        ].join(' '),
      ];
  }
}

function cmp<T extends number | string>(a: T, op: string, b: T): boolean {
  switch (op) {
    case '=':
      return a === b;
    case '!=':
      return a !== b;
    case '<':
      return a < b;
    case '<=':
      return a <= b;
    case '>':
      return a > b;
    default:
      return a >= b;
  }
}

const regexCache = new Map<string, RegExp>();
function regex(src: string): RegExp {
  let r = regexCache.get(src);
  if (!r) {
    r = new RegExp(src, 'iu');
    regexCache.set(src, r);
  }
  return r;
}

/** Whether a condition matches a transaction; never a part of a split one (transactions.ts partRows). */
export function evaluate(n: Node, x: RuleInput): boolean {
  return !partRows.has(x.row) && match(n, x);
}

function match(n: Node, x: RuleInput): boolean {
  switch (n.kind) {
    case 'and':
      return n.items.every((i) => match(i, x));
    case 'or':
      return n.items.some((i) => match(i, x));
    case 'not':
      return !match(n.item, x);
    case 'exists':
      return n.negate ? x.followUp == null : x.followUp != null;
    case 'num': {
      const raw = x.row['Betrag (€)'];
      if (!raw) return false;
      const v = parseAmount(raw) / 100;
      return cmp(n.field === 'abs' ? Math.abs(v) : v, n.op, n.value);
    }
    case 'date': {
      const raw = x.row['Buchungsdatum'];
      if (!raw) return false;
      return cmp(parseDate(raw), n.op, n.value);
    }
    case 'text': {
      const values = textOf(n.field, x);
      const one = (v: string): boolean => {
        switch (n.op) {
          case 'is':
            return casefold(v) === casefold(n.value);
          case 'isnt':
            return casefold(v) !== casefold(n.value);
          case 'contains':
            return containsWord(v, n.value);
          case 'doesnt contain':
            return !containsWord(v, n.value);
          case 'begins with':
            return casefold(v).startsWith(casefold(n.value));
          case 'ends with':
            return casefold(v).endsWith(casefold(n.value));
          case 'regex':
            return regex(n.value).test(v);
          case 'doesnt regex':
            return !regex(n.value).test(v);
        }
      };
      // A pseudo field over two columns (zahlungspartei) matches if either does; negated ops need both.
      return n.op === 'isnt' || n.op === 'doesnt contain' || n.op === 'doesnt regex' ? values.every(one) : values.some(one);
    }
  }
}
