import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { groupWords, ignoreKey, sharedCondition, topGroup } from '../../src/lib/group';
import { previewImport } from '../../src/lib/importer';
import { MemoryStore } from '../../src/lib/store/memory';

const FIXTURE = new Uint8Array(readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url)));

async function transactions() {
  const f = new DataFolder(new MemoryStore(), 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  await f.import((await previewImport(FIXTURE, 'DKB.csv', f.state.transactions, f.state.files)).plan);
  return { f, txs: [...f.state.transactions.values()].sort((a, b) => (a.date < b.date ? 1 : -1)) };
}

describe('grouping for "Kategorisieren"', () => {
  it('splits cells into words like the Python app: casefolded, unique, short words and numbers left out', () => {
    expect(groupWords('Contract Nr. 123.456, Jan 26 STRAẞE straße')).toEqual(['contract', 'nr', '123', '456', 'jan', 'strasse']);
    expect(groupWords('a 12 ab 123')).toEqual(['ab', '123']);
  });

  it('shows the group with the largest total; on a tie the earlier column wins', async () => {
    const { txs } = await transactions();
    const g = topGroup(txs, 'volume')!;
    expect(g.when).toBe('zahlungspflichtiger contains "usher"');
    expect(g.members.map((t) => t.date)).toEqual(['2026-04-01', '2026-03-01', '2026-02-01', '2026-01-01']);
  });

  it('never groups by an ignored word or value', async () => {
    const { txs } = await transactions();
    const ignored = new Set([ignoreKey('Zahlungspflichtige*r', 'Usher'), ignoreKey('Zahlungsempfänger*in', 'landlord')]);
    expect(topGroup(txs, 'volume', ignored)!.when).toBe('verwendungszweck contains "123"');
  });

  it('by income or expenses only when there are any', async () => {
    const { txs } = await transactions();
    expect(topGroup(txs, 'income')).toBeNull();
    expect(topGroup(txs, 'expenses')!.members).toHaveLength(4);
  });

  it('newest / oldest: the largest, then most specific group around that transaction', async () => {
    const { txs } = await transactions();
    expect(topGroup(txs, 'newest')!.when).toBe('verwendungszweck contains "debitkartenumsatz"');
    expect(topGroup(txs, 'oldest')!.when).toBe('mandatsreferenz is "MREF-1010101"');
  });

  it('a whole reference value groups with "is"', async () => {
    const { txs } = await transactions();
    const ignored = new Set(['Zahlungspflichtige*r', 'Zahlungsempfänger*in'].map((c) => ignoreKey(c, c === 'Zahlungspflichtige*r' ? 'usher' : 'landlord')));
    for (const w of ['contract', 'nr', '123', '456']) ignored.add(ignoreKey('Verwendungszweck', w));
    expect(topGroup(txs, 'volume', ignored)!.when).toBe('iban is "DE987"');
  });

  it('a rule from chosen transactions starts with the most stable value they share', async () => {
    const { txs } = await transactions();
    expect(sharedCondition(txs.slice(1, 3))).toBe('mandatsreferenz is "MREF-1010101"');
    expect(sharedCondition([txs[0]!])).toBe('iban is "DE111"');
    expect(sharedCondition(txs)).toBeNull();
  });
});
