import type { CaseEntry } from './log/types';
import type { Transaction } from './transactions';

export interface CaseView {
  entry: CaseEntry;
  expenses: Transaction[];
  reimbursements: Transaction[];
  /** Cents, positive. */
  spent: number;
  expected: number;
  received: number;
  /** expected − received; 0 or less = nothing open. */
  open: number;
  /** Closed by hand, or nothing open any more. */
  done: boolean;
}

/** Amounts of one case from its transactions (ids that no longer exist are left out). */
export function caseView(entry: CaseEntry, byId: Map<string, Transaction>): CaseView {
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((t): t is Transaction => !!t);
  const expenses = pick(entry.expenses);
  const reimbursements = pick(entry.reimbursements);
  const spent = -expenses.reduce((s, t) => s + t.amountCents, 0);
  const expected = entry.expected ?? spent;
  const received = reimbursements.reduce((s, t) => s + t.amountCents, 0);
  const open = expected - received;
  return { entry, expenses, reimbursements, spent, expected, received, open, done: entry.closed || (expected > 0 && open <= 0) };
}

/** Which case each transaction belongs to. */
export function caseOf(cases: Iterable<CaseEntry>): Map<string, CaseEntry> {
  const out = new Map<string, CaseEntry>();
  for (const c of cases) for (const id of [...c.expenses, ...c.reimbursements]) out.set(id, c);
  return out;
}
