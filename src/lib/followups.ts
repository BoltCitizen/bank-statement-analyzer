import type { State } from './log/merge';
import type { NewEntry } from './log/types';

/** The value all of them share ("" = none), or undefined when they differ: the field then reads "Verschiedene". */
export function sharedValue(values: Iterable<string | undefined>): string | undefined {
  const set = new Set([...values].map((v) => v ?? ''));
  return set.size === 1 ? [...set][0]! : undefined;
}

/**
 * The Nachverfolgen field of a form for several transactions ("Manuell", the rule editor's "Nachverfolgen der
 * Ausgewählten", the bar's "Nachverfolgen"; Vincent, 2026-12-09: "dann kann das Follow-up weg"): a text goes to all of
 * them, an empty one closes each open one (a line with done, so it never comes back and "Geprüft" stays as it is; the
 * one way to close a follow-up, Vincent 2026-12-11), undefined leaves each its own (the field showed "Verschiedene" and wasn't edited). A date
 * already set on a transaction is kept. Only lines that change something.
 */
export function followUpEdits(st: Pick<State, 'followUps' | 'followUpDue'>, ids: Iterable<string>, note: string | undefined): NewEntry[] {
  if (note === undefined) return [];
  const clean = note.trim();
  const out: NewEntry[] = [];
  for (const tx of new Set(ids)) {
    const open = st.followUps.get(tx);
    const due = st.followUpDue.get(tx) ?? null;
    if (clean) {
      if (open !== clean) out.push({ type: 'followup', tx, note: clean, due });
    } else if (open !== undefined) out.push({ type: 'followup', tx, note: open, due, done: true });
  }
  return out;
}
