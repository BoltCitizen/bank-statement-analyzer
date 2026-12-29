import type { TxState } from '../log/merge';
import { categoryKey } from '../names';
import type { Transaction } from '../transactions';
import type { Node } from './ast';
import { effectiveCategories, type CompiledRule, type Effective } from './apply';
import { FIELD_LABELS } from './chips';
import { casefold, evaluate, type RuleInput } from './evaluate';
import { parseCondition, renderNode } from './parse';

/**
 * "Bereinigen" for rules (Vincent, 2026-12-09): the app finds rules that do nothing, rules another one makes
 * superfluous, and rules that could become one. Nothing is removed by itself (App-Präferenzen): the findings are
 * listed, and only "Löschen" or "Zusammenführen" changes something, each one step for "Rückgängig".
 *
 * The checks, in the order the list shows them:
 * - none: the condition matches no transaction ("Trifft nichts").
 * - shadowed: it matches, but earlier rules or manual categories take every match ("Entscheidet nichts"); not when
 *   manual ones of its own category would be its own without their manual choice ("Manuell wie Regel" lists them).
 * - redundant: without it, every transaction it decides gets the same category from later rules ("Überflüssig").
 * - exception: as redundant, but a later rule would give some of them another category ("Ausnahme").
 * - nearly: same category, the conditions differ in one part only, e.g. the IBAN ("Fast gleich").
 * - similar: Name or searched texts share a rare word, one begins like the other (Budni, Budnikowski) or they differ
 *   by a letter or two ("Ähnlich"); with different categories they are listed apart ("Ähnlich, aber andere Kategorie").
 */
export type CheckKey = 'none' | 'shadowed' | 'redundant' | 'exception' | 'nearly' | 'similar' | 'similarOther';

/**
 * `by`: where the finding is about its first rule only, the line over the others, saying what they do to it (Vincent,
 * 2026-12-29: "sind alle angezeigten Regeln überflüssig oder ist immer die erste oder die zweite …?"). Without it the
 * rules of a finding are equals, and none of them is the one to delete.
 */
export const CHECKS: { key: CheckKey; label: string; by?: string }[] = [
  { key: 'none', label: 'Trifft nichts' },
  { key: 'shadowed', label: 'Entscheidet nichts', by: 'Entschieden von' },
  { key: 'redundant', label: 'Überflüssig', by: 'Abgedeckt von' },
  { key: 'exception', label: 'Ausnahme', by: 'Sonst entschieden von' },
  { key: 'nearly', label: 'Fast gleich' },
  { key: 'similar', label: 'Ähnlich' },
  { key: 'similarOther', label: 'Ähnlich, aber andere Kategorie' },
];

/** The parts of a rule a finding compares (the rule table's columns). */
export type Aspect = 'name' | 'when' | 'category' | 'note' | 'followUp';

export interface Finding {
  check: CheckKey;
  /** The rules of the finding, the found one first, then those it is compared with (in their order). */
  rules: string[];
  /** Per rule: what differs from the first rule of the finding (or, for "Fast gleich", from the others). */
  marks: Map<string, Set<Aspect>>;
  /** Per rule: the top-level parts of its condition (the parts joined by UND) that differ. */
  parts: Map<string, Set<number>>;
}

type Notes = { comments?: Map<string, string>; followUps?: Map<string, string> };

export interface CleanupInput {
  transactions: Transaction[];
  manual: Map<string, TxState>;
  rules: CompiledRule[];
  notes?: Notes;
  /** The categories now, if already known. */
  effective?: Map<string, Effective>;
}

/** The parts of a condition that UND joins at its top. */
export function partsOf(node: Node): Node[] {
  return node.kind === 'and' ? node.items : [node];
}

const partKey = (n: Node) => renderNode(n);
const sameCategory = (a: string, b: string) => categoryKey(a) === categoryKey(b);

function inputs(txs: Transaction[], notes: Notes): RuleInput[] {
  return txs.map((t) => ({ row: t.row, comment: notes.comments?.get(t.id), followUp: notes.followUps?.get(t.id) ?? null }));
}

