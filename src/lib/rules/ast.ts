/** Rule language of the Python app (rules.toml "when"), ported unchanged so migrated rules mean the same. */

export type TextField =
  | 'zahlungspflichtiger'
  | 'zahlungsempfaenger'
  | 'zahlungspartei'
  | 'verwendungszweck'
  | 'umsatztyp'
  | 'iban'
  | 'glaeubiger_id'
  | 'mandatsreferenz'
  | 'kundenreferenz'
  | 'comment'
  | 'f'
  | 'text';
export type NumField = 'betrag' | 'abs';
export type DateField = 'datum';
export type Field = TextField | NumField | DateField;

export type TextOp = 'is' | 'isnt' | 'contains' | 'doesnt contain' | 'begins with' | 'ends with' | 'regex' | 'doesnt regex';
export type CmpOp = '=' | '!=' | '<' | '<=' | '>' | '>=';

export type Node =
  | { kind: 'and' | 'or'; items: Node[] }
  | { kind: 'not'; item: Node }
  | { kind: 'text'; field: TextField; op: TextOp; value: string }
  | { kind: 'num'; field: NumField; op: CmpOp; value: number }
  | { kind: 'date'; field: DateField; op: CmpOp; value: string }
  | { kind: 'exists'; negate: boolean };

export const NEGATED: ReadonlySet<TextOp> = new Set(['isnt', 'doesnt contain', 'doesnt regex']);

/** Aliases → field (case-insensitive). The full names are aliases of themselves. */
export const FIELD_ALIASES: Record<string, Field> = {
  zp: 'zahlungspflichtiger',
  zahlungspflichtiger: 'zahlungspflichtiger',
  ze: 'zahlungsempfaenger',
  zahlungsempfaenger: 'zahlungsempfaenger',
  p: 'zahlungspartei',
  zahlungspartei: 'zahlungspartei',
  v: 'verwendungszweck',
  verwendungszweck: 'verwendungszweck',
  u: 'umsatztyp',
  umsatztyp: 'umsatztyp',
  i: 'iban',
  iban: 'iban',
  gid: 'glaeubiger_id',
  glaeubiger_id: 'glaeubiger_id',
  mref: 'mandatsreferenz',
  mandatsreferenz: 'mandatsreferenz',
  kref: 'kundenreferenz',
  kundenreferenz: 'kundenreferenz',
  cm: 'comment',
  comment: 'comment',
  f: 'f',
  t: 'text',
  text: 'text',
  b: 'betrag',
  betrag: 'betrag',
  abs: 'abs',
  abs_betrag: 'abs',
  d: 'datum',
  datum: 'datum',
};

/** Rejected on purpose, as in the Python app. */
export const REJECTED_ALIASES = new Set(['fu', 'follow_up']);

export const TEXT_OPS: [string, TextOp][] = [
  // longest first, so "is not" wins over "is"
  ['does not contain', 'doesnt contain'],
  ['doesnt contain', 'doesnt contain'],
  ['doesnt regex', 'doesnt regex'],
  ['not regex', 'doesnt regex'],
  ['begins with', 'begins with'],
  ['ends with', 'ends with'],
  ['is not', 'isnt'],
  ['contains', 'contains'],
  ['isnt', 'isnt'],
  ['isn', 'isnt'],
  ['dnc', 'doesnt contain'],
  ['nrgx', 'doesnt regex'],
  ['regex', 'regex'],
  ['rgx', 'regex'],
  ['bw', 'begins with'],
  ['ew', 'ends with'],
  ['is', 'is'],
  ['c', 'contains'],
];

export const CMP_OPS: CmpOp[] = ['=', '!=', '<', '<=', '>', '>='];

export function fieldKind(f: Field): 'text' | 'num' | 'date' {
  return f === 'betrag' || f === 'abs' ? 'num' : f === 'datum' ? 'date' : 'text';
}
