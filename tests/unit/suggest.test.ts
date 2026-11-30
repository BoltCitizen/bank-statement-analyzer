import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { previewImport } from '../../src/lib/importer';
import { compileRules, effectiveCategories } from '../../src/lib/rules/apply';
import { evaluate } from '../../src/lib/rules/evaluate';
import { MemoryStore } from '../../src/lib/store/memory';
import { exclusionKey, suggestRules } from '../../src/lib/suggest';

const FIXTURE = new Uint8Array(readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url)));

async function folder() {
  const f = new DataFolder(new MemoryStore(), 'handy', undefined, async () => {});
  await f.load();
  await f.register('Handy');
  await f.import((await previewImport(FIXTURE, 'DKB.csv', f.state.transactions, f.state.files)).plan);
  return f;
}
const byDate = (f: DataFolder, d: string) => [...f.state.transactions.values()].find((t) => t.date === d)!.id;

function suggestions(f: DataFolder) {
  const st = f.state;
  const rules = compileRules(st.rules);
  const eff = effectiveCategories(st.transactions.values(), st.tx, rules);
  const ruleCat = (t: { row: object }) => rules.find((r) => r.node && evaluate(r.node, { row: t.row }))?.entry.category ?? null;
  return suggestRules([...st.transactions.values()], st.tx, eff, ruleCat, st.exclusions);
}

describe('rule suggestions', () => {
  it('proposes the most stable shared field for manual categorizations', async () => {
    const f = await folder();
    await f.categorize(byDate(f, '2026-01-01'), 'Wohnen');
    await f.categorize(byDate(f, '2026-02-01'), 'Wohnen');
    expect(suggestions(f)).toEqual([
      { when: 'mandatsreferenz is "MREF-1010101"', category: 'Wohnen', field: 'mandatsreferenz', value: 'MREF-1010101', covers: 2, adds: 2 },
    ]);
  });

  it('never proposes a rule that hits a different manual category, or one that only repeats a single choice', async () => {
    const f = await folder();
    await f.categorize(byDate(f, '2026-01-01'), 'Wohnen');
    await f.categorize(byDate(f, '2026-02-01'), 'Miete');
    await f.categorize(byDate(f, '2026-05-29'), 'Karte');
    expect(suggestions(f)).toEqual([]);
  });

  it('skips excluded fragments and what a rule already covers', async () => {
    const f = await folder();
    await f.categorize(byDate(f, '2026-01-01'), 'Wohnen');
    await f.record([{ type: 'exclusion', field: 'mandatsreferenz', value: 'mref-1010101' }]);
    expect(f.state.exclusions.has(exclusionKey('mandatsreferenz', 'MREF-1010101'))).toBe(true);
    expect(suggestions(f)[0]).toMatchObject({ field: 'glaeubiger_id', value: 'DE876' });
    await f.setRule({ rule: 'r1', when: 'iban is "DE987"', category: 'Wohnen', comment: '', pos: 0 });
    expect(suggestions(f)).toEqual([]);
  });
});
