/**
 * The rule editor's chip line: conditions as chips, UND / ODER / NICHT and
 * brackets as words. Converts to and from the rule language (canonical text),
 * and says per token what is still open (grey) or wrong (red).
 */
import { showDate } from '../format';
import { NEGATED, fieldKind, type CmpOp, type Field, type Node, type TextOp } from './ast';
import { RuleSyntaxError, parseCondition, renderNode } from './parse';
import { counterparty, type Transaction } from '../transactions';

export type CondOp = TextOp | CmpOp | 'exists' | '!exists';

export interface Cond {
  field: Field;
  op: CondOp;
  /** Text values (one is enough to match: "X, Y oder Z"); one number or date as typed. */
  values: string[];
}

export type Token = { t: 'cond'; c: Cond } | { t: 'and' } | { t: 'or' } | { t: 'not' } | { t: '(' } | { t: ')' };

export const FIELD_LABELS: Record<Field, string> = {
  verwendungszweck: 'Verwendungszweck',
  zahlungspartei: 'Partei',
  zahlungsempfaenger: 'Empfänger*in',
  zahlungspflichtiger: 'Zahlungspflichtige*r',
  betrag: 'Betrag',
  abs: 'Betrag absolut',
  datum: 'Datum',
  umsatztyp: 'Umsatztyp',
  iban: 'IBAN',
  glaeubiger_id: 'Gläubiger-ID',
  mandatsreferenz: 'Mandatsreferenz',
  kundenreferenz: 'Kundenreferenz',
  comment: 'Notiz',
  f: 'Nachverfolgung',
  text: 'Text',
};

/** Fields in the order the suggestions offer them. */
export const FIELDS = Object.keys(FIELD_LABELS) as Field[];

export const TEXT_OP_LABELS: [TextOp, string][] = [
  ['contains', 'enthält'],
  ['doesnt contain', 'enthält nicht'],
  ['is', 'ist'],
  ['isnt', 'ist nicht'],
  ['begins with', 'beginnt mit'],
  ['ends with', 'endet mit'],
  ['regex', 'passt zu Muster'],
  ['doesnt regex', 'passt nicht zu Muster'],
];
export const CMP_OP_LABELS: [CmpOp, string][] = [
  ['=', '='],
  ['!=', '≠'],
  ['<', '<'],
  ['<=', '≤'],
  ['>', '>'],
  ['>=', '≥'],
];
export const EXISTS_OP_LABELS: [CondOp, string][] = [
  ['exists', 'vorhanden'],
  ['!exists', 'nicht vorhanden'],
];

export const WORD_LABELS = { and: 'UND', or: 'ODER', not: 'NICHT', '(': '(', ')': ')' } as const;

export function opsFor(field: Field): [CondOp, string][] {
  if (field === 'f') return [...EXISTS_OP_LABELS, ...TEXT_OP_LABELS];
  return fieldKind(field) === 'text' ? TEXT_OP_LABELS : CMP_OP_LABELS;
}

export function opLabel(op: CondOp): string {
  return [...TEXT_OP_LABELS, ...CMP_OP_LABELS, ...EXISTS_OP_LABELS].find(([o]) => o === op)?.[1] ?? op;
}

export function newCond(field: Field, value?: string): Cond {
  const kind = fieldKind(field);
  return { field, op: kind === 'text' ? 'contains' : field === 'datum' ? '>=' : '=', values: value ? [value] : [] };
}

/** Amount as the user types it ("-2.200,20", "-2200.20", "15") → number, or null. */
export function parseAmountInput(s: string): number | null {
  const t = s.trim().replace(/\s|€/g, '').replace('−', '-');
  if (!t) return null;
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return /^[-+]?\d+(\.\d+)?$/.test(norm) ? Number(norm) : null;
}

