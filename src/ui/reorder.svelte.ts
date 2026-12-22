import { tick } from 'svelte';
import type { Where } from '../lib/order';
import { levelOf, type Place } from '../lib/categorynumbers';
import { CATEGORY_SEP, joinCategory, parentOf } from '../lib/names';

/**
 * Sorting a list by its grip (App-Präferenzen, Vincent 2026-12-03; for Regeln 2026-12-08, Material: "Griff ziehen,
 * auch am Handy"): the grip on the right of a row is dragged with finger or mouse; the row follows the pointer and
 * the others move aside. Near the top or bottom of the window the page scrolls along. On the keyboard, ↑/↓ on the
 * grip move the row one place among the shown ones. A long press stays with selection mode. Dragging a selected row
 * moves all selected ones as one block.
 *
 * The rows are the list's direct children with data-key; each one renders with transform: translateY(shift(key)).
 */
/** The nearest box around the element that scrolls it up and down now; null: the page. */
export function scrollParent(el: HTMLElement | null | undefined): HTMLElement | null {
  for (let e = el?.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
    const o = getComputedStyle(e).overflowY;
    if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return e;
  }
  return null;
}

export class Reorder {
  /** The key of the row being dragged, and how far it is from where it started. */
  dragging = $state<string | null>(null);
  dy = $state(0);
  /** The other rows' offsets while dragging (they move aside), by key. */
  shifts = $state.raw<Record<string, number>>({});
  /** True from the drop until the list has its new order: no transition, so nothing jumps. */
  dropping = $state(false);

  protected list: () => HTMLElement | null | undefined;
  /** The element that scrolls the list (a layer's content), else the page. */
  protected scroller: () => HTMLElement | null | undefined;
  private onmove: (ids: ReadonlySet<string>, target: string, where: Where) => Promise<void> | void;
  protected run: {
    pointer: number;
    grip: HTMLElement;
    startY: number;
    clientY: number;
    /** Where the pointer started and is sideways (the tree takes the level from it). */
    startX: number;
    clientX: number;
    from: number;
    keys: string[];
    rects: { top: number; h: number }[];
    moving: ReadonlySet<string>;
    target: string | null;
    where: Where;
    frame: number;
  } | null = null;

  constructor(
    list: () => HTMLElement | null | undefined,
    onmove: (ids: ReadonlySet<string>, target: string, where: Where) => Promise<void> | void,
    /** The box that scrolls the list; by default the nearest one that scrolls it now (on the PC the list's own), else the page. */
    scroller?: () => HTMLElement | null | undefined,
  ) {
    this.list = list;
    this.onmove = onmove;
    this.scroller = scroller ?? (() => scrollParent(this.list()));
  }

  protected scrollTop(): number {
    return this.scroller()?.scrollTop ?? scrollY;
  }

  shift(key: string): number {
    return key === this.dragging ? this.dy : (this.shifts[key] ?? 0);
  }

  protected rows(): HTMLElement[] {
    const el = this.list();
    return el ? [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !!c.dataset.key) : [];
  }

