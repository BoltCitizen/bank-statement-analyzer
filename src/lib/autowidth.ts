/**
 * "Breiten automatisch" (Vincent, 2026-12-28): the widths of a transaction list's columns with which all its rows
 * together are the least high. Pure: the text measure comes from the caller (TxTable), all sizes are in px.
 */

/** One text of a cell: a cell stacks its texts (Kommentar has one per note). `lead`: room its symbol takes beside it. */
export interface AutoText {
  text: string;
  lead?: number;
}

export interface AutoColumn {
  key: string;
  /** Doesn't share the room: dates, amounts and the like always get what their content needs on one line. */
  fixed: boolean;
  /** Its share of room nobody needs. */
  grow: number;
  /** What its header needs; at least this wide where the room allows it. */
  head: number;
  /** Its default smallest width: what the list scrolls sideways with when the columns don't fit its box. */
  min: number;
  /** One line's height. */
  line: number;
  /** Width of a piece of text on one line. */
  measure(text: string): number;
  /** The texts of each row. */
  cells: AutoText[][];
}

export interface AutoRoom {
  /** Room for the columns themselves (without gaps and padding). */
  box: number;
  /** The widths' step. */
  step: number;
  /** No text column gets narrower than this, unless its content needs less. */
  floor: number;
  /** A row's height is at least `rowMin`, else its highest cell and `rowPad`. */
  rowMin: number;
  rowPad: number;
  /** The widths shown now: they stay as long as new ones would save less than 1 % of the height, so an edit moves nothing. */
  keep?: Readonly<Record<string, number>> | null;
}

/** The browser rounds glyphs a little differently from the measure. */
const SLACK = 1;

interface Piece {
  w: number;
  space: boolean;
}

/** Where a line can break: at spaces and after hyphens, like the browser. */
function pieces(text: string, measure: (s: string) => number): Piece[] {
  return (text.match(/\s+|[^\s-]*-+|[^\s-]+/g) ?? []).map((s) => ({ w: measure(s), space: /^\s/.test(s) }));
}

/** On how many lines the pieces stand at a width; a piece wider than a line breaks inside (overflow-wrap: anywhere). */
function lineCount(ps: Piece[], width: number): number {
  let lines = 1;
  let x = 0;
  let gap = 0; // spaces before the next piece: they take room only when it stays on the line
  for (const p of ps) {
    if (p.space) {
      gap += p.w;
      continue;
    }
    if (x && x + gap + p.w > width) {
      lines++;
      x = 0;
    } else x += gap;
    gap = 0;
    x += p.w;
    if (x > width) {
      const more = Math.ceil(x / width) - 1;
      lines += more;
      x -= more * width;
    }
  }
  return lines;
}

/** Lines of a text at a width. */
export function linesAt(text: string, width: number, measure: (s: string) => number): number {
  return lineCount(pieces(text, measure), width);
}

/** What a word broken inside costs, in px: little against a line, so it only decides between widths about as low. */
const BROKEN = 1;

/** From this many rows on every second, third … row stands for the others: thousands more change next to nothing. */
const SAMPLE = 1000;

interface Cells {
  /** Each row's cell height. */
  high: Float32Array;
  /** How many words break inside, in all rows. */
  broken: number;
}

/** Heights of a column's cells (of every `stride`th row) by its width, worked out once per width; equal cells share theirs. */
function heights(c: AutoColumn, stride: number): { need: number; at(width: number): Cells } {
  const index = new Map<string, number>();
  const parts: { ps: Piece[]; w: number; lead: number }[][] = [];
  let need = c.head;
  const of: number[] = [];
  c.cells.forEach((cell, r) => {
    if (r % stride) {
      // What the content needs counts every row.
      for (const t of cell) if (t.text) need = Math.max(need, pieces(t.text, c.measure).reduce((s, p) => s + p.w, 0) + (t.lead ?? 0) + SLACK);
      return;
    }
    const key = cell.map((t) => `${t.lead ?? 0}\t${t.text}`).join('\n');
    let i = index.get(key);
    if (i === undefined) {
      i = parts.length;
      index.set(key, i);
      const ts = cell.filter((t) => t.text || t.lead).map((t) => {
        const ps = pieces(t.text, c.measure);
        return { ps, w: ps.reduce((s, p) => s + p.w, 0), lead: t.lead ?? 0 };
      });
      for (const t of ts) need = Math.max(need, t.w + t.lead + SLACK);
      parts.push(ts);
    }
    of.push(i);
  });
  const cache = new Map<number, Cells>();
  return {
    need,
    at(width) {
      let out = cache.get(width);
      if (!out) {
        const each = parts.map((ts) => ts.reduce((s, t) => s + (t.w + t.lead + SLACK <= width ? 1 : lineCount(t.ps, Math.max(1, width - t.lead - SLACK))), 0) * c.line);
        const cuts = parts.map((ts) => ts.reduce((s, t) => s + (t.w + t.lead + SLACK <= width ? 0 : t.ps.filter((p) => p.w > width - t.lead - SLACK).length), 0));
        out = { high: Float32Array.from(of, (i) => each[i]!), broken: of.reduce((s, i) => s + cuts[i]!, 0) };
        cache.set(width, out);
      }
      return out;
    },
  };
}

