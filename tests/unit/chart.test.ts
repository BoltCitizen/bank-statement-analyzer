import { beforeEach, describe, expect, it } from 'vitest';
import { amountTicks, bucketAt, buckets, sums, timeTicks, mean, ownParts, stack } from '../../src/lib/chart';
import { distance, freeSlot, oklab, slotColor } from '../../src/lib/chartcolors';
import { ChartView } from '../../src/lib/chartview.svelte';
import type { Transaction } from '../../src/lib/transactions';

const wide = { from: '2000-01-01', to: '2099-12-31' };
const tx = (date: string, amountCents: number) => ({ id: date + amountCents, date, amountCents }) as Transaction;

describe('the time axis', () => {
  it('has every unit once, without gaps, also those without bookings', () => {
    expect(buckets('month', '2025-11-15', '2026-02-10', wide).map((b) => b.label)).toEqual(['Nov 2025', 'Dez 2025', 'Jan 2026', 'Feb 2026']);
    expect(buckets('quarter', '2025-11-15', '2026-02-10', wide).map((b) => b.label)).toEqual(['Q4 2025', 'Q1 2026']);
    expect(buckets('year', '2025-11-15', '2026-02-10', wide).map((b) => b.label)).toEqual(['2025', '2026']);
    expect(buckets('week', '2025-12-29', '2026-01-11', wide).map((b) => b.label)).toEqual(['KW 1 2026', 'KW 2 2026']);
    expect(buckets('day', '2026-02-27', '2026-03-01', wide).map((b) => b.label)).toEqual(['27.02.2026', '28.02.2026', '01.03.2026']);
  });

  it('marks units that are only partly in the Zeitraum or in the bookings', () => {
    const list = buckets('month', '2026-01-02', '2026-03-20', { from: '2025-12-27', to: '2026-03-19' });
    expect(list.map((b) => b.part)).toEqual([null, null, { from: '2026-03-01', to: '2026-03-20' }]);
    expect(buckets('quarter', '2026-02-01', '2026-06-30', { from: '2026-02-01', to: '2026-06-30' }).map((b) => b.part)).toEqual([{ from: '2026-02-01', to: '2026-03-31' }, null]);
  });

  it('finds a day and adds up only what lies in the Zeitraum', () => {
    const list = buckets('month', '2026-01-10', '2026-03-31', wide);
    expect(['2026-01-31', '2026-02-01', '2025-12-31', '2026-04-01'].map((d) => bucketAt(list, d))).toEqual([0, 1, -1, -1]);
    const t = [tx('2026-01-05', -999), tx('2026-01-10', -100), tx('2026-01-31', -50), tx('2026-03-01', 20)];
    expect(sums(t, list, '2026-01-10', '2026-03-31')).toEqual([-150, 0, 20]);
    expect(sums(t, list, '2026-01-10', '2026-03-31', () => ({ factor: 2, estimated: false }))).toEqual([-300, 0, 40]);
  });

  it('names as many units as fit, years and quarters first', () => {
    const list = buckets('month', '2024-02-01', '2026-12-31', wide);
    expect(timeTicks('month', list, 4).map((i) => list[i]!.label)).toEqual(['Jan 2025', 'Jan 2026']);
    expect(timeTicks('month', list, 12).map((i) => list[i]!.label)[0]).toBe('Apr 2024');
    expect(timeTicks('year', buckets('year', '2024-01-01', '2026-12-31', wide), 10)).toEqual([0, 1, 2]);
    expect(timeTicks('month', buckets('month', '2026-02-01', '2026-03-31', wide), 1)).toEqual([0]);
  });
});