  /** pointerdown on the grip of row key; moving: the rows that go along (the selection, if the row is in it). */
  start(e: PointerEvent, key: string, moving: ReadonlySet<string>): void {
    if (this.run || this.dropping || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const rows = this.rows();
    const keys = rows.map((r) => r.dataset.key!);
    const from = keys.indexOf(key);
    if (from < 0) return;
    e.preventDefault();
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    const rects = rows.map((r) => {
      const b = r.getBoundingClientRect();
      return { top: b.top + this.scrollTop(), h: b.height };
    });
    this.run = { pointer: e.pointerId, grip, startY: e.clientY + this.scrollTop(), clientY: e.clientY, startX: e.clientX, clientX: e.clientX, from, keys, rects, moving, target: null, where: 'before', frame: 0 };
    this.dragging = key;
    this.dy = 0;
    grip.addEventListener('pointermove', this.move);
    grip.addEventListener('pointerup', this.up);
    grip.addEventListener('pointercancel', this.cancel);
    window.addEventListener('keydown', this.escape, true);
    this.run.frame = requestAnimationFrame(this.scroll);
  }

  private move = (e: PointerEvent): void => {
    if (!this.run || e.pointerId !== this.run.pointer) return;
    this.run.clientY = e.clientY;
    this.run.clientX = e.clientX;
    this.update();
  };

  /** Where the dragged row would land, and how the others move aside for it. */
  protected update(): void {
    const r = this.run!;
    const dy = r.clientY + this.scrollTop() - r.startY;
    const me = r.rects[r.from]!;
    const mid = me.top + me.h / 2 + dy;
    const shifts: Record<string, number> = {};
    let target: string | null = null;
    let where: Where = 'before';
    r.keys.forEach((k, i) => {
      if (i === r.from) return;
      const m = r.rects[i]!.top + r.rects[i]!.h / 2;
      if (i < r.from && mid < m) {
        shifts[k] = me.h;
        if (target === null && !r.moving.has(k)) target = k;
      } else if (i > r.from && mid > m) {
        shifts[k] = -me.h;
        if (!r.moving.has(k)) {
          target = k;
          where = 'after';
        }
      }
    });
    r.target = target;
    r.where = where;
    this.dy = dy;
    this.shifts = shifts;
  }

  /** Near the top or bottom edge the list scrolls along (on the page, the header and the bars lie there). */
  private scroll = (): void => {
    const r = this.run;
    if (!r) return;
    const el = this.scroller();
    const box = el?.getBoundingClientRect();
    const top = box ? box.top + 48 : 120;
    const bottom = box ? box.bottom - 48 : innerHeight - 140;
    const v = r.clientY < top ? -Math.ceil((top - r.clientY) / 6) : r.clientY > bottom ? Math.ceil((r.clientY - bottom) / 6) : 0;
    if (v) {
      const by = Math.max(-24, Math.min(24, v));
      if (el) el.scrollTop += by;
      else scrollBy(0, by);
      this.update();
    }
    r.frame = requestAnimationFrame(this.scroll);
  };

  private end(): NonNullable<Reorder['run']> | null {
    const r = this.run;
    if (!r) return null;
    cancelAnimationFrame(r.frame);
    r.grip.removeEventListener('pointermove', this.move);
    r.grip.removeEventListener('pointerup', this.up);
    r.grip.removeEventListener('pointercancel', this.cancel);
    window.removeEventListener('keydown', this.escape, true);
    if (r.grip.hasPointerCapture(r.pointer)) r.grip.releasePointerCapture(r.pointer);
    this.run = null;
    return r;
  }

  protected reset(): void {
    this.dragging = null;
    this.dy = 0;
    this.shifts = {};
    this.dropping = false;
  }

  private up = async (e: PointerEvent): Promise<void> => {
    if (!this.run || e.pointerId !== this.run.pointer) return;
    const r = this.end()!;
    if (!r.target) return this.reset();
    // The rows stay where they were dropped until the list has its new order (settle), so nothing jumps.
    this.dropping = true;
    try {
      await this.drop(r);
    } finally {
      if (this.dropping) this.reset();
    }
  };

  /** What a drop does (the tree places the category at its level). */
  protected async drop(r: NonNullable<Reorder['run']>): Promise<void> {
    await this.onmove(r.moving, r.target!, r.where);
  }

  protected cancel = (): void => {
    this.end();
    this.reset();
  };

  /** Escape while dragging puts the row back, before it ends the selection. */
  private escape = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.cancel();
  };

  /** Call when the list has its new order (in $effect.pre on the rows): the offsets go in the same update. */
  settle(): void {
    if (this.dropping) this.reset();
  }

  /**
   * ↑/↓ on the grip: the row (or the selected block) moves before the shown row above it, or after the one below.
   * The grip keeps the focus.
   */
  async key(e: KeyboardEvent, key: string, moving: ReadonlySet<string>): Promise<void> {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (this.run || this.dropping) return;
    const keys = this.rows().map((r) => r.dataset.key!);
    let target: string | undefined;
    let where: Where;
    if (e.key === 'ArrowUp') {
      const first = keys.findIndex((k) => moving.has(k));
      target = keys.slice(0, first).reverse().find((k) => !moving.has(k));
      where = 'before';
    } else {
      const last = keys.findLastIndex((k) => moving.has(k));
      target = keys.slice(last + 1).find((k) => !moving.has(k));
      where = 'after';
    }
    if (!target) return;
    await this.onmove(moving, target, where);
    await tick();
    const row = this.rows().find((r) => r.dataset.key === key);
    row?.querySelector<HTMLElement>('[data-grip]')?.focus();
  }
}

/** What the tree needs to know of a row (by its data-key). */
export interface TreeRow {
  /** The category, or null for rows that are none ("Ohne Kategorie", "Ohne Unterkategorie"). */
  path: string | null;
  /** The row's place in the tree, also for those ("Ausgaben › Wohnen › Ohne Unterkategorie"). */
  at: string;
  depth: number;
  /** Has sub-categories (something can go into it). */
  node: boolean;
  expanded: boolean;
}

