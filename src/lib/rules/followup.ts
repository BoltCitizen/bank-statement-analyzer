import { ruleNoteKey, type State } from '../log/merge';
import type { NewEntry } from '../log/types';
import { newestFirst, partsOf, splitParts, virtualTransactions, type Transaction } from '../transactions';
import { compileRules, effectiveCategories, type CompiledRule, type Effective } from './apply';
import { evaluate } from './evaluate';
import { partCents, partKeys, partSpecs, rulePartId, splits } from './split';

type NewFollowUp = Extract<NewEntry, { type: 'followup' }>;

/**
 * Computed once per state and shared: a step needs the categories for its rule follow-ups and its "Geprüft" repairs
 * (checked.ts), and the app shows the same state's (app.svelte.ts sync), so matching every rule against every
 * transaction happens once per step.
 */
const listCache = new WeakMap<State, Transaction[]>();
const cache = new WeakMap<State, Map<string, Effective>>();

const compiledCache = new WeakMap<State, CompiledRule[]>();

/** A state's rules, compiled once. */
export function compiledOf(st: State): CompiledRule[] {
  let out = compiledCache.get(st);
  if (!out) {
    out = compileRules(st.rules);
    compiledCache.set(st, out);
  }
  return out;
}

/**
 * A state's transactions, from statements and entered by hand, split ones as their parts, in the order of every list
 * (newest first): a manual split first, else the split of the rule that decides the whole one (rules/split.ts).
 */
export function transactionsOf(st: State): Transaction[] {
  let out = listCache.get(st);
  if (!out) {
    out = ruleSplitParts(splitParts([...st.transactions.values(), ...virtualTransactions(st.virtual.values())], st.splits), st).sort(newestFirst);
    listCache.set(st, out);
  }
  return out;
}

const wholeCache = new WeakMap<State, Transaction[]>();

/**
 * The transactions rules are matched against: as every list shows them, except that a rule's parts stand as the one
 * whole transaction the rule decided (rules match whole ones, never parts; Vincent, 2026-12-20). Newest first.
 */
export function wholesOf(st: State): Transaction[] {
  let out = wholeCache.get(st);
  if (!out) {
    out = st.rules.some(splits) ? splitParts([...st.transactions.values(), ...virtualTransactions(st.virtual.values())], st.splits).sort(newestFirst) : transactionsOf(st);
    wholeCache.set(st, out);
  }
  return out;
}

/**
 * Each whole transaction that a rule with a split decides (no manual category, no manual split; the first matching
 * rule, as for categories), replaced by that rule's parts.
 */
function ruleSplitParts(list: Transaction[], st: State): Transaction[] {
  if (!st.rules.some(splits)) return list;
  const rules = compiledOf(st);
  const out: Transaction[] = [];
  for (const t of list) {
    if (t.part || st.tx.get(t.id)?.category) {
      out.push(t);
      continue;
    }
    const input = { row: t.row, comment: st.comments.get(t.id), followUp: st.followUps.get(t.id) ?? null };
    const r = rules.find((x) => x.node && evaluate(x.node, input))?.entry;
    if (!r || !splits(r)) {
      out.push(t);
      continue;
    }
    const cents = partCents(r.split!, t.amountCents);
    const keys = partKeys(r);
    out.push(...partsOf(t, cents.map((c, i) => ({ id: rulePartId(t.id, r.rule, keys[i]!), cents: c })), partSpecs(r)));
  }
  return out;
}

/** What each transaction's category comes from in a state: a manual choice, the first matching rule, or its rule part's. */
export function effectiveOf(st: State): Map<string, Effective> {
  let out = cache.get(st);
  if (!out) {
    out = effectiveCategories(transactionsOf(st), st.tx, compiledOf(st), { comments: st.comments, followUps: st.followUps });
    cache.set(st, out);
  }
  return out;
}

/** `to` differs from `from` only by lines that change no transaction and no category (numbers, checks): it shares theirs. */
export function sameCategories(from: State, to: State): void {
  const list = listCache.get(from);
  if (list) listCache.set(to, list);
  const wholes = wholeCache.get(from);
  if (wholes) wholeCache.set(to, wholes);
  const rules = compiledCache.get(from);
  if (rules && from.rules === to.rules) compiledCache.set(to, rules);
  const e = cache.get(from);
  if (e) cache.set(to, e);
}

const noted = (e: { followUp?: string }) => !!e.followUp?.trim();

/**
 * A rule's Nachverfolgen (Vincent, 2026-12-07, "Variante 2"): every transaction that a step makes a rule with a note
 * categorize, and that this rule did not categorize before the step, gets the note as its own follow-up in the same
 * step: when the rule is saved, with an import, a hand-entered transaction, a category taken away, a rule moved.
 * Once per transaction and rule: the line carries the rule, and the note then belongs to the transaction. Changing or
 * deleting the rule keeps it; only closing it (an emptied Nachverfolgen field) removes it, and it never comes back. A note already open on the
 * transaction is kept, the rule's note is added after it.
 */
export function ruleFollowUps(before: State, after: () => State, entries: NewEntry[]): NewFollowUp[] {
  // "Geprüft" changes no category, so no rule starts to categorize anything.
  if (entries.every((e) => e.type === 'check')) return [];
  const anyNote = (rs: readonly { followUp?: string; split?: { followUp?: string }[] }[]) => rs.some((r) => noted(r) || !!r.split?.some(noted));
  if (!anyNote(before.rules) && !anyNote(entries.filter((e) => e.type === 'rule'))) return [];
  const next = after();
  const notes = new Map(next.rules.filter(noted).map((r) => [r.rule, r.followUp!.trim()]));
  const was = effectiveOf(before);
  const out: NewFollowUp[] = [];
  const give = (tx: string, note: string, rule: string) => {
    const open = next.followUps.get(tx);
    out.push({ type: 'followup', tx, note: !open ? note : open.includes(note) ? open : `${open} · ${note}`, due: next.followUpDue.get(tx) ?? null, rule });
  };
  // A rule's part has the Nachverfolgen of its place in the split (the rest the rule's own), once per part and rule.
  const parts = new Set<string>();
  for (const t of transactionsOf(next)) {
    const spec = t.part?.rule;
    if (!spec) continue;
    parts.add(t.id);
    if (spec.followUp && !next.ruleNotes.has(ruleNoteKey(t.id, spec.rule))) give(t.id, spec.followUp, spec.rule);
  }
  if (!notes.size) return out;
  for (const [tx, e] of effectiveOf(next)) {
    const note = e.rule ? notes.get(e.rule) : undefined;
    if (!note || parts.has(tx) || was.get(tx)?.rule === e.rule || next.ruleNotes.has(ruleNoteKey(tx, e.rule!))) continue;
    give(tx, note, e.rule!);
  }
  return out;
}
