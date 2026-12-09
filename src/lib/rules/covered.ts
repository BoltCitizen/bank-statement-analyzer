import type { TxState } from '../log/merge';
import { ruleNoteKey } from '../log/merge';
import { categoryKey } from '../names';
import type { Transaction } from '../transactions';
import { effectiveCategories, type CompiledRule } from './apply';

/**
 * Bereinigen, "Manuell wie Regel" (Vincent, 2026-12-09): manual categorizations that a rule already gives the same
 * category. Deleting one of them leaves the category as it is; what differs between the manual entry and the rule
 * (Kommentar, Nachverfolgen) is shown reddish first, so the choice to delete is his.
 */

type Notes = { comments?: Map<string, string>; followUps?: Map<string, string> };

/** Kommentar and Nachverfolgen of one side; '' when there is none (a follow-up always has a note). */
export interface Side {
  comment: string;
  followUp: string;
}

export interface Covered {
  tx: string;
  /** The manual category, the same as the rule's. */
  category: string;
  /** The rule that decides the transaction once its manual category is gone (the first that matches). */
  rule: string;
  /** The manual entry's Kommentar and the transaction's open Nachverfolgen. */
  manual: Side;
  /** The rule's Kommentar and Nachverfolgen. */
  byRule: Side;
  /** What differs between the two sides: shown reddish. */
  differs: { comment: boolean; followUp: boolean };
}

const clean = (s: string | undefined | null): string => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * The transactions whose manual category the rule that would decide them without it gives too. Only the first
 * matching rule counts: a later one with the same category would not decide, so deleting would change the category.
 * Transactions with a Konflikt between two devices are left out: that is to be settled first. The rules see the
 * notes as they are after deleting (the stored Kommentar stays in the log).
 */
export function manualCovered(transactions: Iterable<Transaction>, manual: Map<string, TxState>, rules: CompiledRule[], notes: Notes = {}): Covered[] {
  const candidates = [...transactions].filter((t) => {
    const m = manual.get(t.id);
    return !!m?.category && !m.conflict;
  });
  const after = effectiveCategories(candidates, new Map(), rules, notes);
  const byId = new Map(rules.map((r) => [r.entry.rule, r.entry]));
  const out: Covered[] = [];
  for (const t of candidates) {
    const category = manual.get(t.id)!.category!;
    const e = after.get(t.id);
    if (!e?.rule || categoryKey(e.category) !== categoryKey(category)) continue;
    const r = byId.get(e.rule)!;
    const mine: Side = { comment: clean(notes.comments?.get(t.id)), followUp: clean(notes.followUps?.get(t.id)) };
    const theirs: Side = { comment: clean(r.note), followUp: clean(r.followUp) };
    out.push({
      tx: t.id,
      category,
      rule: e.rule,
      manual: mine,
      byRule: theirs,
      differs: { comment: mine.comment !== theirs.comment, followUp: mine.followUp !== theirs.followUp },
    });
  }
  return out;
}

/**
 * Deleting the manual category of these: what the footer says before (no question, "Rückgängig" undoes it). The rule
 * decides all of them, with the same category. comment: how many show another Kommentar afterwards (the rule's, or
 * none). followUp: how many get the rule's Nachverfolgen added (Variante 2: a rule's note goes to each transaction it
 * starts to categorize, once); the transaction's own Nachverfolgen stays as it is (Vincent, 2026-12-09).
 */
export function coveredDeleteEffect(items: Covered[], ruleNotes: Set<string>): { count: number; comment: number; followUp: number } {
  let comment = 0;
  let followUp = 0;
  for (const c of items) {
    if (c.differs.comment) comment++;
    const note = c.byRule.followUp;
    if (note && !ruleNotes.has(ruleNoteKey(c.tx, c.rule)) && !c.manual.followUp.includes(note)) followUp++;
  }
  return { count: items.length, comment, followUp };
}

/** The rules that cover these, in their order: the footer's "Regel" opens the one, or the list of several. */
export function coveringRules(items: Iterable<Covered>, rules: CompiledRule[]): CompiledRule[] {
  const used = new Set<string>();
  for (const c of items) used.add(c.rule);
  return rules.filter((r) => used.has(r.entry.rule));
}