/** What is still missing or wrong in one condition, or null if it is complete. */
export function condProblem(c: Cond): { state: 'open' | 'bad'; message: string } | null {
  if (c.op === 'exists' || c.op === '!exists') return null;
  const vals = c.values.filter((v) => v !== '');
  if (!vals.length) return { state: 'open', message: `${FIELD_LABELS[c.field]}: Wert fehlt.` };
  const kind = fieldKind(c.field);
  if (kind === 'num' && parseAmountInput(vals[0]!) === null) return { state: 'bad', message: `${FIELD_LABELS[c.field]}: „${vals[0]}“ ist kein Betrag.` };
  if (kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(vals[0]!)) return { state: 'bad', message: 'Datum: kein gültiges Datum.' };
  if (c.op === 'regex' || c.op === 'doesnt regex') {
    for (const v of vals) {
      try {
        new RegExp(v, 'iu');
      } catch {
        return { state: 'bad', message: `Muster „${v}“ ist ungültig.` };
      }
    }
  }
  return null;
}

const quote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

function condText(c: Cond): string {
  if (c.op === 'exists') return 'f exists';
  if (c.op === '!exists') return 'f !exists';
  const vals = c.values.filter((v) => v !== '');
  const kind = fieldKind(c.field);
  if (kind === 'num') return `${c.field} ${c.op} ${parseAmountInput(vals[0]!)}`;
  if (kind === 'date') return `${c.field} ${c.op} ${quote(vals[0]!)}`;
  const v = vals.length === 1 ? quote(vals[0]!) : `(${vals.map(quote).join(' OR ')})`;
  return `${c.field} ${c.op} ${v}`;
}

export interface Check {
  /** Per token: ok, open (grey, not finished) or bad (red). */
  states: ('ok' | 'open' | 'bad')[];
  /** First thing to fix, for the message next to "Speichern". */
  message: string | null;
  /** Canonical condition when everything is fine. */
  when: string | null;
}

/** Checks the line like the parser would, but says which token is the problem. */
export function check(tokens: Token[]): Check {
  const states: Check['states'] = tokens.map(() => 'ok');
  let firstBad: string | null = null;
  let firstOpen: string | null = null;
  const flag = (i: number, s: 'open' | 'bad', m: string) => {
    if (s === 'bad') {
      states[i] = 'bad';
      firstBad ??= m;
    } else {
      if (states[i] === 'ok') states[i] = 'open';
      firstOpen ??= m;
    }
  };
  if (!tokens.length) return { states, message: 'Bedingung fehlt.', when: null };
  let expectOperand = true;
  const levels: { joint: 'and' | 'or' | null; open: number }[] = [{ joint: null, open: -1 }];
  tokens.forEach((tok, i) => {
    const level = levels[levels.length - 1]!;
    if (expectOperand) {
      if (tok.t === 'cond') {
        const p = condProblem(tok.c);
        if (p) flag(i, p.state, p.message);
        expectOperand = false;
      } else if (tok.t === 'not') {
        // stays expecting an operand
      } else if (tok.t === '(') {
        levels.push({ joint: null, open: i });
      } else {
        flag(i, 'bad', `Vor „${WORD_LABELS[tok.t]}“ fehlt eine Bedingung.`);
        if (tok.t === ')' && levels.length > 1) {
          levels.pop();
          expectOperand = false;
        }
      }
      return;
    }
    if (tok.t === 'and' || tok.t === 'or') {
      if (level.joint && level.joint !== tok.t) flag(i, 'bad', 'UND und ODER auf einer Ebene: Klammern setzen.');
      else level.joint = tok.t;
      expectOperand = true;
    } else if (tok.t === ')') {
      if (levels.length === 1) flag(i, 'bad', 'Zu dieser „)“ fehlt die „(“.');
      else levels.pop();
    } else {
      flag(i, 'bad', `Vor „${tok.t === 'cond' ? FIELD_LABELS[tok.c.field] : WORD_LABELS[tok.t]}“ fehlt UND oder ODER.`);
      if (tok.t === 'cond') {
        const p = condProblem(tok.c);
        if (p) flag(i, p.state, p.message);
      } else if (tok.t === '(') {
        levels.push({ joint: null, open: i });
        expectOperand = true;
      } else expectOperand = true;
    }
  });
  if (expectOperand) flag(tokens.length - 1, 'open', 'Am Ende fehlt eine Bedingung.');
  for (const l of levels.slice(1)) flag(l.open, 'open', 'Klammer nicht geschlossen.');
  const message = firstBad ?? firstOpen;
  if (message) return { states, message, when: null };
  try {
    const text = tokens.map((t) => (t.t === 'cond' ? condText(t.c) : { and: 'AND', or: 'OR', not: 'NOT', '(': '(', ')': ')' }[t.t])).join(' ');
    return { states, message: null, when: renderNode(parseCondition(text)) };
  } catch (e) {
    return { states, message: e instanceof RuleSyntaxError ? e.message : String(e), when: null };
  }
}

