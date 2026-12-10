/**
 * Marking a range (Vincent, 2026-12-10: "Erste Zeile antippen, dann die letzte lange drücken"): a long press, or on the
 * PC a click with Shift, marks every row from the anchor to the pressed one, both included, in the order shown. The
 * anchor is the row tapped (or long-pressed) last while the selection lasts. It only ever marks: rows already marked
 * stay so, and nothing outside the range changes. Without a selection, or when the anchor is no longer in the list, only
 * the pressed row is marked.
 */
export function markRange(order: readonly string[], sel: ReadonlySet<string> | null, anchor: string | null, target: string): Set<string> {
  const next = new Set(sel ?? []);
  const a = anchor !== null && sel?.size ? order.indexOf(anchor) : -1;
  const b = order.indexOf(target);
  if (a < 0 || b < 0) {
    next.add(target);
    return next;
  }
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(order[i]!);
  return next;
}
