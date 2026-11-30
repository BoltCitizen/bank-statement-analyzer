import {
  CMP_OPS,
  FIELD_ALIASES,
  NEGATED,
  REJECTED_ALIASES,
  TEXT_OPS,
  fieldKind,
  type CmpOp,
  type Field,
  type Node,
  type TextOp,
} from './ast';

export class RuleSyntaxError extends Error {
  override name = 'RuleSyntaxError';
}

type Tok = { t: 'str'; v: string } | { t: 'word'; v: string } | { t: '(' } | { t: ')' } | { t: 'cmp'; v: string };

const TOKEN = /"((?:\\.|[^"\\])*)"|([()])|(!=|<=|>=|<>|=|<|>)|(!?[^\s()"=<>!]+)|(\S)/gu;

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  for (const m of src.matchAll(TOKEN)) {
    if (m[1] !== undefined) out.push({ t: 'str', v: m[1].replace(/\\(.)/gu, '$1') });
    else if (m[2]) out.push({ t: m[2] as '(' | ')' });
    else if (m[3]) {
      if (m[3] === '<>') throw new RuleSyntaxError('„<>“ gibt es nicht, „!=“ verwenden.');
      out.push({ t: 'cmp', v: m[3] });
    } else if (m[4]) out.push({ t: 'word', v: m[4] });
    else if (m[5] === '"') throw new RuleSyntaxError('Anführungszeichen nicht geschlossen.');
    else throw new RuleSyntaxError(`Unerwartetes Zeichen „${m[5]}“.`);
  }
  return out;
}

const isWord = (t: Tok | undefined, w?: string): t is { t: 'word'; v: string } =>
  t?.t === 'word' && (w === undefined || t.v === w);
const fieldOf = (t: Tok | undefined): Field | undefined =>
  t?.t === 'word' ? FIELD_ALIASES[t.v.toLowerCase()] : undefined;

class Parser {
  i = 0;
  constructor(readonly toks: Tok[]) {}

  peek(n = 0): Tok | undefined {
    return this.toks[this.i + n];
  }

  /** A text operator starting at offset n: [operator, length in tokens]. */
  textOpAt(n: number): [TextOp, number] | null {
    for (const [words, op] of TEXT_OPS) {
      const parts = words.split(' ');
      if (parts.every((p, k) => isWord(this.peek(n + k)) && (this.peek(n + k) as { v: string }).v.toLowerCase() === p)) {
        return [op, parts.length];
      }
    }
    return null;
  }

  /** Does a new condition start here (field followed by an operator)? Ends an unquoted value. */
  conditionStartsAt(n: number): boolean {
    const f = fieldOf(this.peek(n));
    if (!f) return false;
    const next = this.peek(n + 1);
    if (fieldKind(f) === 'text') {
      if (f === 'f' && isWord(next) && /^!?exists$/i.test(next.v)) return true;
      return this.textOpAt(n + 1) !== null || next?.t === 'str';
    }
    return next?.t === 'cmp';
  }

  /** Sequence on one level: AND, OR or side by side (= AND); mixing AND and OR needs parentheses. */
  expr(): Node {
    const items: Node[] = [this.term()];
    let joint: 'and' | 'or' | null = null;
    for (;;) {
      const t = this.peek();
      if (!t || t.t === ')') break;
      let j: 'and' | 'or' = 'and';
      if (isWord(t, 'AND')) this.i++;
      else if (isWord(t, 'OR')) {
        j = 'or';
        this.i++;
      }
      if (joint && joint !== j) throw new RuleSyntaxError('UND und ODER auf einer Ebene: Klammern setzen.');
      joint = j;
      items.push(this.term());
    }
    return items.length === 1 ? items[0]! : { kind: joint!, items };
  }

  term(): Node {
    const t = this.peek();
    if (!t) throw new RuleSyntaxError('Bedingung fehlt.');
    if (isWord(t, 'NOT')) {
      this.i++;
      return { kind: 'not', item: this.term() };
    }
    if (t.t === '(') {
      this.i++;
      const inner = this.expr();
      if (this.peek()?.t !== ')') throw new RuleSyntaxError('Klammer nicht geschlossen.');
      this.i++;
      return inner;
    }
    return this.condition();
  }

