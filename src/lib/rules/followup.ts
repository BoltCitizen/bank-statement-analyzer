import { ruleNoteKey, type State } from '../log/merge';
import type { NewEntry } from '../log/types';
import { newestFirst, splitParts, virtualTransactions, type Transaction } from '../transactions';
import { compileRules, effectiveCategories, type Effective } from './apply';

type NewFollowUp = Extract<NewEntry, { type: 'followup' }>;

/**
 * Computed once per state and shared: a step needs the categories for its rule follow-ups and its "Geprüft" repairs
 * (checked.ts), and the app shows the same state's (app.svelte.ts sync), so matching every rule against every
 * transaction happens once per step.
 */
const listCache = new WeakMap<State, Transaction[]>();
const cache = new WeakMap<State, Map<string, Effective>>();

/** A state's transactions, from statements and entered by hand, split ones as their parts, in the order of every list (newest first). */
export function transactionsOf(st: State): Transaction[] {
  let out = listCache.get(st);
  if (!out) {
    out = splitParts([...st.transactions.values(), ...virtualTransactions(st.virtual.values())], st.splits).sort(newestFirst);
    listCache.set(st, out);
  }
  return out;
}

/** What each transaction's category comes from in a state: a manual choice or the first matching rule. */
export function effectiveOf(st: State): Map<string, Effective> {
  let out = cache.get(st);
  if (!out) {
    out = effectiveCategories(transactionsOf(st), st.tx, compileRules(st.rules), { comments: st.comments, followUps: st.followUps });
    cache.set(st, out);
  }
  return out;
}

/** `to` differs from `from` only by lines that change no transaction and no category (numbers, checks): it shares theirs. */
export function sameCategories(from: State, to: State): void {
  const list = listCache.get(from);
  if (list) listCache.set(to, list);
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
  if (!before.rules.some(noted) && !entries.some((e) => e.type === 'rule' && noted(e))) return [];
  const next = after();
  const notes = new Map(next.rules.filter(noted).map((r) => [r.rule, r.followUp!.trim()]));
  if (!notes.size) return [];
  const was = effectiveOf(before);
  const out: NewFollowUp[] = [];
  for (const [tx, e] of effectiveOf(next)) {
    const note = e.rule ? notes.get(e.rule) : undefined;
    if (!note || was.get(tx)?.rule === e.rule || next.ruleNotes.has(ruleNoteKey(tx, e.rule!))) continue;
    const open = next.followUps.get(tx);
    out.push({ type: 'followup', tx, note: !open ? note : open.includes(note) ? open : `${open} · ${note}`, due: next.followUpDue.get(tx) ?? null, rule: e.rule });
  }
  return out;
}