/**
 * The widths (px, by key). The columns fill the box; only when they can't, even at their smallest, the list keeps the
 * width it has without this function and scrolls sideways (the phone), never wider than its content needs. From two
 * sensible starts, room moves from one text column to another as long as the rows get lower; what makes no difference
 * stays as it is, so columns never shrink for nothing. The same rows and room always give the same widths (but `keep`).
 */
export function autoWidths(cols: AutoColumn[], room: AutoRoom): Record<string, number> {
  const { step } = room;
  const up = (w: number) => Math.ceil(w / step - 1e-6) * step;
  const stride = Math.ceil((cols[0]?.cells.length ?? 0) / SAMPLE) || 1;
  const hs = cols.map((c) => heights(c, stride));
  const need = hs.map((h) => up(h.need));
  const flex = cols.map((_, i) => i).filter((i) => !cols[i]!.fixed);
  const widths = cols.map((c, i) => (c.fixed ? need[i]! : 0));
  const fixed = widths.reduce((s, w) => s + w, 0);
  const named = () => Object.fromEntries(cols.map((c, i) => [c.key, widths[i]!]));
  if (!flex.length) return named();

  const sum = (of: (i: number) => number) => flex.reduce((s, i) => s + of(i), 0);
  const tight = (i: number) => Math.min(need[i]!, up(room.floor));
  const wide = (i: number) => Math.min(need[i]!, up(Math.max(room.floor, cols[i]!.head)));
  let rest = room.box - fixed;
  if (sum(tight) > rest) {
    const usual = cols.reduce((s, c) => s + Math.max(c.min, 0), 0) - fixed;
    rest = Math.max(rest, sum(tight), Math.min(usual, sum((i) => need[i]!)));
  }
  const low = sum(wide) <= rest ? wide : tight;
  const n = Math.ceil(cols[0]!.cells.length / stride);

  /** All rows' height, and a little for every broken word. */
  const height = (at: number[]): number => {
    const h = flex.map((i, k) => hs[i]!.at(at[k]!));
    let total = BROKEN * h.reduce((s, x) => s + x.broken, 0);
    for (let r = 0; r < n; r++) {
      let most = 0;
      for (const { high } of h) if (high[r]! > most) most = high[r]!;
      total += Math.max(room.rowMin, most + room.rowPad);
    }
    return total;
  };
  /** Whole steps from the smallest widths up by weight, none wider than its content; the room left over by share. */
  const start = (weight: (i: number) => number): number[] => {
    const at = flex.map(low);
    let left = Math.floor((rest - at.reduce((s, w) => s + w, 0)) / step + 1e-6);
    for (; left > 0; left--) {
      let best = -1;
      flex.forEach((i, k) => {
        if (at[k]! < need[i]! && (best < 0 || at[k]! / weight(i) < at[best]! / weight(flex[best]!))) best = k;
      });
      if (best < 0) break;
      at[best]! += step;
    }
    return at;
  };
  // The height falls in steps, in a short list few and far apart: small amounts of room are all tried, large ones coarsely.
  const sizes = n <= 100 ? Array.from({ length: 48 }, (_, i) => i + 1) : [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];
  const improve = (at: number[]): number => {
    let best = height(at);
    for (let better = true; better; ) {
      better = false;
      for (let from = 0; from < flex.length; from++) {
        for (let to = 0; to < flex.length; to++) {
          if (from === to) continue;
          const [a, b] = [at[from]!, at[to]!];
          let move = 0;
          for (const size of sizes) {
            if (a - size * step < low(flex[from]!) - 1e-6 || b + (size - 1) * step >= need[flex[to]!]!) continue;
            at[from] = a - size * step;
            at[to] = b + size * step;
            const h = height(at);
            if (h < best) [best, move] = [h, size];
          }
          at[from] = a - move * step;
          at[to] = b + move * step;
          if (move) better = true;
        }
      }
    }
    return best;
  };

  let at = start((i) => Math.max(cols[i]!.grow, 0.5));
  let best = improve(at);
  const other = start((i) => need[i]!);
  const otherBest = improve(other);
  if (otherBest < best) [at, best] = [other, otherBest];
  // What is left (less than a step, or room nobody needs) goes to the text columns by their share.
  const left = rest - at.reduce((s, w) => s + w, 0);
  const grows = sum((i) => Math.max(cols[i]!.grow, 0.5));
  flex.forEach((i, k) => (widths[i] = at[k]! + (Math.max(left, 0) * Math.max(cols[i]!.grow, 0.5)) / grows));

  const { keep } = room;
  if (keep && cols.length === Object.keys(keep).length && cols.every((c, i) => keep[c.key] !== undefined && (!c.fixed || keep[c.key]! >= hs[i]!.need))) {
    const total = (w: (i: number) => number) => cols.reduce((s, _, i) => s + w(i), 0);
    const same = Math.abs(total((i) => keep[cols[i]!.key]!) - total((i) => widths[i]!)) < step;
    if (same && height(flex.map((i) => keep[cols[i]!.key]!)) <= best * 1.01) return { ...keep };
  }
  return named();
}