  condition(): Node {
    const t = this.peek();
    if (isWord(t) && REJECTED_ALIASES.has(t.v.toLowerCase())) {
      throw new RuleSyntaxError(`„${t.v}“ gibt es nicht, „f“ verwenden.`);
    }
    const field = fieldOf(t);
    if (!field) throw new RuleSyntaxError(`Feld erwartet statt „${t && 'v' in t ? t.v : t?.t}“.`);
    this.i++;
    const kind = fieldKind(field);
    if (kind === 'text') {
      const next = this.peek();
      if (field === 'f' && isWord(next) && /^!?exists$/i.test(next.v)) {
        this.i++;
        return { kind: 'exists', negate: next.v.startsWith('!') };
      }
      let op: TextOp = 'contains';
      const found = this.textOpAt(0);
      if (found) {
        op = found[0];
        this.i += found[1];
      }
      const values = this.values();
      const conds: Node[] = values.map((value) => ({ kind: 'text', field, op, value }) as Node);
      if (conds.length === 1) return conds[0]!;
      return { kind: NEGATED.has(op) ? 'and' : 'or', items: conds };
    }
    let op: CmpOp = '=';
    const c = this.peek();
    if (c?.t === 'cmp') {
      op = c.v as CmpOp;
      if (!CMP_OPS.includes(op)) throw new RuleSyntaxError(`Vergleich „${c.v}“ gibt es nicht.`);
      this.i++;
    }
    const raw = this.scalar();
    if (kind === 'num') {
      if (/^[-+]?\d+,\d+$/.test(raw)) {
        throw new RuleSyntaxError(`Dezimalpunkt verwenden: ${raw.replace(',', '.')} gemeint?`);
      }
      if (!/^[-+]?\d+(\.\d+)?$/.test(raw)) throw new RuleSyntaxError(`Zahl erwartet statt „${raw}“.`);
      return { kind: 'num', field: field as 'betrag' | 'abs', op, value: Number(raw) };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new RuleSyntaxError(`Datum als JJJJ-MM-TT erwartet statt „${raw}“.`);
    return { kind: 'date', field: 'datum', op, value: raw };
  }

  /** One value, or ("a" OR "b") alternatives. */
  values(): string[] {
    if (this.peek()?.t === '(') {
      this.i++;
      const out = [this.scalar()];
      while (isWord(this.peek(), 'OR')) {
        this.i++;
        out.push(this.scalar());
      }
      if (this.peek()?.t !== ')') throw new RuleSyntaxError('Klammer nach den Werten nicht geschlossen.');
      this.i++;
      return out;
    }
    return [this.scalar()];
  }

  /** A quoted string, or unquoted words up to AND/OR/")" or the next field with operator. */
  scalar(): string {
    const t = this.peek();
    if (t?.t === 'str') {
      this.i++;
      return t.v;
    }
    const words: string[] = [];
    for (;;) {
      const w = this.peek();
      if (!isWord(w) || w.v === 'AND' || w.v === 'OR' || (words.length && this.conditionStartsAt(0))) break;
      words.push(w.v);
      this.i++;
    }
    if (!words.length) throw new RuleSyntaxError('Wert fehlt.');
    return words.join(' ');
  }
}

/** Parses a condition. Input that doesn't start with a field, "(" or NOT means: text contains the whole input. */
export function parseCondition(src: string): Node {
  const trimmed = src.trim();
  if (!trimmed) throw new RuleSyntaxError('Bedingung fehlt.');
  const toks = tokenize(trimmed);
  const first = toks[0];
  const reject = isWord(first) && REJECTED_ALIASES.has(first.v.toLowerCase());
  if (!reject && !fieldOf(first) && first?.t !== '(' && !isWord(first, 'NOT')) {
    return { kind: 'text', field: 'text', op: 'contains', value: trimmed };
  }
  const p = new Parser(toks);
  const node = p.expr();
  if (p.i < toks.length) throw new RuleSyntaxError('Unerwartete „)“.');
  return node;
}

const quote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** Canonical text: full field names, operators spelled out, values quoted (numbers bare). */
export function renderNode(n: Node, top = true): string {
  switch (n.kind) {
    case 'and':
    case 'or': {
      const s = n.items.map((x) => renderNode(x, false)).join(n.kind === 'and' ? ' AND ' : ' OR ');
      return top ? s : `(${s})`;
    }
    case 'not':
      return `NOT ${renderNode(n.item, false)}`;
    case 'text':
      return `${n.field} ${n.op} ${quote(n.value)}`;
    case 'num':
      return `${n.field} ${n.op} ${n.value}`;
    case 'date':
      return `${n.field} ${n.op} ${quote(n.value)}`;
    case 'exists':
      return n.negate ? 'f !exists' : 'f exists';
  }
}

export function normalizeCondition(src: string): string {
  return renderNode(parseCondition(src));
}
