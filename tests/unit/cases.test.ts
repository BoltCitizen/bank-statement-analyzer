import { describe, expect, it } from 'vitest';
import { caseView } from '../../src/lib/cases';
import type { CaseEntry } from '../../src/lib/log/types';
import type { Transaction } from '../../src/lib/transactions';

const tx = (id: string, cents: number) => ({ id, amountCents: cents }) as Transaction;
const byId = new Map([tx('e1', -12000), tx('e2', -3000), tx('r1', 10000), tx('r2', 5000)].map((t) => [t.id, t]));
const entry = (o: Partial<CaseEntry>): CaseEntry =>
  ({ type: 'case', cid: 'c', name: 'Reise', expenses: ['e1', 'e2'], reimbursements: [], expected: null, closed: false, ...o }) as CaseEntry;

describe('reimbursement cases', () => {
  it('expects the expenses in full unless an amount is set', () => {
    expect(caseView(entry({ reimbursements: ['r1'] }), byId)).toMatchObject({ spent: 15000, expected: 15000, received: 10000, open: 5000, done: false });
    expect(caseView(entry({ reimbursements: ['r1'], expected: 10000 }), byId)).toMatchObject({ open: 0, done: true });
  });
  it('closes itself when nothing is open, or by hand; missing ids are left out', () => {
    expect(caseView(entry({ reimbursements: ['r1', 'r2'] }), byId)).toMatchObject({ open: 0, done: true });
    expect(caseView(entry({ closed: true }), byId).done).toBe(true);
    expect(caseView(entry({ expenses: ['e1', 'gone'] }), byId).spent).toBe(12000);
  });
});