/** A stored condition as chip tokens (alternatives of one field become one chip). */
export function toTokens(when: string): Token[] {
  return fromNode(parseCondition(when), true);
}

function asCond(n: Node): Cond | null {
  switch (n.kind) {
    case 'text':
      return { field: n.field, op: n.op, values: [n.value] };
    case 'num':
      return { field: n.field, op: n.op, values: [String(n.value).replace('.', ',')] };
    case 'date':
      return { field: n.field, op: n.op, values: [n.value] };
    case 'exists':
      return { field: 'f', op: n.negate ? '!exists' : 'exists', values: [] };
    case 'and':
    case 'or': {
      // v contains ("a" OR "b") → or; with a negated operator → and.
      const first = n.items[0];
      if (first?.kind !== 'text') return null;
      const same = n.items.every((x) => x.kind === 'text' && x.field === first.field && x.op === first.op);
      if (!same || NEGATED.has(first.op) !== (n.kind === 'and')) return null;
      return { field: first.field, op: first.op, values: n.items.map((x) => (x as { value: string }).value) };
    }
    default:
      return null;
  }
}

function fromNode(n: Node, top: boolean): Token[] {
  const c = asCond(n);
  if (c) return [{ t: 'cond', c }];
  if (n.kind === 'not') return [{ t: 'not' }, ...fromNode(n.item, false)];
  if (n.kind === 'and' || n.kind === 'or') {
    const out: Token[] = [];
    n.items.forEach((x, i) => {
      if (i) out.push({ t: n.kind as 'and' | 'or' });
      out.push(...fromNode(x, false));
    });
    return top ? out : [{ t: '(' }, ...out, { t: ')' }];
  }
  return [];
}

/** A piece of a readable condition; values are what a condition looks for (shown highlighted). */
export interface LabelPart {
  text: string;
  value?: boolean;
}

/**
 * Readable parts of a chip: field and comparison, then the values. Texts are quoted
 * (Vincent, 2026-12-07): Verwendungszweck enthält "Miete", "Nebenkosten" oder "Strom".
 */
export function condParts(c: Cond): LabelPart[] {
  const head = `${FIELD_LABELS[c.field]} ${opLabel(c.op)}`;
  if (c.op === 'exists' || c.op === '!exists') return [{ text: head }];
  const vals = c.values.filter((v) => v !== '');
  if (!vals.length) return [{ text: `${head} …` }];
  const kind = fieldKind(c.field);
  const show = (v: string) => (kind === 'text' ? `"${v}"` : kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? showDate(v) : v);
  const parts: LabelPart[] = [{ text: `${head} ` }];
  vals.forEach((v, i) => {
    if (i) parts.push({ text: i === vals.length - 1 ? ' oder ' : ', ' });
    parts.push({ text: show(v), value: true });
  });
  return parts;
}

/** Readable text of a chip (see condParts). */
export function condLabel(c: Cond): string {
  return condParts(c)
    .map((p) => p.text)
    .join('');
}

const NAME_OPS: CondOp[] = ['is', 'contains', 'begins with', 'ends with'];

