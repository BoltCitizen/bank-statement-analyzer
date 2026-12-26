import { describe, expect, it } from 'vitest';
import { DataFolder, OTHER_DEVICE, OTHER_WINDOW, type Windows } from '../../src/lib/folder';
import { MemoryStore } from '../../src/lib/store/memory';
import { cleanScreen } from '../../src/lib/screen';

/** Two windows of the app in one browser: the same device, the same log, one shared memory of the last seq. */
async function twoWindows() {
  const store = new MemoryStore();
  const shared = { device: 'laptop', seq: 0 };
  let tail: Promise<unknown> = Promise.resolve();
  const windows: Windows = {
    alone: (run) => {
      const p = tail.then(run);
      tail = p.catch(() => undefined);
      return p;
    },
    last: async () => ({ ...shared }),
    wrote: async (seq) => void (shared.seq = seq),
  };
  const open = async () => {
    const f = new DataFolder(store, 'laptop', undefined, async () => {});
    await f.load({ expectSeq: shared.seq });
    f.windows = windows;
    return f;
  };
  const a = await open();
  await a.register('Laptop');
  const b = await open();
  const reopened = async () => (await open()).state;
  return { a, b, shared, reopened };
}

describe('two windows of the app', () => {
  it('a window behind the other one never writes over its lines', async () => {
    const { a, b, reopened } = await twoWindows();
    await a.categorize('t1', 'Miete');
    await expect(b.categorize('t2', 'Reisen')).rejects.toThrow(OTHER_WINDOW);
    expect((await reopened()).tx.get('t1')?.category).toBe('Miete');
  });

  it('after catching up both changes are kept, in both directions', async () => {
    const { a, b, reopened } = await twoWindows();
    await a.categorize('t1', 'Miete');
    expect(await b.catchUp()).toBe(true);
    expect(b.state.tx.get('t1')?.category).toBe('Miete');
    await b.categorize('t2', 'Reisen');
    expect(await a.catchUp()).toBe(true);
    expect(await a.catchUp()).toBe(false);
    await a.categorize('t3', 'Strom');
    const st = await reopened();
    expect(['t1', 't2', 't3'].map((t) => st.tx.get(t)?.category)).toEqual(['Miete', 'Reisen', 'Strom']);
  });

  it('two writes at the same moment: one is saved, the other refused, none lost silently', async () => {
    const { a, b, reopened } = await twoWindows();
    const done = await Promise.allSettled([a.categorize('t1', 'Miete'), b.categorize('t2', 'Reisen')]);
    expect(done.map((d) => d.status)).toEqual(['fulfilled', 'rejected']);
    expect((await reopened()).tx.get('t1')?.category).toBe('Miete');
  });

  it('"Rückgängig" still takes back only this window\'s own step after catching up', async () => {
    const { a, b, reopened } = await twoWindows();
    await b.categorize('t2', 'Reisen');
    await a.catchUp();
    await a.categorize('t1', 'Miete');
    await b.catchUp();
    await b.undo();
    const st = await reopened();
    expect(st.tx.get('t1')?.category).toBe('Miete');
    expect(st.tx.get('t2')?.category ?? null).toBe(null);
  });

  it('writes nothing once this browser goes on as another device', async () => {
    const { a, shared } = await twoWindows();
    shared.device = 'handy';
    await expect(a.categorize('t1', 'Miete')).rejects.toThrow(OTHER_DEVICE);
  });
});

it('the remembered screen keeps only values of the expected type', () => {
  expect(cleanScreen(null)).toEqual({});
  expect(cleanScreen({ view: 'stats', statOpen: 3, statBack: ['A', 1], periodStep: 'x', groupMode: 'nix', cleaning: 1 })).toMatchObject({
    view: 'stats', statOpen: null, statBack: ['A'], periodStep: 0, groupMode: undefined, cleaning: false, skipped: [],
  });
});
