import { describe, expect, it } from 'vitest';
import { DataFolder } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { upgrade, upgradeContext } from '../../src/lib/log/format';
import { LOG_FORMAT, type LogEntry } from '../../src/lib/log/types';

// Synthetic Python state files, as the migration keeps them (log/types.ts MigrationEntry).
const RULES = `version = 1

[[rules]]
id = "r_0001"
when = '''
v contains "Fitness"
'''
category = "Freizeit · Sport & Gesundheit"
`;
const MANUAL = 'uid,category,mc_comment\nu1,Ausgaben · BVE,\n';

const base = { device: 'pc', ts: '2026-12-01T10:00:00.000Z' };
let seq = 0;
const line = (e: Record<string, unknown>) => {
  seq++;
  return { ...base, id: `pc:${seq}`, seq, action: `pc:${seq}`, ...e } as unknown as LogEntry;
};

/** Format-1 lines (no "v"), as written before 2026-12-08: names in the old enforced spelling. */
function formatOneLog(): LogEntry[] {
  seq = 0;
  return [
    line({ type: 'device', name: 'PC' }),
    line({ type: 'migration', files: { 'rules.toml': RULES, 'manual_categories.csv': MANUAL }, report: [] }),
    line({ type: 'rule', rule: 'r_0001', when: 'verwendungszweck contains "Fitness"', category: 'Freizeit · Sport-&-Gesundheit', comment: '', pos: 0, migrated: true }),
    line({ type: 'categorize', tx: 't1', category: 'Ausgaben · Bve', prev: null, migrated: true }),
    // Made in the app after the migration: chosen from the list, a sub-category below a migrated one, a new one.
    line({ type: 'categorize', tx: 't2', category: 'Ausgaben · Bve', prev: null }),
    line({ type: 'categorize', tx: 't3', category: 'Freizeit · Sport-&-Gesundheit · Yoga-Kurs', prev: null }),
    line({ type: 'categorize', tx: 't4', category: 'Haus-Und-Garten', prev: null }),
    line({ type: 'categoryNote', category: 'Ausgaben · Bve', note: 'Beitrag' }),
  ];
}

describe('log format 1 → 2: category names get their spelling back', () => {
  it('takes the spelling of the Python files kept with the migration', () => {
    const lines = formatOneLog();
    const ctx = upgradeContext(lines);
    const up = lines.map((e) => upgrade(e, ctx));
    expect(up.every((e) => e.v === LOG_FORMAT)).toBe(true);
    const cat = (i: number) => (up[i] as { category: string }).category;
    expect(cat(2)).toBe('Freizeit › Sport & Gesundheit');
    expect(cat(3)).toBe('Ausgaben › BVE');
    expect(cat(4)).toBe('Ausgaben › BVE');
    // Below a migrated name only the known levels change; the app's own level keeps its spelling.
    expect(cat(5)).toBe('Freizeit › Sport & Gesundheit › Yoga-Kurs');
    // Not from the Python app: unknown how it was typed, so it stays ("Name ändern" in Auswertung changes it).
    expect(cat(6)).toBe('Haus-Und-Garten');
    expect(cat(7)).toBe('Ausgaben › BVE');
  });

  it('leaves names alone without a migration', () => {
    const lines = formatOneLog().filter((e) => e.type !== 'migration');
    const up = lines.map((e) => upgrade(e, upgradeContext(lines)));
    expect((up[1] as { category: string }).category).toBe('Freizeit › Sport-&-Gesundheit');
  });

  it('never upgrades a line of the current format', () => {
    const lines = [...formatOneLog(), line({ type: 'categorize', tx: 't5', category: 'Ausgaben › Bve', prev: null, v: LOG_FORMAT })];
    const ctx = upgradeContext(lines);
    expect((upgrade(lines.at(-1)!, ctx) as { category: string }).category).toBe('Ausgaben › Bve');
  });

  it('merges with the new spelling and writes the old lines back unchanged', async () => {
    const store = new MemoryStore();
    const old = formatOneLog()
      .map((e) => JSON.stringify(e) + '\n')
      .join('');
    await store.write('log/pc.jsonl', old);
    const f = new DataFolder(store, 'pc', () => new Date('2026-12-08T10:00:00Z'), async () => {});
    await f.load();
    expect(f.state.tx.get('t1')?.category).toBe('Ausgaben › BVE');
    expect(f.state.rules[0]?.category).toBe('Freizeit › Sport & Gesundheit');
    expect(f.state.categoryNotes.get('Ausgaben › BVE')).toBe('Beitrag');
    await f.categorize('t6', 'Ausgaben › BVE');
    const text = (await store.read('log/pc.jsonl'))!;
    expect(text.startsWith(old)).toBe(true);
    const last = JSON.parse(text.trim().split('\n').at(-1)!);
    expect(last).toMatchObject({ type: 'categorize', tx: 't6', category: 'Ausgaben › BVE', v: LOG_FORMAT });
  });
});

