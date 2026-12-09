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
 * notes as they are after deleting: the manual Kommentar goes with the category (merge.ts), the Nachverfolgen stays.
 */
export function manualCovered(transactions: Iterable<Transaction>, manual: Map<string, TxState>, rules: CompiledRule[], notes: Notes = {}): Covered[] {
  const candidates = [...transactions].filter((t) => {
    const m = manual.get(t.id);
    return !!m?.category && !m.conflict;
  });
  const after = effectiveCategories(candidates, new Map(), rules, { followUps: notes.followUps });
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

/** What deleting the manual category of some of these does, said in the footer before (no question, "Rückgängig" undoes it). */
export interface CoveredEffect {
  count: number;
  /** Afterwards decided by a rule with the same category, with another one, or by none (only when rules go in the same step). */
  same: number;
  other: number;
  none: number;
  /** How many show another Kommentar afterwards (the rule's instead of the manual one, or none). */
  comment: number;
  /** How many get the deciding rule's Nachverfolgen added (Variante 2: once per transaction and rule). */
  followUp: number;
}

/**
 * Deleting the manual category of these, with the rules as they are after the same step (Bereinigen deletes marked
 * rules and manual entries together). The transaction's own Nachverfolgen stays as it is (Vincent, 2026-12-09: "Regel
 * oder Manuell löschen lässt Nachverfolgen wie es war"); a rule that takes over adds its own as always. The manual
 * Kommentar goes with the category (merge.ts), so rules see none.
 */
export function coveredDeleteEffect(items: Covered[], transactions: Iterable<Transaction>, rulesAfter: CompiledRule[], notes: Notes, ruleNotes: Set<string>): CoveredEffect {
  const ids = new Set(items.map((c) => c.tx));
  const after = effectiveCategories([...transactions].filter((t) => ids.has(t.id)), new Map(), rulesAfter, { followUps: notes.followUps });
  const byId = new Map(rulesAfter.map((r) => [r.entry.rule, r.entry]));
  const e: CoveredEffect = { count: items.length, same: 0, other: 0, none: 0, comment: 0, followUp: 0 };
  for (const c of items) {
    const a = after.get(c.tx);
    const r = a?.rule ? byId.get(a.rule) : undefined;
    if (!a || !r) e.none++;
    else if (categoryKey(a.category) === categoryKey(c.category)) e.same++;
    else e.other++;
    if (clean(r?.note) !== c.manual.comment) e.comment++;
    const note = clean(r?.followUp);
    if (r && note && !ruleNotes.has(ruleNoteKey(c.tx, r.rule)) && !c.manual.followUp.includes(note)) e.followUp++;
  }
  return e;
}

/**
 * The footer's words for it, like "Manuell" says it ("Löschen: 1 manuell, danach 1 mit Regel."): "Löschen: 3 manuell,
 * danach 3 mit Regel, gleiche Kategorie; 1 mit anderem Kommentar, 1 bekommt das Nachverfolgen der Regel." With rules
 * deleted in the same step it follows their sentence and starts with "Dazu".
 */
export function coveredDeleteText(e: CoveredEffect, withRules = false): string {
  const rules = e.same + e.other;
  const after = [
    rules ? `${rules} mit Regel${!e.other ? ', gleiche Kategorie' : e.other === rules ? ' und anderer Kategorie' : `, davon ${e.other} mit anderer Kategorie`}` : '',
    e.none ? `${e.none} ohne Kategorie` : '',
  ].filter(Boolean);
  const notes = [
    e.comment ? `${e.comment} mit anderem Kommentar` : '',
    e.followUp ? `${e.followUp} ${e.followUp === 1 ? 'bekommt' : 'bekommen'} das Nachverfolgen der Regel` : '',
  ].filter(Boolean);
  return `${withRules ? 'Dazu' : 'Löschen:'} ${e.count} manuell, danach ${after.join(', ')}${notes.length ? `; ${notes.join(', ')}` : ''}.`;
}

/** The rules that cover these, in their order: the footer's "Regel" opens the one, or the list of several. */
export function coveringRules(items: Iterable<Covered>, rules: CompiledRule[]): CompiledRule[] {
  const used = new Set<string>();
  for (const c of items) used.add(c.rule);
  return rules.filter((r) => used.has(r.entry.rule));
}
