import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { virtualTransactions } from '../../src/lib/transactions';
import { followUpEdits, sharedValue } from '../../src/lib/followups';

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

describe('the Nachverfolgen field for several (Vincent, 2026-12-09: "dann kann das Follow-up weg")', () => {
  it('shows what they share, "" when none has one, undefined when they differ', () => {
    expect(sharedValue(['Beleg', 'Beleg'])).toBe('Beleg');
    expect(sharedValue([undefined, undefined])).toBe('');
    expect(sharedValue(['Beleg', undefined])).toBeUndefined();
    expect(sharedValue(['Beleg', 'Quittung'])).toBeUndefined();
  });

  it('text goes to all, empty closes the open ones like "Erledigt", undefined leaves each its own; one step for Rückgängig', async () => {
    const f = await folder();
    await f.record([
      { type: 'followup', tx: 't1', note: 'Beleg', due: '2026-12-01' },
      { type: 'followup', tx: 't2', note: 'Quittung', due: null },
    ]);
    expect(followUpEdits(f.state, ['t1', 't2', 't3'], undefined)).toEqual([]);
    // A text: only where it differs; a date already set stays.
    expect(followUpEdits(f.state, ['t1', 't2', 't3'], ' Beleg ')).toEqual([
      { type: 'followup', tx: 't2', note: 'Beleg', due: null },
      { type: 'followup', tx: 't3', note: 'Beleg', due: null },
    ]);
    // Empty: "Erledigt" for every open one, nothing for those without.
    const done = followUpEdits(f.state, ['t1', 't2', 't3'], '');
    expect(done).toEqual([
      { type: 'followup', tx: 't1', note: 'Beleg', due: '2026-12-01', done: true },
      { type: 'followup', tx: 't2', note: 'Quittung', due: null, done: true },
    ]);
    await f.record(done);
    expect(f.state.followUps.size).toBe(0);
    await f.undo();
    expect(f.state.followUps.get('t1')).toBe('Beleg');
    expect(f.state.followUps.get('t2')).toBe('Quittung');
  });

  it('closing it like "Erledigt" leaves "Geprüft" as Erledigt does: a check is not brought back', async () => {
    const f = await folder();
    await f.record([{ type: 'check', tx: 't1', checked: true, category: null }]);
    await f.record([{ type: 'followup', tx: 't1', note: 'Beleg', due: null }]);
    expect(f.state.checks.has('t1')).toBe(false);
    await f.record(followUpEdits(f.state, ['t1'], ''));
    expect(f.state.followUps.has('t1')).toBe(false);
    expect(f.state.checks.has('t1')).toBe(false);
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

describe('a rule\'s Nachverfolgen (variant 2)', () => {
  const kiosk = (vid: string, date = '15.06.26') => ({ type: 'virtual' as const, vid, cells: { ...cells, Buchungsdatum: date }, comment: '' });
  const rule = (extra: Record<string, unknown> = {}) => ({ type: 'rule' as const, rule: 'r1', when: 'zahlungsempfaenger contains "Kiosk"', category: 'Bar', comment: 'Kiosk', pos: 0, followUp: 'Beleg?', ...extra });
  const lines = (f: DataFolder) => f.state.ruleNotes;

  it('goes to every transaction the rule newly categorizes, in the same step, once', async () => {
    const f = await folder();
    await f.record([kiosk('v1')]);
    await f.record([rule()]);
    expect(f.state.followUps.get('v1')).toBe('Beleg?');
    expect(lines(f).size).toBe(1);
    // A later transaction (an import, or one entered by hand) gets it with that step.
    await f.record([kiosk('v2', '16.06.26')]);
    expect(f.state.followUps.get('v2')).toBe('Beleg?');
    // Saving the rule again writes nothing new for those it already categorizes.
    await f.record([rule({ category: 'Bargeld' })]);
    expect(lines(f).size).toBe(2);
    await f.undo();
    await f.undo();
    expect(f.state.followUps.has('v2')).toBe(false);
  });

  it('stays when the rule changes or goes; "Erledigt" removes it for good', async () => {
    const f = await folder();
    await f.record([kiosk('v1')]);
    await f.record([rule()]);
    await f.record([rule({ followUp: undefined, deleted: true })]);
    expect(f.state.followUps.get('v1')).toBe('Beleg?');
    await f.record([rule()]); // the rule back: v1 had the note already
    await f.record([{ type: 'followup', tx: 'v1', note: 'Beleg?', due: null, done: true }]);
    await f.record([{ type: 'categorize', tx: 'v1', category: 'Sonstiges', prev: null }]);
    await f.record([{ type: 'categorize', tx: 'v1', category: null, prev: null }]);
    expect(f.state.followUps.has('v1')).toBe(false);
  });

  it('skips what is categorized by hand or an earlier rule, and adds to a note already open', async () => {
    const f = await folder();
    const snack = (vid: string) => ({ type: 'virtual' as const, vid, cells: { ...cells, Verwendungszweck: 'Snack' }, comment: '' });
    await f.record([kiosk('v1'), kiosk('v2'), snack('v3'), snack('v4')]);
    await f.record([{ type: 'categorize', tx: 'v4', category: 'Sonstiges', prev: null }]);
    await f.record([{ type: 'followup', tx: 'v3', note: 'Quittung', due: '2026-12-24' }]);
    await f.record([{ type: 'rule', rule: 'r0', when: 'verwendungszweck is "Bar"', category: 'Bar', comment: '', pos: 0 }]);
    await f.record([rule({ pos: 1 })]);
    expect(f.state.followUps.has('v1')).toBe(false); // r0 decides "Bar" first
    expect(f.state.followUps.has('v4')).toBe(false); // by hand
    expect(f.state.followUps.get('v3')).toBe('Quittung · Beleg?');
    expect(f.state.followUpDue.get('v3')).toBe('2026-12-24');
    // Moving r1 above r0 makes it categorize v1 and v2: they get the note with that step.
    await f.record([rule({ pos: -1 })]);
    expect(f.state.followUps.get('v1')).toBe('Beleg?');
    expect(f.state.followUps.get('v2')).toBe('Beleg?');
  });
});