describe('log format 3 → 4: "›" between the levels (Vincent, 2026-12-16)', () => {
  const three = (e: Record<string, unknown>) => line({ ...e, v: 3 });
  it('gives every category a line names the new separator', () => {
    seq = 0;
    const lines = [
      three({ type: 'categorize', tx: 't1', category: 'Ausgaben · Wohnen', prev: null }),
      three({ type: 'categorize', tx: 't2', category: null, prev: null }),
      three({ type: 'rule', rule: 'r1', when: 'v contains "Miete"', category: 'Ausgaben · Wohnen · Miete', comment: '', pos: 0 }),
      three({ type: 'categoryNote', category: 'Ausgaben · Wohnen', note: 'Dr. Muster' }),
      three({ type: 'categoryNumber', category: 'Ausgaben · Wohnen', n: 2 }),
      three({ type: 'categoryVorgang', category: 'Ausgaben · Urlaub · Teneriffa 2026', state: 'closed' }),
      three({ type: 'check', tx: 't1', checked: true, category: 'Ausgaben · Wohnen' }),
      three({ type: 'check', tx: 't2', checked: false }),
      three({ type: 'view', table: { columns: [], filters: { category: { kind: 'choice', values: ['Ausgaben · Wohnen', 'Einnahmen'], none: false } } } }),
      // A "›" typed into a Name before 2026-12-16 must not split it.
      three({ type: 'categorize', tx: 't3', category: 'Freizeit · A › B', prev: null }),
    ];
    const up = lines.map((e) => upgrade(e)) as unknown as Record<string, unknown>[];
    expect(up.every((e) => e['v'] === LOG_FORMAT)).toBe(true);
    expect(up.map((e) => e['category'])).toEqual([
      'Ausgaben › Wohnen',
      null,
      'Ausgaben › Wohnen › Miete',
      'Ausgaben › Wohnen',
      'Ausgaben › Wohnen',
      'Ausgaben › Urlaub › Teneriffa 2026',
      'Ausgaben › Wohnen',
      undefined,
      undefined,
      'Freizeit › A - B',
    ]);
    expect((up[8] as { table: { filters: { category: { values: string[] } } } }).table.filters.category.values).toEqual(['Ausgaben › Wohnen', 'Einnahmen']);
  });

  it('lets a Name hold "·" and "." once written in format 4', async () => {
    seq = 0;
    const store = new MemoryStore();
    const old = [three({ type: 'device', name: 'PC' }), three({ type: 'categorize', tx: 't1', category: 'Ausgaben · Arzt', prev: null })]
      .map((e) => JSON.stringify(e) + '\n')
      .join('');
    await store.write('log/pc.jsonl', old);
    const f = new DataFolder(store, 'pc', () => new Date('2026-12-16T10:00:00Z'), async () => {});
    await f.load();
    expect(f.state.tx.get('t1')?.category).toBe('Ausgaben › Arzt');
    await f.categorize('t2', 'Ausgaben › Dr. Muster · Praxis');
    const text = (await store.read('log/pc.jsonl'))!;
    expect(text.startsWith(old)).toBe(true);
    expect(f.state.tx.get('t2')?.category).toBe('Ausgaben › Dr. Muster · Praxis');
  });
});

describe('retired line types', () => {
  it('skips an old "case" line of Erstattungen (Vincent, 2026-12-08) and keeps it in the file', async () => {
    seq = 0;
    const store = new MemoryStore();
    const old = [
      line({ type: 'device', name: 'PC', v: 3 }),
      line({ type: 'case', cid: 'c_pc_2', name: 'Reise', expenses: ['t1'], reimbursements: ['t2'], expected: null, closed: false, v: 3 }),
    ]
      .map((e) => JSON.stringify(e) + '\n')
      .join('');
    await store.write('log/pc.jsonl', old);
    const f = new DataFolder(store, 'pc', () => new Date('2026-12-08T10:00:00Z'), async () => {});
    await f.load();
    expect(Object.keys(f.state)).not.toContain('cases');
    await f.categorize('t1', 'Ausgaben › Urlaub');
    const text = (await store.read('log/pc.jsonl'))!;
    expect(text.startsWith(old)).toBe(true);
    expect(f.state.tx.get('t1')?.category).toBe('Ausgaben › Urlaub');
  });
});