/** What a condition on this field looks for (first one, not negated); null without one. */
function lookedFor(tokens: Token[], field: Field): string | null {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.t !== 'cond' || tokens[i - 1]?.t === 'not') continue;
    if (t.c.field !== field || !NAME_OPS.includes(t.c.op)) continue;
    const vals = t.c.values.map((v) => v.trim()).filter(Boolean);
    if (vals.length) return vals.join(' / ');
  }
  return null;
}

/**
 * The Name a new rule suggests: the other party, never the account holder (Vincent, 2026-12-07: on an expense the
 * Zahlungspflichtige*r is "us"). In this order: what a "Partei" condition looks for; the Name (other party) all the
 * rule's transactions share; for expenses only, what an Empfänger*in condition looks for, for income only, a
 * Zahlungspflichtige*r one (Empfänger*in ist "Søstrene Grene" → "Søstrene Grene"). Null without one of these.
 * txs: the transactions the rule was made from (else the ones it matches).
 */
export function suggestedName(tokens: Token[], txs: Pick<Transaction, 'amountCents' | 'payer' | 'payee' | 'purpose'>[]): string | null {
  // A Partei condition can look for the account holder too (it matches either side): that is never the Name (Vincent, 2026-12-08).
  const own = new Set(txs.map((t) => (t.amountCents < 0 ? t.payer : t.payee).trim().toLocaleLowerCase('de')).filter(Boolean));
  const party = lookedFor(tokens, 'zahlungspartei');
  if (party && !party.split(' / ').some((v) => own.has(v.toLocaleLowerCase('de')))) return party;
  if (!txs.length) return null;
  // The same Name in any case ("Landlord", "LANDLORD"): as the first one writes it.
  const names = new Set(txs.map((t) => counterparty(t).trim().toLocaleLowerCase('de')));
  if (names.size === 1 && [...names][0]) return counterparty(txs[0]!).trim();
  if (txs.every((t) => t.amountCents < 0)) return lookedFor(tokens, 'zahlungsempfaenger');
  if (txs.every((t) => t.amountCents > 0)) return lookedFor(tokens, 'zahlungspflichtiger');
  return null;
}

/** Fields whose values read as a name; a rule without other hint takes the first one as its Name. */
const NAMING_FIELDS: ReadonlySet<Field> = new Set(['zahlungspartei', 'zahlungsempfaenger', 'zahlungspflichtiger', 'verwendungszweck', 'text']);

/**
 * The one Name suggestion for every rule (Vincent, 2026-12-11: a new rule from transactions with different parties got
 * none, while "Vorschlagen" in a saved rule's editor had one): suggestedName from the rule's transactions; else, for a
 * new rule from a group, the group's Kriterium (kriterium); else what its first condition on a party, the
 * Verwendungszweck or the whole text looks for, never the account holder. "Namen vorschlagen" and "Vorschlagen" for a
 * saved rule (Vincent, 2026-12-08: rules without a Name, e.g. from the Python app) use the transactions it matches; a
 * new rule the ones it was made from, else the ones it matches. Null without one; an unreadable condition has none.
 */
export function ruleNameSuggestion(when: string | Token[], txs: Pick<Transaction, 'amountCents' | 'payer' | 'payee' | 'purpose'>[], kriterium?: string): string | null {
  let tokens: Token[];
  if (typeof when !== 'string') tokens = when;
  else {
    try {
      tokens = toTokens(when);
    } catch {
      return null;
    }
  }
  const name = suggestedName(tokens, txs) ?? (kriterium?.trim() || null);
  if (name) return name;
  const own = new Set(txs.map((t) => (t.amountCents < 0 ? t.payer : t.payee).trim().toLocaleLowerCase('de')).filter(Boolean));
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.t !== 'cond' || tokens[i - 1]?.t === 'not' || !NAMING_FIELDS.has(t.c.field) || !NAME_OPS.includes(t.c.op)) continue;
    const vals = t.c.values.map((v) => v.trim()).filter(Boolean);
    if (vals.length && !vals.some((v) => own.has(v.toLocaleLowerCase('de')))) return vals.join(' / ');
  }
  return null;
}