/** Every finding, in the order of CHECKS, each check's findings by the number of their first rule. */
export function findCleanups(input: CleanupInput): Finding[] {
  const { transactions: txs, manual, rules } = input;
  const notes = input.notes ?? {};
  const effective = input.effective ?? effectiveCategories(txs, manual, rules, notes);
  const xs = inputs(txs, notes);
  const order = new Map(rules.map((r, i) => [r.entry.rule, i]));
  const byId = new Map(rules.map((r) => [r.entry.rule, r]));
  // What each rule's condition matches, ignoring other rules and manual choices (indexes into txs).
  const matched = new Map<string, number[]>();
  for (const r of rules) {
    const hit: number[] = [];
    if (r.node) for (let i = 0; i < txs.length; i++) if (evaluate(r.node, xs[i]!)) hit.push(i);
    matched.set(r.entry.rule, hit);
  }
  const decided = new Map<string, number[]>();
  txs.forEach((t, i) => {
    const rule = effective.get(t.id)?.rule;
    if (!rule) return;
    const list = decided.get(rule);
    if (list) list.push(i);
    else decided.set(rule, [i]);
  });
  const out: Finding[] = [];
  const add = (check: CheckKey, ids: string[], parts = new Map<string, Set<number>>()) => out.push({ check, rules: ids, marks: marksOf(ids.map((id) => byId.get(id)!), check), parts });

  for (const r of rules) {
    const id = r.entry.rule;
    // A rule that splits decides whole transactions that list only as its parts: Bereinigen leaves it out.
    if (r.entry.split?.length) continue;
    const hit = matched.get(id)!;
    const mine = decided.get(id) ?? [];
    if (!r.node || !hit.length) {
      add('none', [id]);
      continue;
    }
    if (!mine.length) {
      // Manual ones of its own category that it would decide without them (no earlier rule matches) wait for it: they
      // stand under "Manuell wie Regel", with this rule, so it is no rule to delete (Vincent, 2026-12-10: a rule just
      // made from them with "Regel möglich" decides nothing until they go).
      const earlier = rules.slice(0, order.get(id)!);
      const waiting = hit.some((i) => {
        const m = manual.get(txs[i]!.id);
        return !!m?.category && !m.conflict && sameCategory(m.category, r.entry.category) && !earlier.some((x) => matchedHas(matched, x.entry.rule, i));
      });
      if (waiting) continue;
      // Who takes its matches: earlier rules (manual ones have no row of their own).
      const takers = new Set<string>();
      for (const i of hit) {
        const e = effective.get(txs[i]!.id)?.rule;
        if (e) takers.add(e);
      }
      add('shadowed', [id, ...sortByOrder(takers, order)]);
      continue;
    }
    // Without it, a later rule takes each transaction it decides (earlier ones don't match them, or they would decide).
    const later = rules.slice(order.get(id)! + 1);
    const takers = new Set<string>();
    let covered = true;
    let same = true;
    for (const i of mine) {
      const t = later.find((x) => matchedHas(matched, x.entry.rule, i));
      if (!t) {
        covered = false;
        break;
      }
      takers.add(t.entry.rule);
      if (!sameCategory(t.entry.category, r.entry.category)) same = false;
    }
    if (covered) add(same ? 'redundant' : 'exception', [id, ...sortByOrder(takers, order)]);
  }

  // "Fast gleich": same category, all parts but one the same. A rule's parts without one of them is a key; two rules
  // sharing a key (or one rule's whole condition being another's key) differ in that one part only.
  const nearly = nearlyGroups(rules);
  for (const g of nearly) {
    const common = new Set(g.common);
    const parts = new Map(g.rules.map((id) => [id, new Set(partsOf(byId.get(id)!.node!).flatMap((p, i) => (common.has(partKey(p)) ? [] : [i])))]));
    add('nearly', g.rules, parts);
  }
  const inNearly = new Set(nearly.flatMap((g) => pairsOf(g.rules)));

  // "Ähnlich": rules whose Name or searched texts share a rare word, or one like it; grouped, apart by category.
  for (const ids of similarGroups(rules, txs, inNearly)) {
    const group = ids.map((id) => byId.get(id)!);
    const first = group[0]!;
    const check = group.every((r) => sameCategory(r.entry.category, first.entry.category)) ? 'similar' : 'similarOther';
    const own = new Set(first.node ? partsOf(first.node).map(partKey) : []);
    const parts = new Map(group.map((r, k) => [r.entry.rule, new Set(k && r.node ? partsOf(r.node).flatMap((p, i) => (own.has(partKey(p)) ? [] : [i])) : [])]));
    add(check, ids, parts);
  }
  const rank = new Map(CHECKS.map((c, i) => [c.key, i]));
  return out.sort((a, b) => rank.get(a.check)! - rank.get(b.check)! || order.get(a.rules[0]!)! - order.get(b.rules[0]!)!);
}

