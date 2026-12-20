import type { State } from './log/merge';
import type { NewEntry } from './log/types';
import { effectiveOf, transactionsOf } from './rules/followup';
import type { Transaction } from './transactions';

/**
 * Two rules of Vincent's (2026-12-20), kept by DataFolder.write after every step that can change a transaction:
 *
 * Nothing hidden: when a transaction leaves the lists (its split goes, because its rule is deleted or no longer
 * decides it, or a manual split is ended; a whole one is split; a virtual one is deleted), whatever was set on it, its
 * manual category, Kommentar, open Nachverfolgen and "Geprüft", is taken away in the same step, so nothing lives on
 * unseen and comes back by itself later (Frage 3 B). "Rückgängig" of the step brings it all back.
 *
 * "Geprüft" is always the last step: any change to a checked transaction takes its check away: its Kommentar, the rule
 * deciding it, the rule's Kommentar, an open Nachverfolgen, its amount (a split changed). A change of its category does
 * the same through checkRepairs (checked.ts), which lets renaming, moving and merging a category keep it (movedChecks).
 */
export function changeRepairs(before: State, after: State): NewEntry[] {
  const was = transactionsOf(before);
  const now = transactionsOf(after);
  if (was === now) return [];
  const out: NewEntry[] = [];
  const ids = new Set(now.map((t) => t.id));
  for (const t of was) {
    if (ids.has(t.id)) continue;
    const tx = t.id;
    const cur = after.tx.get(tx);
    if (cur?.category) out.push({ type: 'categorize', tx, category: null, prev: cur.by });
    if (after.comments.has(tx)) out.push({ type: 'comment', tx, comment: '' });
    if (after.followUps.has(tx)) out.push({ type: 'followup', tx, note: null, due: null });
    if (after.checks.has(tx)) out.push({ type: 'check', tx, checked: false });
  }
  if (after.checks.size) {
    const b = new Map(was.map((t) => [t.id, t]));
    const effB = effectiveOf(before);
    const effA = effectiveOf(after);
    for (const t of now) {
      if (!after.checks.has(t.id)) continue;
      const old = b.get(t.id);
      if (!old) continue;
      // Setting the same category by hand that a rule gave (or the other way round) changes nothing (Vincent, 2026-12-12).
      const rb = effB.get(t.id)?.rule;
      const ra = effA.get(t.id)?.rule;
      const rule = rb && ra ? [rb, ra] : [undefined, undefined];
      if (print(before, rule[0], old) !== print(after, rule[1], t)) out.push({ type: 'check', tx: t.id, checked: false });
    }
  }
  return out;
}

/** What a check holds for besides the category: the rule deciding it, the Kommentare, the open Nachverfolgen and the amount. */
function print(st: State, rule: string | undefined, t: Transaction): string {
  const ruleNote = t.part?.rule ? t.part.rule.note : rule ? (st.rules.find((r) => r.rule === rule)?.note ?? '') : '';
  return JSON.stringify([rule ?? null, st.comments.get(t.id) ?? '', ruleNote.trim(), st.followUps.get(t.id) ?? '', t.amountCents]);
}
