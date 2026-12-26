import type { State } from './log/merge';
import type { NewEntry } from './log/types';
import { CATEGORY_SEP, categoryKey } from './names';
import { effectiveOf, transactionsOf } from './rules/followup';

/** A closed Vorgang an import opens again, and how many of its new transactions rules put there. */
export interface Reopened {
  category: string;
  count: number;
}

/**
 * The closed Vorgänge that rules put new transactions into (Vincent, 2026-12-26: a rule stays when its Vorgang closes,
 * "eine neue Transaktion, wenn sie dann kommt und von der Regel erfasst wird, [öffnet] den Vorgang wieder"). `after` is
 * the state with the import, `ids` its new transactions; ones that were there before never open anything. One a rule
 * splits counts once per Vorgang, however many of its parts go there. Of nested ones from before 2026-12-26 every
 * closed one above the category opens, so none of the new ones stays in a closed one.
 */
export function reopenedBy(after: State, ids: ReadonlySet<string>): Reopened[] {
  const closed = [...after.vorgaenge].filter(([k, v]) => v.closed && k.includes(CATEGORY_SEP));
  if (!closed.length || !ids.size) return [];
  const effective = effectiveOf(after);
  const found = new Map<string, Set<string>>();
  for (const t of transactionsOf(after)) {
    const whole = t.part?.of ?? t.id;
    const e = ids.has(whole) ? effective.get(t.id) : undefined;
    if (!e?.rule || !e.category) continue;
    const key = categoryKey(e.category);
    for (const [k, v] of closed) {
      if (key !== k && !key.startsWith(k + CATEGORY_SEP)) continue;
      const txs = found.get(v.category);
      if (txs) txs.add(whole);
      else found.set(v.category, new Set([whole]));
    }
  }
  return [...found].map(([category, txs]) => ({ category, count: txs.size }));
}

/** The lines that open them again, written in the import's own step, so "Rückgängig" closes them with it. */
export const reopenEntries = (list: readonly Reopened[]): NewEntry[] => list.map(({ category }) => ({ type: 'categoryVorgang', category, state: 'open' }));