function matchedHas(matched: Map<string, number[]>, rule: string, i: number): boolean {
  const list = matched.get(rule)!;
  // Sorted ascending: binary search.
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = list[mid]!;
    if (v === i) return true;
    if (v < i) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

function sortByOrder(ids: Iterable<string>, order: Map<string, number>): string[] {
  return [...ids].sort((a, b) => order.get(a)! - order.get(b)!);
}

/**
 * What differs from the first rule of a finding; "Fast gleich" marks its differing parts on every rule instead. Where
 * the finding is about its first rule only (`by`), another Name says nothing and looked like a warning on the rule that
 * stays (Vincent, 2026-12-29), so it isn't marked there.
 */
function marksOf(group: CompiledRule[], check: CheckKey): Map<string, Set<Aspect>> {
  const first = group[0]!.entry;
  const directed = CHECKS.some((c) => c.key === check && c.by);
  const marks = new Map<string, Set<Aspect>>();
  group.forEach((r, k) => {
    const m = new Set<Aspect>();
    if (k) {
      const e = r.entry;
      if (!directed && e.comment.trim() !== first.comment.trim()) m.add('name');
      if (!sameCategory(e.category, first.category)) m.add('category');
      if ((e.note ?? '').trim() !== (first.note ?? '').trim()) m.add('note');
      if ((e.followUp ?? '').trim() !== (first.followUp ?? '').trim()) m.add('followUp');
    }
    if (check === 'nearly' || check === 'similar' || check === 'similarOther') m.add('when');
    marks.set(r.entry.rule, m);
  });
  return marks;
}

function pairsOf(ids: string[]): string[] {
  const out: string[] = [];
  for (const a of ids) for (const b of ids) if (a < b) out.push(`${a}\n${b}`);
  return out;
}

interface NearlyGroup {
  rules: string[];
  /** The parts all of them share (as canonical text). */
  common: string[];
}

/** Groups of rules with one category whose conditions differ in one part only. */
export function nearlyGroups(rules: CompiledRule[]): NearlyGroup[] {
  const keys = new Map<string, { common: string[]; rules: Set<string>; full: Set<string> }>();
  const keyOf = (cat: string, parts: string[]) => `${categoryKey(cat)}\u0001${[...parts].sort().join('\u0002')}`;
  const info = rules.flatMap((r) => (r.node ? [{ r, parts: partsOf(r.node).map(partKey) }] : []));
  for (const { r, parts } of info) {
    if (parts.length < 2) continue;
    parts.forEach((_, i) => {
      const common = parts.filter((_, j) => j !== i);
      const k = keyOf(r.entry.category, common);
      const g = keys.get(k) ?? { common, rules: new Set(), full: new Set() };
      g.rules.add(r.entry.rule);
      g.full.add(keyOf(r.entry.category, parts));
      keys.set(k, g);
    });
  }
  // A rule whose whole condition is the shared part: the others only add one part to it.
  for (const { r, parts } of info) {
    const g = keys.get(keyOf(r.entry.category, parts));
    if (g) {
      g.rules.add(r.entry.rule);
      g.full.add(keyOf(r.entry.category, parts));
    }
  }
  const order = new Map(rules.map((r, i) => [r.entry.rule, i]));
  const seen = new Set<string>();
  const out: NearlyGroup[] = [];
  for (const g of keys.values()) {
    // Two rules with the very same condition are not "almost" the same: "Überflüssig" or "Entscheidet nichts" finds them.
    if (g.rules.size < 2 || g.full.size < 2) continue;
    const ids = sortByOrder(g.rules, order);
    const sig = ids.join('\n');
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ rules: ids, common: g.common });
  }
  return out;
}

// Words that say nothing about who or what (legal forms, filler), besides those the data shows to be common.
const STOP = new Set(['gmbh', 'mbh', 'und', 'der', 'die', 'das', 'den', 'dem', 'des', 'von', 'vom', 'für', 'fuer', 'mit', 'bei', 'the', 'and', 'kgaa', 'ohg', 'sagt', 'danke', 'ihr', 'ihre', 'nr', 'gbr']);
// Fields whose texts are names or words; IBAN and references are compared whole by "Fast gleich" instead.
const WORD_FIELDS = new Set(['zahlungspflichtiger', 'zahlungsempfaenger', 'zahlungspartei', 'verwendungszweck', 'text', 'comment']);