it('the amount axis has round values, 0 and room for every value', () => {
  expect(amountTicks(0, 128_000)).toEqual([0, 500, 1000, 1500]);
  expect(amountTicks(-128_000, 0)).toEqual([-1500, -1000, -500, 0]);
  expect(amountTicks(-90_000, 265_000)).toEqual([-1000, 0, 1000, 2000, 3000]);
  expect(amountTicks(0, 0)).toEqual([0, 1]);
  expect(amountTicks(0, 100)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
});

describe('colours (Vincent, 2027-01-02)', () => {
  it('are all different, in both themes, far beyond the palette', () => {
    const all = Array.from({ length: 30 }, (_, i) => slotColor(i));
    for (const theme of ['light', 'dark'] as const) {
      expect(new Set(all.map((c) => c[theme])).size).toBe(30);
      const min = (n: number) => Math.min(...all.slice(0, n).flatMap((a, i) => all.slice(0, i).map((b) => distance(oklab(a[theme]), oklab(b[theme])))));
      expect(min(8)).toBeGreaterThan(0.06);
      expect(min(20)).toBeGreaterThan(0.05);
    }
  });

  it('a new line takes the free palette colour farthest from those in use, then the next ones', () => {
    expect(freeSlot([])).toBe(0);
    const used: number[] = [];
    for (let i = 0; i < 12; i++) used.push(freeSlot(used));
    expect(new Set(used.slice(0, 8))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
    expect(used.slice(8)).toEqual([8, 9, 10, 11]);
  });
});

describe('the chosen categories', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  });

  it('keep their colour until they are taken out', () => {
    const v = new ChartView();
    for (const k of ['A', 'B', 'C']) v.toggle(k);
    const before = new Map(v.picked);
    v.toggle('B');
    v.toggle('D');
    expect(v.picked.get('A')).toBe(before.get('A'));
    expect(v.picked.get('C')).toBe(before.get('C'));
    expect([...v.picked.keys()]).toEqual(['A', 'C', 'D']);
    expect(new Set(v.picked.values()).size).toBe(3);
  });

  it('come back with their colours, and a broken memory is ignored', () => {
    const v = new ChartView();
    v.toggle('A');
    v.toggle('B');
    v.step = 'quarter';
    v.form = 'bars';
    v.save();
    const again = new ChartView();
    expect([...again.picked]).toEqual([...v.picked]);
    expect(again.step).toBe('quarter');
    expect(again.form).toBe('bars');
    store.set('bsa.charts', '{"picked":[["A","x"],3],"step":"nix"}');
    expect(new ChartView().picked.size).toBe(0);
    expect(new ChartView().step).toBe('month');
  });

  it('follow a renamed category, and end in one that has a line already', () => {
    const v = new ChartView();
    for (const k of ['Wohnen', '\u0000Wohnen › Ohne Unterkategorie', 'Essen']) v.toggle(k);
    const slot = v.picked.get('Wohnen');
    v.follow((c) => (c === 'Wohnen' ? 'Haus' : c));
    expect([...v.picked.keys()]).toEqual(['Haus', '\u0000Haus › Ohne Unterkategorie', 'Essen']);
    expect(v.picked.get('Haus')).toBe(slot);
    v.follow((c) => (c === 'Haus' ? 'Essen' : c));
    expect([...v.picked.keys()]).toEqual(['\u0000Essen › Ohne Unterkategorie', 'Essen']);
  });
});

describe('Balken', () => {
  it('count nothing twice: a category without what a chosen one below it shows', () => {
    const own = ownParts([
      { path: 'Freizeit', values: [-100, -30] },
      { path: 'Freizeit › Urlaub', values: [-80, 0] },
      { path: 'Freizeit › Urlaub › Hotel', values: [-50, 0] },
      { path: 'Freizeitpark', values: [-7, -7] },
    ]);
    expect(own.map((o) => o.values)).toEqual([[-20, -30], [-30, 0], [-50, 0], [-7, -7]]);
    expect(own.map((o) => o.rest)).toEqual([true, true, false, false]);
  });

  it('pile up above and below 0 separately', () => {
    expect(stack([[10, -5], [-3, -2], [4, 1]])).toEqual([[[0, 10], [0, -5]], [[0, -3], [-5, -7]], [[10, 14], [0, 1]]]);
  });
});

it('the mean counts whole units only, empty ones as 0', () => {
  const b = (part: boolean) => ({ from: '', to: '', label: '', part: part ? { from: '', to: '' } : null });
  expect(mean([-900, 0, -300, -10], [b(false), b(false), b(false), b(true)])).toBe(-400);
  expect(mean([-10], [b(true)])).toBe(-10);
  expect(mean([], [])).toBeNull();
});
