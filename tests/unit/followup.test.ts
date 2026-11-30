import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { virtualTransactions } from '../../src/lib/transactions';

async function folder() {
  const f = new DataFolder(new MemoryStore(), 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  return f;
}
const cells = { Buchungsdatum: '15.06.26', 'Betrag (€)': '-15,00', 'Zahlungsempfänger*in': 'Kiosk', Verwendungszweck: 'Bar' };

describe('follow-up', () => {
  it('keeps note and due date until done; done is no longer "f exists"', async () => {
    const f = await folder();
    await f.record([{ type: 'followup', tx: 't1', note: 'Rechnung fehlt', due: '2026-12-01' }]);
    expect(f.state.followUps.get('t1')).toBe('Rechnung fehlt');
    expect(f.state.followUpDue.get('t1')).toBe('2026-12-01');
    await f.record([{ type: 'followup', tx: 't1', note: 'Rechnung fehlt', due: '2026-12-01', done: true }]);
    expect(f.state.followUps.has('t1')).toBe(false);
    expect(f.state.followUpDue.has('t1')).toBe(false);
    await f.undo();
    expect(f.state.followUps.has('t1')).toBe(true);
  });
});

describe('virtual transactions', () => {
  it('are listed until deleted; an old "expected" flag no longer counts as pending', async () => {
    const f = await folder();
    await f.record([{ type: 'virtual', vid: 'v1', cells, comment: '', expected: true }]);
    const [v] = virtualTransactions(f.state.virtual.values());
    expect(v).toMatchObject({ id: 'v1', date: '2026-06-15', amountCents: -1500, payee: 'Kiosk', pending: false, virtual: true });
    await f.record([{ type: 'virtual', vid: 'v1', cells, comment: '', expected: true, linked: 't9' }]);
    expect(virtualTransactions(f.state.virtual.values())).toEqual([]);
    await f.undo();
    await f.record([{ type: 'virtual', vid: 'v1', cells, comment: '', deleted: true }]);
    expect(virtualTransactions(f.state.virtual.values())).toEqual([]);
  });
});