/** Where a dragged category would land, while dragging: the place, its level and the gap it opens. */
export interface TreeTarget {
  place: Place;
  depth: number;
  /** Why it can't go there, or null. */
  problem: string | null;
  /** The gap's top and height in the list, and how far the lifted rows move sideways for the level. */
  top: number;
  height: number;
  indent: number;
}

/** Pixels sideways per level while dragging (Material's touch targets: easy to hit with a finger). */
const LEVEL_STEP = 32;
/** The indent of one level in the tree (Stats.svelte). */
const LEVEL_INDENT = 16;

/**
 * Sorting the category tree in Auswertung by its grip (Vincent, 2026-12-08: "per Drag and Drop verschieben … auch in
 * den anderen Ast"), on the phone and the PC alike, with the plumbing of the flat lists. A category goes with its
 * shown sub-categories as one block; the others move aside. Up and down choose the gap, sideways the level: right one
 * step (32 px) goes a level deeper, left one higher, within what fits there (after a collapsed Oberkategorie, a level
 * deeper puts it at its end). On the keyboard the grip takes ↑/↓ (a place among the shown siblings), ← (out of its
 * Oberkategorie, right after it) and → (into the category above, at its end).
 */
export class TreeReorder extends Reorder {
  /** Where the dragged category would land now (null: nowhere, it goes back). */
  target = $state.raw<TreeTarget | null>(null);
  /** The rows that are lifted: the dragged category and its shown sub-categories. */
  moving = $state.raw<ReadonlySet<string>>(new Set());

  private info: (key: string) => TreeRow;
  private numbers: () => ReadonlyMap<string, string>;
  private problem: (path: string, place: Place) => string | null;
  private onplace: (path: string, place: Place) => Promise<void> | void;
  private onproblem: (problem: string) => void;

  constructor(opts: {
    list: () => HTMLElement | null | undefined;
    info: (key: string) => TreeRow;
    numbers: () => ReadonlyMap<string, string>;
    problem: (path: string, place: Place) => string | null;
    onplace: (path: string, place: Place) => Promise<void> | void;
    onproblem: (problem: string) => void;
  }) {
    super(opts.list, () => undefined);
    this.info = opts.info;
    this.numbers = opts.numbers;
    this.problem = opts.problem;
    this.onplace = opts.onplace;
    this.onproblem = opts.onproblem;
  }

  /** The row and the shown rows below it that are deeper: its sub-categories. */
  private block(key: string): string[] {
    const keys = this.rows().map((r) => r.dataset.key!);
    const from = keys.indexOf(key);
    if (from < 0) return [];
    const depth = this.info(key).depth;
    let end = from + 1;
    while (end < keys.length && this.info(keys[end]!).depth > depth) end++;
    return keys.slice(from, end);
  }

  /** pointerdown on a category's grip. */
  grab(e: PointerEvent, key: string): void {
    if (!this.info(key).path) return;
    const block = new Set(this.block(key));
    this.start(e, key, block);
    if (this.dragging === key) this.moving = block;
  }

  protected override update(): void {
    const r = this.run!;
    const dy = r.clientY + this.scrollTop() - r.startY;
    const len = r.moving.size;
    const first = r.rects[r.from]!;
    const last = r.rects[r.from + len - 1]!;
    const height = last.top + last.h - first.top;
    const top = first.top + first.h / 2 + dy;
    const bottom = last.top + last.h / 2 + dy;
    const shifts: Record<string, number> = {};
    const others: number[] = [];
    let gap = 0;
    r.keys.forEach((k, i) => {
      if (i >= r.from && i < r.from + len) {
        if (i > r.from) shifts[k] = dy;
        return;
      }
      const m = r.rects[i]!.top + r.rects[i]!.h / 2;
      others.push(i);
      if (i < r.from) {
        if (top < m) shifts[k] = height;
        else gap++;
      } else if (bottom > m) {
        shifts[k] = -height;
        gap++;
      }
    });
    this.dy = dy;
    this.shifts = shifts;
    const t = this.project(r, others, gap, height);
    this.target = t;
    // The base class drops only with a target; a place with a problem drops too, to say why.
    r.target = t ? r.keys[r.from]! : null;
  }