/** Only the value(s) of a condition's first part, e.g. the group's Kriterium as a rule's Name: "eutin" (Vincent, 2026-12-07). */
export function firstValue(when: string): string {
  let tokens: Token[];
  try {
    tokens = toTokens(when);
  } catch {
    return '';
  }
  const c = tokens.find((t): t is Extract<Token, { t: 'cond' }> => t.t === 'cond')?.c;
  return c ? c.values.map((v) => v.trim()).filter(Boolean).join(' / ') : '';
}

/** The whole condition as readable parts, for lists and the group's Kriterium. */
export function whenParts(when: string): LabelPart[] {
  let tokens: Token[];
  try {
    tokens = toTokens(when);
  } catch {
    return [{ text: when }];
  }
  const out: LabelPart[] = [];
  const add = (p: LabelPart) => {
    const last = out.at(-1);
    if (last && !last.value && !p.value) last.text += p.text;
    else out.push({ ...p });
  };
  tokens.forEach((t, i) => {
    if (i && t.t !== ')' && tokens[i - 1]!.t !== '(') add({ text: ' ' });
    if (t.t === 'cond') condParts(t.c).forEach(add);
    else add({ text: WORD_LABELS[t.t] });
  });
  return out;
}

/** The whole condition as readable text. */
export function whenLabel(when: string): string {
  return whenParts(when)
    .map((p) => p.text)
    .join('');
}

/** Letters in order, gaps allowed ("vwz" finds "Verwendungszweck"). */
export function fuzzy(hay: string, needle: string): boolean {
  const h = hay.toLocaleLowerCase('de-DE');
  let i = 0;
  for (const ch of needle.toLocaleLowerCase('de-DE')) {
    i = h.indexOf(ch, i);
    if (i < 0) return false;
    i++;
  }
  return true;
}

export type Suggestion = { label: string; tokens: Token[]; /** Open the new chip for its value. */ edit: boolean };

/** What fits at the cursor for the typed text. */
export function suggest(typed: string, expectOperand: boolean): Suggestion[] {
  const q = typed.trim();
  const out: Suggestion[] = [];
  const words: [Token['t'], string][] = expectOperand
    ? [['not', 'NICHT'], ['(', '(']]
    : [['and', 'UND'], ['or', 'ODER'], [')', ')']];
  const qWord = q.toLocaleUpperCase('de-DE');
  for (const [t, label] of words) {
    if (!q || label.startsWith(qWord) || (t === 'and' && qWord === '&') || (t === 'or' && qWord === '|')) {
      out.push({ label, tokens: [{ t } as Token], edit: false });
    }
  }
  if (!expectOperand && !q) return out;
  // Fields that match the typed letters: a new chip, opened for its value.
  const fields = FIELDS.filter((f) => !q || fuzzy(FIELD_LABELS[f], q));
  for (const f of fields) out.push({ label: `${FIELD_LABELS[f]} …`, tokens: [{ t: 'cond', c: newCond(f) }], edit: true });
  // Typed text that is no field: the value for the usual text fields.
  if (q && !/^[()]$/.test(q)) {
    const amount = parseAmountInput(q);
    if (amount !== null) out.push({ label: `Betrag = ${q}`, tokens: [{ t: 'cond', c: { field: 'betrag', op: '=', values: [q] } }], edit: false });
    for (const f of ['verwendungszweck', 'zahlungspartei', 'text'] as Field[]) {
      out.push({ label: condLabel(newCond(f, q)), tokens: [{ t: 'cond', c: newCond(f, q) }], edit: false });
    }
  }
  return out;
}

/** Whether the token before position i ends an operand (so UND/ODER fit next). */
export function expectsOperandAt(tokens: Token[], i: number): boolean {
  const prev = tokens[i - 1];
  return !prev || prev.t === 'and' || prev.t === 'or' || prev.t === 'not' || prev.t === '(';
}