/** The words of a text: casefolded, at least 3 letters, numbers left out. */
export function wordsOf(s: string): string[] {
  return casefold(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => (w.match(/\p{L}/gu)?.length ?? 0) >= 3);
}

function textValues(n: Node, out: string[] = []): string[] {
  if (n.kind === 'and' || n.kind === 'or') n.items.forEach((x) => textValues(x, out));
  else if (n.kind === 'not') textValues(n.item, out);
  else if (n.kind === 'text' && WORD_FIELDS.has(n.field) && n.op !== 'regex' && n.op !== 'doesnt regex') out.push(n.value);
  return out;
}

/** Levenshtein distance, stopping early once it is above max. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      best = Math.min(best, v);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Two words alike: the same, one the start of the other (4 letters or more), or a letter (two from 8) apart. */
export function alike(a: string, b: string): boolean {
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length >= 4 && l.startsWith(s)) return true;
  if (s.length < 5 || a[0] !== b[0]) return false;
  return distance(a, b, s.length >= 8 ? 2 : 1) <= (s.length >= 8 ? 2 : 1);
}

/** Groups of rules alike by their words (connected: A like B and B like C puts all three together). */
export function similarGroups(rules: CompiledRule[], txs: Transaction[], skipPairs: Set<string> = new Set()): string[][] {
  const words = new Map(rules.map((r) => [r.entry.rule, new Set([...wordsOf(r.entry.comment), ...(r.node ? textValues(r.node).flatMap(wordsOf) : [])])]));
  // Common words: in three rules or more, or in more than 5 % of the transactions (from 20 on).
  const inRules = new Map<string, number>();
  for (const ws of words.values()) for (const w of ws) inRules.set(w, (inRules.get(w) ?? 0) + 1);
  const inTx = new Map<string, number>();
  if (txs.length >= 20) {
    for (const t of txs) {
      for (const w of new Set(wordsOf(`${t.payer} ${t.payee} ${t.purpose}`))) if (inRules.has(w)) inTx.set(w, (inTx.get(w) ?? 0) + 1);
    }
  }
  const rare = (w: string) => !STOP.has(w) && (inRules.get(w) ?? 0) < 3 && (inTx.get(w) ?? 0) <= txs.length * 0.05;
  const list = rules.map((r) => ({ id: r.entry.rule, ws: [...words.get(r.entry.rule)!].filter(rare) }));
  const parent = new Map(list.map((x) => [x.id, x.id]));
  const find = (x: string): string => {
    let p = parent.get(x)!;
    while (p !== parent.get(p)) p = parent.get(p)!;
    parent.set(x, p);
    return p;
  };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!;
      const b = list[j]!;
      if (!a.ws.length || !b.ws.length) continue;
      if (skipPairs.has(a.id < b.id ? `${a.id}\n${b.id}` : `${b.id}\n${a.id}`)) continue;
      if (find(a.id) === find(b.id)) continue;
      if (a.ws.some((x) => b.ws.some((y) => alike(x, y)))) parent.set(find(a.id), find(b.id));
    }
  }
  const groups = new Map<string, string[]>();
  for (const x of list) {
    const root = find(x.id);
    const g = groups.get(root);
    if (g) g.push(x.id);
    else groups.set(root, [x.id]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/** One way to merge rules: the condition it gives, and a label for it. */
export interface MergeWay {
  key: 'without' | 'both' | 'or';
  label: string;
  when: string;
}

/**
 * The ways to merge these rules into one (Vincent, 2026-12-09: "Beide Fälle sollen als Option möglich sein"): when
 * their conditions differ in one part only, without that part, and with both (A ODER B in that part); otherwise
 * all conditions joined by ODER.
 */
export function mergeWays(group: CompiledRule[]): MergeWay[] {
  const nodes = group.map((r) => r.node);
  if (nodes.some((n) => !n) || group.length < 2) return [];
  const parts = nodes.map((n) => partsOf(n!));
  const keys = parts.map((ps) => ps.map(partKey));
  const common = keys[0]!.filter((k) => keys.every((ks) => ks.includes(k)));
  const rest = parts.map((ps, i) => ps.filter((_, j) => !common.includes(keys[i]![j]!)));
  const commonNodes = parts[0]!.filter((_, j) => common.includes(keys[0]![j]!));
  const and = (items: Node[]): Node => (items.length === 1 ? items[0]! : { kind: 'and', items });
  const or = (items: Node[]): Node => (items.length === 1 ? items[0]! : { kind: 'or', items });
  if (common.length && rest.every((r) => r.length <= 1)) {
    const differing = rest.flatMap((r) => r);
    const fields = new Set(differing.map((d) => (d.kind === 'text' || d.kind === 'num' || d.kind === 'date' ? d.field : '')));
    const field = fields.size === 1 ? [...fields][0] : '';
    const name = field ? FIELD_LABELS[field as keyof typeof FIELD_LABELS] : '';
    const ways: MergeWay[] = [{ key: 'without', label: name ? `Ohne ${name}` : 'Ohne den abweichenden Teil', when: renderNode(and(commonNodes)) }];
    // Every rule has its own part: they can also stay, joined by ODER (a rule without one already is the broader one).
    if (rest.every((r) => r.length === 1)) {
      const unique = differing.filter((d, i) => differing.findIndex((x) => partKey(x) === partKey(d)) === i);
      ways.push({ key: 'both', label: name ? `${name}: alle Werte` : 'Mit allen abweichenden Teilen', when: renderNode(and([...commonNodes, or(unique)])) });
    }
    return ways;
  }
  return [{ key: 'or', label: 'Alle Bedingungen mit ODER', when: renderNode(or(nodes.map((n) => n!))) }];
}

/**
 * What merging does (shown before saving): the rules are replaced by one in the place of the first of them, with
 * this condition. The transactions it then decides, and those whose category changes.
 */
export function mergeEffect(input: CleanupInput, ids: string[], when: string): { decides: string[]; changed: string[] } {
  const { transactions: txs, manual, rules } = input;
  const notes = input.notes ?? {};
  const effective = input.effective ?? effectiveCategories(txs, manual, rules, notes);
  const set = new Set(ids);
  const first = rules.find((r) => set.has(r.entry.rule));
  if (!first) return { decides: [], changed: [] };
  let node: Node | null = null;
  try {
    node = parseCondition(when);
  } catch {
    node = null;
  }
  const next = rules.flatMap((r) => (r === first ? [{ entry: { ...r.entry, when }, node, error: null }] : set.has(r.entry.rule) ? [] : [r]));
  const after = effectiveCategories(txs, manual, next, notes);
  const decides: string[] = [];
  const changed: string[] = [];
  for (const t of txs) {
    const a = after.get(t.id);
    if (a?.rule === first.entry.rule) decides.push(t.id);
    const b = effective.get(t.id);
    if ((a?.category ?? '') !== (b?.category ?? '')) changed.push(t.id);
  }
  return { decides, changed };
}

/**
 * The footer's text for deleting rules, the same in Bereinigen and in the selection's list "Regel": how many then have
 * no category, and how many another rule decides, with the same or another category.
 */
export function ruleDeleteText(count: number, e: { same: number; other: number; none: number }): string {
  const rules = e.same + e.other;
  const after = [
    e.none ? `${e.none} ohne Kategorie` : '',
    rules ? `${rules} mit anderer Regel${!e.other ? ', gleiche Kategorie' : e.other === rules ? ' und anderer Kategorie' : `, davon ${e.other} mit anderer Kategorie`}` : '',
  ].filter(Boolean);
  return `Löschen entfernt ${count} ${count === 1 ? 'Regel' : 'Regeln'}${after.length ? `; danach ${after.join(', ')}` : ''}.`;
}

/**
 * What deleting these rules does to the transactions they decide (said before in the footer): how many then get the
 * same category from another rule, another category, or none.
 */
export function deleteEffect(input: CleanupInput, ids: ReadonlySet<string>): { same: number; other: number; none: number } {
  const { transactions: txs, manual, rules } = input;
  const notes = input.notes ?? {};
  const effective = input.effective ?? effectiveCategories(txs, manual, rules, notes);
  const hit = txs.filter((t) => {
    const r = effective.get(t.id)?.rule;
    return !!r && ids.has(r);
  });
  const after = effectiveCategories(
    hit,
    manual,
    rules.filter((r) => !ids.has(r.entry.rule)),
    notes,
  );
  let same = 0;
  let other = 0;
  for (const t of hit) {
    const a = after.get(t.id);
    if (!a) continue;
    if (sameCategory(a.category, effective.get(t.id)!.category)) same++;
    else other++;
  }
  return { same, other, none: hit.length - same - other };
}