  /** The place at the gap (others[gap - 1] above it, others[gap] below), at the level the pointer chooses. */
  private project(r: NonNullable<Reorder['run']>, others: number[], gap: number, height: number): TreeTarget | null {
    const key = r.keys[r.from]!;
    const me = this.info(key);
    const above = gap > 0 ? this.info(r.keys[others[gap - 1]!]!) : null;
    const below = gap < others.length ? this.info(r.keys[others[gap]!]!) : null;
    const min = below ? below.depth : 0;
    const max = above ? above.depth + (above.path && above.node ? 1 : 0) : 0;
    const want = me.depth + Math.round((r.clientX - r.startX) / LEVEL_STEP);
    // The parent at a level: the row above or one of its Oberkategorien; never a row that is no category.
    const parentAt = (d: number): string | null => {
      if (d === 0) return '';
      if (!above) return null;
      if (d === above.depth + 1) return above.path;
      return above.at.split(CATEGORY_SEP).slice(0, d).join(CATEGORY_SEP);
    };
    const levels: number[] = [];
    for (let d = min; d <= max; d++) if (parentAt(d) !== null && (d === 0 || this.numbers().has(parentAt(d)!))) levels.push(d);
    if (!levels.length) return null;
    const depth = levels.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
    const parent = parentAt(depth)!;
    let after: string | null = null;
    if (above?.path && depth === above.depth + 1 && !above.expanded) {
      // After a collapsed Oberkategorie, a level deeper: at its end.
      after = levelOf(this.numbers(), parent).filter((c) => c !== me.path).at(-1) ?? null;
    } else {
      for (let j = gap - 1; j >= 0; j--) {
        const row = this.info(r.keys[others[j]!]!);
        if (row.depth < depth) break;
        if (row.depth === depth && row.path && row.path !== me.path) {
          after = row.path;
          break;
        }
      }
    }
    const place = { parent, after };
    const listTop = (this.list()?.getBoundingClientRect().top ?? 0) + this.scrollTop();
    const a = gap > 0 ? others[gap - 1]! : null;
    const gapTop = a === null ? r.rects[Math.min(r.from, others[0] ?? r.from)]!.top : r.rects[a]!.top + r.rects[a]!.h - (a > r.from ? height : 0);
    // Put back where it was: no problem, whatever hidden siblings lie between it and the shown one above.
    const still = gap === r.from && parent === parentOf(me.path!);
    return { place, depth, problem: still ? null : this.problem(me.path!, place), top: gapTop - listTop, height, indent: (depth - me.depth) * LEVEL_INDENT };
  }

  protected override async drop(r: NonNullable<Reorder['run']>): Promise<void> {
    const t = this.target;
    const path = this.info(r.keys[r.from]!).path;
    if (!t || !path) return;
    if (t.problem) return this.onproblem(t.problem);
    await this.onplace(path, t.place);
  }

  protected override reset(): void {
    super.reset();
    this.target = null;
    this.moving = new Set();
  }

  /**
   * ↑/↓/←/→ on a category's grip: a place up or down among its shown siblings, out of its Oberkategorie (right after
   * it), or into the shown sibling above (at its end). The grip keeps the focus.
   */
  async treeKey(e: KeyboardEvent, key: string): Promise<void> {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const me = this.info(key);
    if (this.run || this.dropping || !me.path) return;
    const path = me.path;
    const parent = parentOf(path);
    const name = path.split(CATEGORY_SEP).at(-1)!;
    const keys = this.rows().map((r) => r.dataset.key!);
    const from = keys.indexOf(key);
    const block = this.block(key);
    const sibling = (start: number, step: number): string | null => {
      for (let i = start; i >= 0 && i < keys.length; i += step) {
        const row = this.info(keys[i]!);
        if (row.depth < me.depth) return null;
        if (row.depth === me.depth) return row.path;
      }
      return null;
    };
    const level = (p: string) => levelOf(this.numbers(), p).filter((c) => c !== path);
    let place: Place | null = null;
    if (e.key === 'ArrowUp') {
      const prev = sibling(from - 1, -1);
      if (prev) place = { parent, after: level(parent)[level(parent).indexOf(prev) - 1] ?? null };
    } else if (e.key === 'ArrowDown') {
      const next = sibling(from + block.length, 1);
      if (next) place = { parent, after: next };
    } else if (e.key === 'ArrowLeft') {
      if (parent) place = { parent: parentOf(parent), after: parent };
    } else {
      const prev = sibling(from - 1, -1);
      if (prev && levelOf(this.numbers(), prev).length) place = { parent: prev, after: level(prev).at(-1) ?? null };
    }
    if (!place) return;
    const problem = this.problem(path, place);
    if (problem) return this.onproblem(problem);
    await this.onplace(path, place);
    await tick();
    const moved = joinCategory(place.parent, name);
    this.rows().find((r) => r.dataset.key === moved)?.querySelector<HTMLElement>('[data-grip]')?.focus();
  }
}
