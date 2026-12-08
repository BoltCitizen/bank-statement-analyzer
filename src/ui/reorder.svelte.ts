import { tick } from 'svelte';
import type { Where } from '../lib/order';

/**
 * Sorting a list by its grip (App-Präferenzen, Vincent 2026-12-03; for Regeln 2026-12-08, Material: "Griff ziehen,
 * auch am Handy"): the grip on the right of a row is dragged with finger or mouse; the row follows the pointer and
 * the others move aside. Near the top or bottom of the window the page scrolls along. On the keyboard, ↑/↓ on the
 * grip move the row one place among the shown ones. A long press stays with selection mode. Dragging a selected row
 * moves all selected ones as one block.
 *
 * The rows are the list's direct children with data-key; each one renders with transform: translateY(shift(key)).
 */
export class Reorder {
  /** The key of the row being dragged, and how far it is from where it started. */
  dragging = $state<string | null>(null);
  dy = $state(0);
  /** The other rows' offsets while dragging (they move aside), by key. */
  shifts = $state.raw<Record<string, number>>({});
  /** True from the drop until the list has its new order: no transition, so nothing jumps. */
  dropping = $state(false);

  private list: () => HTMLElement | null | undefined;
  /** The element that scrolls the list (a layer's content), else the page. */
  private scroller: () => HTMLElement | null | undefined;
  private onmove: (ids: ReadonlySet<string>, target: string, where: Where) => Promise<void> | void;
  private run: {
    pointer: number;
    grip: HTMLElement;
    startY: number;
    clientY: number;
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
    scroller: () => HTMLElement | null | undefined = () => null,
  ) {
    this.list = list;
    this.onmove = onmove;
    this.scroller = scroller;
  }

  private scrollTop(): number {
    return this.scroller()?.scrollTop ?? scrollY;
  }

  shift(key: string): number {
    return key === this.dragging ? this.dy : (this.shifts[key] ?? 0);
  }

  private rows(): HTMLElement[] {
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
    this.run = { pointer: e.pointerId, grip, startY: e.clientY + this.scrollTop(), clientY: e.clientY, from, keys, rects, moving, target: null, where: 'before', frame: 0 };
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
    this.update();
  };

  /** Where the dragged row would land, and how the others move aside for it. */
  private update(): void {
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

  private reset(): void {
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
      await this.onmove(r.moving, r.target, r.where);
    } finally {
      if (this.dropping) this.reset();
    }
  };

  private cancel = (): void => {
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
