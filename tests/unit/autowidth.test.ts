import { describe, expect, it } from 'vitest';
import { autoWidths, linesAt, type AutoColumn, type AutoRoom } from '../../src/lib/autowidth';

const measure = (s: string) => s.length * 10;
const col = (key: string, texts: string[], o: Partial<AutoColumn> = {}): AutoColumn => ({ key, fixed: false, grow: 1, head: 40, min: 100, line: 20, measure, cells: texts.map((text) => [{ text }]), ...o });
const room = (box: number, o: Partial<AutoRoom> = {}): AutoRoom => ({ box, step: 10, floor: 60, rowMin: 48, rowPad: 16, ...o });
const total = (w: Record<string, number>) => Object.values(w).reduce((s, x) => s + x, 0);
/** Height of all rows at some widths, with the 1 px the widths keep free. */
const height = (cols: AutoColumn[], w: Record<string, number>) =>
  cols[0]!.cells.reduce((s, _, r) => s + Math.max(48, 16 + Math.max(...cols.map((c) => 20 * linesAt(c.cells[r]![0]!.text, w[c.key]! - 1, measure)))), 0);

describe('lines', () => {
  it('breaks at spaces and after hyphens, and inside a word longer than the line', () => {
    expect(linesAt('aaaa bbbb', 90, measure)).toBe(1);
    expect(linesAt('aaaa bbbb', 80, measure)).toBe(2);
    expect(linesAt('aaaa-bbbb', 60, measure)).toBe(2);
    expect(linesAt('aaaabbbbcc', 40, measure)).toBe(3);
    expect(linesAt('', 40, measure)).toBe(1);
  });
});

describe('"Breiten automatisch" (Vincent, 2026-12-28)', () => {
  it('gives the room to the column whose text needs it, and fills the box', () => {
    const cols = [col('date', ['01.01.2026', '02.01.2026'], { fixed: true, grow: 0 }), col('party', ['Laden', 'Kiosk']), col('purpose', ['Ein recht langer Zweck mit vielen Worten', 'Kurz'])];
    const w = autoWidths(cols, room(600));
    expect(w.date).toBe(110); // one line, a step above its 100
    expect(w.purpose).toBeGreaterThan(400);
    expect(height(cols, w)).toBe(96);
    expect(total(w)).toBeCloseTo(600);
  });

  it('is as low as the best of all possible widths', () => {
    const words = ['Miete', 'Strom', 'Versicherung', 'Rechnung', 'Kundennummer', 'Abo', 'Einkauf', 'und'];
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const text = (max: number) => Array.from({ length: 1 + next(max) }, () => words[next(words.length)]).join(' ');
    for (let round = 0; round < 20; round++) {
      const cols = [3, 9, 5].map((max, i) => col(`c${i}`, Array.from({ length: 12 }, () => text(max))));
      const got = height(cols, autoWidths(cols, room(600)));
      let best = Infinity;
      for (let a = 60; a <= 480; a += 10) for (let b = 60; a + b <= 540; b += 10) best = Math.min(best, height(cols, { c0: a, c1: b, c2: 600 - a - b }));
      expect(got).toBeLessThanOrEqual(best * 1.03);
    }
  });

  it('scrolls sideways only when even the smallest widths are too wide, and then no wider than without it', () => {
    const cols = ['a', 'b', 'c'].map((k) => col(k, ['Ein langer Text mit vielen Worten darin']));
    expect(total(autoWidths(cols, room(200)))).toBeCloseTo(200);
    expect(total(autoWidths(cols, room(150)))).toBeCloseTo(300);
    const short = ['a', 'b', 'c'].map((k) => col(k, ['Kurz123'])); // 71 px each: no wider than the content
    expect(total(autoWidths(short, room(150)))).toBeCloseTo(240);
  });

  it('keeps the widths shown while new ones would save next to nothing', () => {
    const cols = [col('a', ['Kurz', 'Kurz']), col('b', ['Auch kurz', 'Kurz'])];
    const keep = { a: 250, b: 350 };
    expect(autoWidths(cols, room(600, { keep }))).toEqual(keep);
    expect(autoWidths(cols, room(500, { keep }))).not.toEqual(keep); // another room
    const long = [col('a', ['Kurz', 'Kurz']), col('b', ['Ein Text, der jetzt viel mehr Platz braucht als eben', 'Kurz'])];
    expect(autoWidths(long, room(600, { keep })).b).toBeGreaterThan(500);
  });
});
