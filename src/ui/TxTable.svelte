<script lang="ts">
  /**
   * The transactions table, the same everywhere ("Alle Listen gleich", Vincent, 2026-12-07): one head row
   * with "Alle", the filter chips, the count and "Tabelle"; headers with sort, drag, width
   * and filter. Every list shares the stored layout; each list filters its own rows. The phone shows the
   * same table with its own columns and widths and scrolls sideways when they don't fit.
   *
   * On the PC only the rows scroll (Vincent, 2026-12-11: "Es sollen nur die TAs scrollen, alles bis Header bleibt immer
   * sichtbar"): the table fills the rest of its box (the box has `fill`) and scrolls inside, both ways, under its column
   * heads; the phone scrolls the page as before.
   */
  import type { App } from '../lib/app.svelte';
  import { counterparty } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import { longpress } from '../lib/longpress';
  import { explorerSelect, listKey, markRange, modsOf, type Mods } from '../lib/range';
  import { tick, untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import CategoryName from './CategoryName.svelte';
  import SelectAll from './SelectAll.svelte';
  import ListSearch from './ListSearch.svelte';
  import { searchMatches, searchText, searchWords } from '../lib/txsearch';
  import { ROW, rememberRow } from '../lib/keys';
  import { KEY } from '../lib/shortcuts';
  import { canCheck, type CheckState } from '../lib/checked';
  import { COLUMN, MANUAL, NOTE_SOURCE, WIDE_QUERY, activeFilters, applyView, filterLabel, sortBy, sortChoices, fitWidths, freezeWidths, gridTemplate, withSomeWidths, isActive, isAutoWidth, FIT_FLOOR, moveColumn, setWidth, shownColumns, widthsOf, type ColumnDef, type ColumnKey, type Filter, type OwnColumn, type RowContext, type TableView } from '../lib/table';
  import { dates } from '../lib/dates.svelte';
  import { categoryKey } from '../lib/names';
  import { autoWidths, type AutoColumn, type AutoText } from '../lib/autowidth';
  import type { Transaction } from '../lib/transactions';
  let {
    app,
    rows: all,
    ctx,
    sel,
    toggle,
    testid = 'tx',
    empty = 'Keine Umsätze.',
    setSel,
    onopen = (id) => (app.picking = id),
    own = null,
    scope = null,
    scroll = true,
  }: {
    app: App;
    /** The list's transactions; the table filters and sorts them. */
    rows: Transaction[];
    ctx: RowContext;
    sel: Set<string> | null;
    toggle: (id: string) => void;
    /** Names the list: its rows' test id and the key of its filters. */
    testid?: string;
    empty?: string;
    /** Sets the whole selection; with it the list gets its small "Alle markieren" box (none: read-only list). */
    setSel?: (next: Set<string> | null) => void;
    /** Opens a transaction: double click and Enter (default: the "Umsatz" dialog); a tap in a list that can't select. */
    onopen?: (id: string) => void;
    /**
     * Columns only this list has, after "Kategorie" (else at the end; on the phone first), in the place
     * of the shared columns they would repeat (Vincent, 2026-12-09: Bereinigen's "Manuell" and "Regel"; the only list
     * with its own columns).
     */
    own?: { replaces: ColumnKey[]; columns: OwnColumn[] } | null;
    /**
     * "Nur diese Regel" (Vincent, 2026-12-11), only in a rule's previews: they list everything its condition matches,
     * and this chip, first in the head row, keeps to `ids`, what the rule decides at its place. The preview holds the
     * state (on when it opens); the chip shows only when the condition matches others too.
     */
    scope?: { label: string; ids: ReadonlySet<string>; on: boolean; set: (on: boolean) => void } | null;
    /**
     * On the PC the rows scroll inside the table, under its heads (default). false: the table is as long as its rows and
     * scrolls with its screen, for a box that holds more than this list (Bereinigen).
     */
    scroll?: boolean;
  } = $props();

  const view = $derived(app.tableView);
  const list = $derived(testid);
  const filters = $derived(app.filtersOf(list));
  const active = $derived(activeFilters(view, filters));
  // "Nur diese Regel": a rule preview's own ones, when others match too.
  const scoped = $derived(scope ? all.filter((t) => scope.ids.has(t.id)) : all);
  const scopeChip = $derived(!!scope && scoped.length !== all.length);
  const scopedRows = $derived(scopeChip && scope!.on ? scoped : all);
  // The search over all fields (Vincent, 2026-12-26) narrows before the column filters, so their value lists count only
  // what it keeps. The rows' texts are built once, when a search starts, not with every letter.
  const query = $derived(app.listSearch[list] ?? '');
  const words = $derived(searchWords(query));
  const searching = $derived(words.length > 0);
  const texts = $derived(searching ? new Map(all.map((t) => [t.id, searchText(t, ctx)])) : null);
  const base = $derived(texts ? scopedRows.filter((t) => searchMatches(texts.get(t.id) ?? '', words)) : scopedRows);
  /** What the search hides leaves the selection, so no action touches a row that isn't shown (as in Regeln). */
  function search(q: string) {
    app.setListSearch(list, q);
    if (!sel?.size || !setSel || !searching) return;
    const on = new Set(rows.map((t) => t.id));
    const rest = [...sel].filter((id) => on.has(id));
    if (rest.length < sel.size) setSel(rest.length ? new Set(rest) : null);
  }
  // No chip "Nachverfolgen" (Vincent, 2026-12-16: the column Kommentar filters by its source Nachverfolgen already).
  // A row checked or taken back while "Geprüft" filters goes at once (Vincent, 2026-12-11, his choice over keeping it
  // until the row is scrolled out or the view is left, knowing the rows below move up).
  const rows = $derived(applyView(base, view, ctx, filters));
  // Long lists build their rows in steps (Vincent, 2026-12-08: 5300 transactions took 10 to 15 s to show): STEP at
  // once, the next STEP when a marker LOOKAHEAD rows before the end comes near the screen, and as many as a key needs.
  const STEP = 200;
  const LOOKAHEAD = 50;
  let shown = $state(STEP);
  const visible = $derived(rows.length > shown ? rows.slice(0, shown) : rows);
  const marker = $derived(rows.length > shown ? shown - LOOKAHEAD : -1);
  function more(node: HTMLElement) {
    // On every scroll (of the page or of a dialog's content): the marker near the screen, or already passed after a
    // jump, builds the next step. It is checked once at the start too, so a tall window fills up at once.
    let frame = 0;
    const check = () => {
      frame = 0;
      const box = node.getClientRects()[0]; // none while the list is hidden
      if (!box || box.top > window.innerHeight + 800) return;
      stop();
      shown += STEP;
    };
    const onScroll = () => (frame ||= requestAnimationFrame(check));
    const stop = () => {
      document.removeEventListener('scroll', onScroll, true);
      cancelAnimationFrame(frame);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    onScroll();
    return { destroy: stop };
  }
  // A column's screen gets the rows "Nur diese Regel" leaves; its value lists drop what the other filters hide.
  const openFilter = (key: ColumnKey) => (app.filtering = { list, rows: base, key });

  // A column header (Vincent, 2026-12-16: "Ein Click toggelt durch die Sortierung"): on the PC a click sorts by the
  // column alone, each further click takes its next way (aufsteigend, absteigend; the amount also absolut), with Shift
  // as a further level; a right-click (mouse; Vincent, 2026-12-18: "rechts Klick auf Spaltenkopf filtern, nicht
  // Doppelklick") or Alt+↓ opens the column's own screen, its sorting above its filter, as a tap does on the phone (a
  // sub-menu is a screen there). A double click is just two clicks. The headers have no funnel ("nur das Symbol
  // stört"): a filtered column's name is in colour.
  const openColumn = (key: ColumnKey) => (app.filtering = { list, rows: base, key, sort: true });
  let headPointer = '';
  function headClick(e: MouseEvent, key: ColumnKey) {
    if (!wide) return void openColumn(key);
    const choices = sortChoices(COLUMN.get(key)!);
    const level = app.tableView.sort.find((s) => s.key === key);
    const i = level ? choices.findIndex((c) => c.desc === level.desc && c.abs === !!level.abs) : -1;
    app.setTableView(sortBy(app.tableView, key, choices[(i + 1) % choices.length]!, e.shiftKey));
  }
  function headMenu(e: MouseEvent, key: ColumnKey) {
    e.preventDefault();
    const kind = (e as PointerEvent).pointerType || headPointer;
    if (!wide || (kind && kind !== 'mouse')) return;
    openColumn(key);
  }
  function headKey(e: KeyboardEvent, key: ColumnKey) {
    if (wide && e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      openColumn(key);
    }
  }

  // A tap marks or unmarks the row (Vincent, 2026-12-08, chosen over Material's "tap opens": in this app one marks
  // almost always). A long press marks a range (Vincent, 2026-12-10): every row from the one tapped last to the pressed
  // one (lib/range.ts); without a selection it marks just the pressed row. The details open from the bar's "Details". A
  // list that can't select (the rule editor's "Betroffene Umsätze") has nothing to mark, so a tap there opens the details.
  // On the PC the mouse and the keys select like a file explorer (Vincent, 2026-12-13: "wie normal im Dateiexplorer"):
  // a click selects only that row, Ctrl+click takes one in or out, Shift+click the range from the anchor (and nothing
  // else), Ctrl+Shift+click adds it; a double click opens the details of the one row its first click selected; ↑/↓
  // select like clicks (`rowKey`). Only a finger taps, also on a laptop's touch screen; no double tap on the phone:
  // every tap would have to wait for a second one.
  const selectable = $derived(!!setSel);
  // The range's anchor: the row tapped or clicked last (without Shift), or long-pressed; it goes with the selection.
  let anchor: string | null = null;
  $effect(() => {
    if (!sel?.size) anchor = null;
  });
  const tap = (id: string) => {
    if (!selectable) return onopen(id);
    anchor = id;
    toggle(id);
  };
  const range = (id: string) => {
    if (!setSel) return;
    setSel(markRange(rows.map((t) => t.id), sel, anchor, id));
    anchor = id;
  };
  /** The PC's way, for a click or a key; `from` is the anchor (the keys start from the focused row without one). */
  const pick = (id: string, mods: Mods, from: string | null = anchor) => {
    if (!setSel) return onopen(id);
    const next = explorerSelect(rows.map((t) => t.id), sel, from, id, mods);
    setSel(next.sel);
    anchor = next.sel ? next.anchor : null;
  };
  let pointer = '';
  const click = (e: MouseEvent, id: string) => (pointer === 'mouse' ? pick(id, modsOf(e)) : tap(id));
  const dblclick = (id: string) => selectable && pointer === 'mouse' && onopen(id);
  // A cell's menu (Vincent, 2026-12-17: right-click, a context menu as on the desktop); the Geprüft circle is its column.
  function cellMenu(e: MouseEvent, id: string) {
    const kind = (e as PointerEvent).pointerType || pointer;
    e.preventDefault();
    if (kind && kind !== 'mouse') return;
    const el = e.target instanceof Element ? e.target : null;
    const key = (el?.closest('[data-testid="check"]') ? 'checked' : el?.closest<HTMLElement>('[data-col]')?.dataset.col) as ColumnKey | undefined;
    if (!key) return;
    app.activeList = { list, rows: base };
    app.openFieldMenu({ x: e.clientX, y: e.clientY, key, tx: id, list: { list, rows: base } });
  }

  // Keys (Vincent, 2026-12-07; like a file explorer since 2026-12-13): ↑/↓, Home and End go to a row and select only it,
  // with Shift the range from the anchor, with Ctrl they only move; Space selects the row, Ctrl+Space takes it in or out;
  // Enter opens the details (lib/range.ts `listKey`).
  function rowKey(e: KeyboardEvent, i: number) {
    const k = listKey(e, i, rows.length);
    if (k?.kind === 'open') {
      e.preventDefault(); // not also a click, which selects
      if (!e.repeat) onopen(rows[i]!.id);
      return;
    }
    if (k?.kind === 'select') {
      e.preventDefault();
      if (!e.repeat) (selectable ? pick(rows[i]!.id, k.mods, anchor ?? rows[i]!.id) : onopen(rows[i]!.id));
      return;
    }
    if (k?.kind === 'move') {
      e.preventDefault();
      const j = k.to;
      if (k.mods && selectable) pick(rows[j]!.id, k.mods, anchor ?? rows[i]!.id);
      const focus = () => tableEl?.querySelectorAll<HTMLElement>(ROW)[j]?.focus();
      if (j < shown) return focus();
      shown = j + 1; // a row not built yet (End, or ↓ past the last one): build up to it first
      void tick().then(focus);
      return;
    }
    if (e.key.toLowerCase() === KEY.checked.toLowerCase() && !e.ctrlKey && !e.metaKey && !e.altKey && !sel?.size) {
      // G checks the focused row like a tap on its symbol; with a selection the bar's "Geprüft" takes the key.
      e.preventDefault();
      if (e.repeat) return;
      const id = rows[i]!.id;
      app.toggleCheck(id);
      // When the filter "Geprüft" takes the row away, the focus goes to the row now in its place (or the last one), so
      // the keys go on from there.
      void tick().then(() => {
        if (rows.some((t) => t.id === id) || !rows.length) return;
        tableEl?.querySelectorAll<HTMLElement>(ROW)[Math.min(i, rows.length - 1)]?.focus();
      });
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && scrollEl) {
      // ←/→ move the table sideways when it is wider than its box (Vincent, 2026-12-08: no way to scroll on the PC).
      e.preventDefault();
      scrollEl.scrollBy({ left: (e.key === 'ArrowLeft' ? -1 : 1) * scrollEl.clientWidth * 0.4 });
    }
  }

  // A table wider than its box scrolls sideways. On the PC (Vincent, 2026-12-08: "es fehlt eine Scrollleiste") its own
  // scroll bar is hidden, as it sat at the end of a long list, and a bar of its own stays at the bottom of the window
  // (sticky), above the selection bar or the navigation at the bottom; both move together. The phone swipes.
  let scrollEl = $state<HTMLElement | null>(null);
  let barEl = $state<HTMLElement | null>(null);
  let overflowW = $state(0);
  let hmax = $state(0); // how far the rows scroll sideways
  let inDialog = $state(false);
  let barH = $state(0); // the list's own scroll bars (PC), which "Nach oben" keeps clear of
  let barW = $state(0);
  let boxW = $state(0); // the room for the columns; 0 while hidden
  function hscroll(node: HTMLElement) {
    inDialog = !!node.closest('[role="dialog"]');
    const measure = () => {
      overflowW = node.scrollWidth > node.clientWidth + 1 ? node.scrollWidth : 0;
      hmax = Math.max(node.scrollWidth - node.clientWidth, 0);
      barH = node.offsetHeight - node.clientHeight;
      barW = node.offsetWidth - node.clientWidth;
      boxW = node.clientWidth;
    };
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    if (node.firstElementChild) ro.observe(node.firstElementChild);
    measure();
    return { destroy: () => ro.disconnect() };
  }
  // The column heads follow the rows sideways in the same frame (Vincent, 2026-12-16: on the phone heads and rows moved
  // apart for a moment while swiping): the browser moves them by the rows' scroll position itself (a scroll-driven
  // animation, `--rows`), not a script one frame later. Browsers without it fall back to copying scrollLeft.
  const cssSync = typeof CSS !== 'undefined' && CSS.supports('animation-timeline: scroll()') && CSS.supports('timeline-scope: --a');
  const fromTable = () => {
    if (barEl && scrollEl && barEl.scrollLeft !== scrollEl.scrollLeft) barEl.scrollLeft = scrollEl.scrollLeft;
    if (!cssSync && headEl && scrollEl && headEl.scrollLeft !== scrollEl.scrollLeft) headEl.scrollLeft = scrollEl.scrollLeft;
  };
  // A finger swiping the heads sideways moves the rows (the heads then follow them). A swipe is no tap on a head.
  function headSwipe(node: HTMLElement) {
    if (!cssSync) return;
    let start: { x: number; y: number; left: number; id: number } | null = null;
    let swiping = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !scrollEl || resizing) return;
      start = { x: e.clientX, y: e.clientY, left: scrollEl.scrollLeft, id: e.pointerId };
      swiping = false;
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id || !scrollEl || resizing) return;
      const dx = e.clientX - start.x;
      if (!swiping && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - start.y)) swiping = true;
      if (swiping) scrollEl.scrollLeft = start.left - dx;
    };
    const up = () => {
      start = null;
      if (swiping) setTimeout(() => (swiping = false));
    };
    const click = (e: MouseEvent) => {
      if (!swiping) return;
      e.stopPropagation();
      e.preventDefault();
    };
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);
    node.addEventListener('click', click, true);
    return {
      destroy() {
        node.removeEventListener('pointerdown', down);
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        node.removeEventListener('click', click, true);
      },
    };
  }
  const fromHead = () => {
    if (!headEl || !scrollEl) return;
    // The heads move by the rows' scroll; a scroll of their own box (focus bringing a head into view) goes to the rows.
    if (cssSync) {
      if (headEl.scrollLeft) {
        scrollEl.scrollLeft += headEl.scrollLeft;
        headEl.scrollLeft = 0;
      }
    } else if (scrollEl.scrollLeft !== headEl.scrollLeft) scrollEl.scrollLeft = headEl.scrollLeft;
  };
  $effect(() => {
    if (headEl) fromTable(); // column heads that just appeared start where the rows are
  });
  const fromBar = () => {
    if (barEl && scrollEl && scrollEl.scrollLeft !== barEl.scrollLeft) scrollEl.scrollLeft = barEl.scrollLeft;
  };
  $effect(() => {
    if (barEl) fromTable(); // a bar that just appeared starts where the table is
  });
  // Measured from the bottom of the list's scroll area: sticky keeps to its content box, so its padding is taken off.
  let pad = $state(0);
  const barBottom = $derived(`calc(${inDialog ? 'var(--selbar, 0px)' : 'max(var(--selbar, 0px), calc(var(--nav-height, 0px) + env(safe-area-inset-bottom)))'} - ${pad}px)`);

  // "Nach oben" (Vincent, 2026-12-10: "zurück nach ganz oben, um das Scrollen zu ersparen"): a small round button at the
  // bottom right of the list's scroll area, above the bars at the bottom, shown once the list's head row lies a screen
  // height above the visible part. It hangs from a sticky anchor of no height after the table, so it lies over the
  // content and nothing moves; at the end of the list it rests below the last row instead of covering it. On the PC the
  // rows scroll in the table's own box: the button lies in that box's corner, over the room kept after the last row,
  // and shows once the rows are scrolled more than the box's height.
  let toolsEl = $state<HTMLElement | null>(null);
  let rootEl = $state<HTMLElement | null>(null);
  let bodyEl = $state<HTMLElement | null>(null);
  let headEl = $state<HTMLElement | null>(null);
  let toolsH = $state(0);
  let headH = $state(0);
  // Where the head row sticks (Vincent, 2026-12-14: on the phone, too, "Datum, Name, etc." must not scroll away): under
  // the app's header when the page scrolls, at the top of a screen's or dialog's own scrolling content otherwise.
  let stickTop = $state(0);
  function stick(node: HTMLElement) {
    const measure = () => {
      if (scrollerOf(node)) return void (stickTop = 0);
      const bar = document.querySelector<HTMLElement>('header');
      stickTop = bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0;
    };
    measure();
    window.addEventListener('resize', measure);
    return { destroy: () => window.removeEventListener('resize', measure) };
  }
  let hbarH = $state(0);
  let up = $state(false);
  let scroller: HTMLElement | null = null; // the box that scrolls the list; null: the page
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function scrollerOf(node: HTMLElement): HTMLElement | null {
    // The nearest box that clips its height, as for position: sticky.
    for (let el = node.parentElement; el && el !== document.body; el = el.parentElement) {
      const o = getComputedStyle(el).overflowY;
      if (o !== 'visible' && o !== 'clip') return el;
    }
    return null;
  }
  function totop(node: HTMLElement) {
    const own = fixed;
    scroller = own ? scrollEl : scrollerOf(node);
    let frame = 0;
    const check = () => {
      frame = 0;
      if (own) return void (up = !!scroller && scroller.scrollTop > scroller.clientHeight);
      pad = scroller ? parseFloat(getComputedStyle(scroller).paddingBottom) || 0 : 0;
      const head = bodyEl?.getClientRects()[0]; // none while the list is hidden; the head row itself sticks
      if (!head) return void (up = false);
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      const height = scroller ? scroller.clientHeight : window.innerHeight;
      up = top - head.top > height;
    };
    const on = () => (frame ||= requestAnimationFrame(check));
    document.addEventListener('scroll', on, { capture: true, passive: true });
    window.addEventListener('resize', on);
    const ro = new ResizeObserver(on); // also a padding that changes (a screen's room for the selection's bar)
    if (scroller) ro.observe(scroller);
    on();
    return {
      destroy() {
        document.removeEventListener('scroll', on, true);
        window.removeEventListener('resize', on);
        ro.disconnect();
        cancelAnimationFrame(frame);
      },
    };
  }
  function toTop() {
    // The keys go on from the first row, and the focus doesn't stay on the button, which hides now.
    tableEl?.querySelector<HTMLElement>(ROW)?.focus({ preventScroll: true });
    (scroller ?? window).scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }

  // The phone (App-Präferenzen: below 600 × 480 px) has its own column choice.
  const wideQuery = window.matchMedia(WIDE_QUERY);
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const on = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });
  const fixed = $derived(wide && scroll);

  const cols = $derived(own ? shownColumns(view, !wide).filter((c) => !own.replaces.includes(c.key)) : shownColumns(view, !wide));
  // The shared columns and the list's own ones, in their places.
  type Col = { own: false; c: ColumnDef } | { own: true; c: OwnColumn };
  const layout = $derived.by<Col[]>(() => {
    const shared = cols.map((c): Col => ({ own: false, c }));
    if (!own) return shared;
    // On the phone first, so both are in view without swiping: comparing them is what the list is for.
    const at = !wide ? 0 : cols.findIndex((c) => c.key === 'category') + 1 || cols.length;
    return [...shared.slice(0, at), ...own.columns.map((c): Col => ({ own: true, c })), ...shared.slice(at)];
  });
  // "Breiten automatisch" (Vincent, 2026-12-28): the widths this list works out for its rows (optimize, below).
  const auto = $derived(isAutoWidth(view, !wide));
  let autoW = $state.raw<Record<string, number> | null>(null);
  const grid = $derived(gridTemplate(layout.map((x) => x.c), auto && autoW ? autoW : widthsOf(view, !wide)));
  const sortLevel = (key: ColumnKey) => {
    const i = view.sort.findIndex((s) => s.key === key);
    return i < 0 ? null : { n: i + 1, desc: view.sort[i]!.desc, abs: !!view.sort[i]!.abs };
  };

  /** What the list shows now, for its export (Vincent, 2026-12-27): every row, also those not built yet, filtered and sorted. */
  export function current(): { rows: Transaction[]; columns: ColumnDef[]; filters: { def: ColumnDef; filter: Filter }[]; search: string } {
    return { rows, columns: cols, filters: active, search: searching ? query.trim() : '' };
  }

  // Drag and drop of column headers (mouse; on the phone the order is set under "Tabelle").
  let dragging = $state<ColumnKey | null>(null);
  let dragOver = $state<ColumnKey | null>(null);
  function drop(target: ColumnKey) {
    if (dragging) app.setTableView(moveColumn(view, dragging, target, !wide));
    dragging = dragOver = null;
  }

  // Column width: drag the right edge of a header; double-click fits it to its content. The first change
  // fixes every column at its current width, so the others keep theirs and the table scrolls sideways.
  let resizing = false;
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  let tableEl = $state<HTMLElement | null>(null);
  function frozen(v: TableView): TableView {
    const now: Partial<Record<ColumnKey, number>> = {};
    for (const el of rootEl?.querySelectorAll<HTMLElement>('.th[data-col]') ?? []) now[el.dataset.col as ColumnKey] = el.getBoundingClientRect().width / remPx();
    return freezeWidths(v, now, !wide);
  }
  function startResize(e: PointerEvent, key: ColumnKey) {
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget as HTMLElement;
    const th = handle.parentElement!;
    const startX = e.clientX;
    const startW = th.getBoundingClientRect().width;
    const base = frozen(view);
    resizing = true;
    handle.setPointerCapture(e.pointerId);
    let w = startW;
    const move = (ev: PointerEvent) => {
      w = Math.max(startW + ev.clientX - startX, 0);
      app.tableView = setWidth(base, key, w / remPx(), !wide); // shown at once, written on release
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      resizing = false;
      app.setTableView(setWidth(base, key, w / remPx(), !wide));
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }
  function autoWidth(key: ColumnKey) {
    if (!rootEl) return;
    let px = 0;
    // Width the content needs on one line: the cells wrap, so their wrapping is off while measuring.
    const range = document.createRange();
    const contentWidth = (el: Element) => {
      range.selectNodeContents(el);
      return range.getBoundingClientRect().width;
    };
    rootEl.classList.add('oneline');
    for (const el of rootEl.querySelectorAll<HTMLElement>(`[data-col="${key}"]`)) {
      const sort = el.querySelector('.sort');
      px = Math.max(px, contentWidth(sort ?? el));
    }
    rootEl.classList.remove('oneline');
    if (px) app.setTableView(setWidth(frozen(view), key, px / remPx() + 0.5, !wide));
  }

  const SYMBOL = 20; // a note's or "Manuell"'s symbol with its gap, in px
  const CHECK = 32; // the "Geprüft" symbol's button
  /** A cell's font for measuring; `font` itself is empty where numbers have their own shapes (font-variant-numeric). */
  const fontOf = (s: CSSStyleDeclaration) => `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  /** What a box leaves for the columns themselves: without the gaps, the padding and the room after the last one, in px. */
  const columnRoom = (box: number) => box - remPx() * Math.max(0, layout.length - 1) - 32 - (parseFloat(getComputedStyle(rootEl!).getPropertyValue('--trail')) || 0);

  // "An Bildschirm anpassen" in "Tabelle" (Vincent, 2026-12-08): what each shown column needs, its header and the content
  // of every row of the list (not only the rows built), then widths that fill the table's box (fitWidths).
  function fit(): boolean {
    if (!tableEl || !scrollEl) return true;
    const rem = remPx();
    const g = document.createElement('canvas').getContext('2d')!;
    const range = document.createRange();
    const need: Partial<Record<ColumnKey, number>> = {};
    for (const c of cols) {
      let px = 0;
      const th = rootEl?.querySelector<HTMLElement>(`.th[data-col="${c.key}"]`);
      const sort = th?.querySelector('.sort');
      if (sort) {
        range.selectNodeContents(sort);
        px = range.getBoundingClientRect().width;
      }
      const sample = (c.key === 'comment' ? tableEl.querySelector('.tx .ntext') : null) ?? tableEl.querySelector(`.tx [data-col="${c.key}"]`);
      if (sample) {
        g.font = fontOf(getComputedStyle(sample));
        const w = (s: string) => (s ? g.measureText(s).width : 0);
        for (const t of rows) {
          if (c.key === 'checked') px = Math.max(px, CHECK);
          else if (c.key === 'comment') for (const n of ctx.notes(t)) px = Math.max(px, SYMBOL + w(`${n.due ? `${formatDate(n.due)} · ` : ''}${n.text}`));
          else if (c.key === 'rule' && app.effective.get(t.id) && !app.effective.get(t.id)!.rule) px = Math.max(px, SYMBOL + w(MANUAL));
          else px = Math.max(px, w(text(c, t)));
        }
      }
      need[c.key] = px / rem + 0.5;
    }
    const avail = columnRoom(scrollEl.clientWidth) / rem - (own?.columns.reduce((s, c) => s + c.min, 0) ?? 0);
    const r = fitWidths(cols, need, avail);
    app.setTableView(withSomeWidths(view, r.widths, !wide));
    return r.fits;
  }

  // "Breiten automatisch": what each cell shows, measured in its column's font, then the widths with which all rows
  // together are the least high (autowidth.ts). Every row counts, not only those built. Again whenever the rows, their
  // content, the columns or the room change; it runs before the browser paints, so nothing jumps after showing.
  function cellTexts(x: Col, t: Transaction): AutoText[] {
    if (x.own) return x.c.lines(t).map((l) => ({ text: l.text, lead: l.icon ? SYMBOL : 0 }));
    const c = x.c;
    if (c.key === 'checked') return [];
    if (c.key === 'comment') return ctx.notes(t).map((n) => ({ text: `${n.due ? `${formatDate(n.due)} · ` : ''}${n.text}`, lead: SYMBOL }));
    if (c.key === 'rule' && app.effective.get(t.id) && !app.effective.get(t.id)!.rule) return [{ text: MANUAL, lead: SYMBOL }];
    // A Knoten's name has a padding (CategoryName).
    if (c.key === 'category') return [{ text: `${text(c, t)}${app.categories.get(t.id)?.conflict ? ' ⚠' : ''}`, lead: app.categoryNodes.has(categoryKey(text(c, t))) ? 8 : 0 }];
    return [{ text: text(c, t) }];
  }
  const canvas = document.createElement('canvas').getContext('2d')!;
  const measured = new Map<string, Map<string, number>>(); // by font: the pieces of text measured so far
  let optimized = ''; // what the widths were last worked out for: a tap on "Geprüft" changes nothing here and costs nothing
  function optimize(box: number): void {
    const row = tableEl?.querySelector<HTMLElement>('.tx');
    if (!row || !rootEl) return;
    const rem = remPx();
    const range = document.createRange();
    const columns = layout.map((x): AutoColumn => {
      const key = x.c.key;
      const style = getComputedStyle(row.querySelector(`[data-col="${key}"]`)!);
      const font = fontOf(style);
      if (!measured.has(font)) {
        measured.set(font, new Map());
        // A font loads when the first text in it shows; until then the measure is another font's.
        if (!document.fonts.check(font)) void document.fonts.load(font).then(() => (measured.clear(), (optimized = ''), fontsLoaded++));
      }
      const known = measured.get(font)!;
      const sort = rootEl!.querySelector(`.th[data-col="${key}"] .sort`);
      let head = 0;
      if (sort && key !== 'checked') {
        range.selectNodeContents(sort);
        head = range.getBoundingClientRect().width;
        // A header cut short shows less than its name needs.
        const label = sort.querySelector<HTMLElement>('.label');
        if (label) head += label.scrollWidth - label.clientWidth;
      }
      return {
        key,
        fixed: !x.c.grow,
        grow: x.c.grow,
        head: key === 'checked' ? x.c.min * rem : head + 2, // "Geprüft" shows its symbol only
        min: x.c.min * rem,
        line: parseFloat(style.lineHeight),
        measure: (s) => {
          let w = known.get(s);
          if (w === undefined) {
            if (canvas.font !== font) canvas.font = font;
            known.set(s, (w = canvas.measureText(s).width));
          }
          return w;
        },
        cells: rows.map((t) => cellTexts(x, t)),
      };
    });
    const now = untrack(() => autoW);
    const state = JSON.stringify([box, rem, columns]);
    if (now && state === optimized) return;
    optimized = state;
    const keep = now && Object.fromEntries(Object.entries(now).map(([k, w]) => [k, w * rem]));
    const next = autoWidths(columns, { box: columnRoom(box), step: rem / 2, floor: FIT_FLOOR * rem, rowMin: 48, rowPad: 16, keep });
    autoW = Object.fromEntries(Object.entries(next).map(([k, w]) => [k, Math.floor((w / rem) * 100) / 100]));
  }
  let fontsLoaded = $state(0);
  $effect(() => {
    void [dates.yearFirst, fontsLoaded, view.sort]; // what the cells and headers show beyond what optimize reads
    if (!auto) autoW = null;
    else if (boxW && tableEl) optimize(boxW);
  });
  $effect(() => {
    const l = list;
    app.fitters.set(l, fit);
    return () => {
      if (app.fitters.get(l) === fit) app.fitters.delete(l);
    };
  });

  // "Geprüft" (Vincent, 2026-12-08): one symbol per row, its own button beside the row's (a tap there checks that row
  // only and never marks it). It stands in the row's grid at the column's place; the cell below it stays empty.
  const checkAt = $derived(layout.findIndex((x) => !x.own && x.c.key === 'checked'));
  // What locks it shows as its greyed symbol instead of the circle: the flag of an open follow-up, or the category symbol
  // (Kategorisieren's) without a category (Vincent, 2026-12-22: a greyed circle looked like one not checked yet).
  const CHECK_ICON: Record<CheckState, 'checkOn' | 'checkOff' | 'flag' | 'category'> = { yes: 'checkOn', no: 'checkOff', locked: 'flag', uncategorized: 'category' };
  const CHECK_LABEL: Record<CheckState, string> = {
    yes: 'Geprüft',
    no: 'Geprüft',
    locked: 'Geprüft, gesperrt: Nachverfolgen offen',
    uncategorized: 'Geprüft, gesperrt: ohne Kategorie',
  };

  function text(c: ColumnDef, t: Transaction): string {
    const v = c.get(t, ctx);
    if (c.kind === 'date') return v ? formatDate(String(v)) : '';
    if (c.kind === 'amount') return `${t.pending ? '≈ ' : ''}${formatCents(Number(v))}`;
    return String(v);
  }
</script>

{#snippet thead()}
  <div class="thead" role="row" style:grid-template-columns={grid.template}>
    {#each layout as x (x.c.key)}
      {#if x.own}
        <div class="th" role="columnheader" data-testid="th-{x.c.key}" data-col={x.c.key}><span class="sort"><span class="label">{x.c.label}</span></span></div>
      {:else}
      {@const c = x.c}
      {@const lvl = sortLevel(c.key)}
      <div
        class="th"
        class:end={c.kind === 'amount'}
        class:over={dragOver === c.key && dragging !== c.key}
        role="columnheader"
        tabindex="-1"
        aria-sort={lvl?.n === 1 ? (lvl.desc ? 'descending' : 'ascending') : undefined}
        draggable="true"
        data-testid="th-{c.key}"
        data-col={c.key}
        ondragstart={(e) => {
          if (resizing) return void e.preventDefault();
          dragging = c.key;
          e.dataTransfer?.setData('text/plain', c.key);
        }}
        ondragover={(e) => {
          e.preventDefault();
          dragOver = c.key;
        }}
        ondragleave={() => dragOver === c.key && (dragOver = null)}
        ondrop={(e) => {
          e.preventDefault();
          drop(c.key);
        }}
        ondragend={() => (dragging = dragOver = null)}
      >
        <button
          class="sort"
          class:filtered={isActive(filters[c.key])}
          title={wide ? `${c.key === 'checked' ? `${c.label} · ` : ''}Klick: sortieren · Rechtsklick: sortieren und filtern` : c.key === 'checked' ? `${c.label} · sortieren und filtern` : 'Sortieren und filtern'}
          aria-haspopup={wide ? undefined : 'dialog'}
          aria-keyshortcuts={wide ? 'Alt+ArrowDown' : undefined}
          onpointerdown={(e) => (headPointer = e.pointerType)}
          onclick={(e) => headClick(e, c.key)}
          oncontextmenu={(e) => headMenu(e, c.key)}
          onkeydown={(e) => headKey(e, c.key)}
        >
          <!-- "Geprüft" as its symbol only, the rows' check without its circle (Vincent, 2026-12-11). -->
          {#if c.key === 'checked'}<span class="label icon"><Icon name="check" /><span class="vh">{c.label}</span></span>{:else}<span class="label">{c.label}</span>{/if}
          {#if lvl}<span class="mark" data-testid="sort-{c.key}">{#if lvl.abs}<span>|</span>{/if}<Icon name={lvl.desc ? 'down' : 'up'} />{#if lvl.abs}<span>|</span>{/if}{#if view.sort.length > 1}<span class="num">{lvl.n}</span>{/if}</span>{/if}
        </button>
        {#if auto}
        <!-- "Breiten automatisch": only the line, nothing to drag. -->
        <span class="resize auto" draggable="false"></span>
        {:else}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <span
          class="resize"
          draggable="false"
          title="Breite ziehen · Doppelklick: passend"
          data-testid="resize-{c.key}"
          onpointerdown={(e) => startResize(e, c.key)}
          ondblclick={() => autoWidth(c.key)}
        ></span>
        {/if}
      </div>
      {/if}
    {/each}
  </div>
{/snippet}

<!-- No box of its own (display: contents): the head row and the table sit in the page's layout. -->
<div class="txtable" class:fixed data-testid="{testid}-list" bind:this={rootEl} style:--stick-m={fixed ? null : `${stickTop + toolsH + headH + 8}px`}>
<!-- One head row, the same in every list (Vincent, 2026-12-07: nothing stacks); the phone puts the chips on a line below. -->
<div class="tools" bind:this={toolsEl} bind:offsetHeight={toolsH} use:stick style:top={fixed ? null : `${stickTop}px`}>
  <!-- "Alle" with the count of a filtered list under it on the phone; on the PC the count stands before "Tabelle". -->
  <span class="lead">
    {#if setSel && rows.length}
      <SelectAll ids={rows.map((t) => t.id)} {sel} {setSel} />
    {/if}
    {#if rows.length !== all.length}<span class="muted num count" data-testid="shown-count">{rows.length} von {all.length}</span>{/if}
  </span>
  {#if scopeChip || active.length}
    <div class="chips">
      {#if scopeChip}
        <button class="chip scope" class:selected={scope!.on} aria-pressed={scope!.on} data-testid="scope-chip" onclick={() => scope!.set(!scope!.on)}>
          <span class="slabel">{scope!.label}</span><span class="sn">{" · "}<span class="num">{scoped.length}</span></span>
        </button>
      {/if}
      {#if !wide && active.length}
        <!-- The phone (Vincent, 2026-12-16: "Keine separate Filterzeile"): one button for the active filters; their own
             screen lists them, opens each and deletes them. The PC keeps a chip per filter, which costs no height there. -->
        <!-- The funnel and the number only: the search shares the room (Vincent, 2026-12-26). -->
        <button class="chip fbtn" data-testid="filters-button" aria-label="Aktive Filter: {active.length}" onclick={() => (app.filtersOpen = { list, rows: base })}><Icon name="filter" /><span class="num">{active.length}</span></button>
      {:else}
      {#each active as f (f.def.key)}
        <span class="chip fchip" data-testid="filter-chip">
          <button class="flabel" onclick={() => openFilter(f.def.key)}>{filterLabel(f.def, f.filter)}</button>
          <button class="ficon" aria-label="Filter entfernen: {f.def.label}" onclick={() => app.setListFilter(list, f.def.key, null)}><Icon name="delete" /></button>
        </span>
      {/each}
      {/if}
    </div>
  {/if}
  {#if all.length}<span class="find" class:tight={scopeChip && !query}><ListSearch value={query} set={search} /></span>{/if}
  <span class="right">
    <button class="icon-btn" aria-label="Tabelle" title="Spalten und Sortierung" onclick={() => (app.tableOpen = { list, rows: base })}><Icon name="columns" /></button>
  </span>
</div>

<!-- The table, its sideways bar and "Nach oben" in one box, so the bar and the button stick to the list's scroll area. -->
<div class="body" bind:this={bodyEl}>
{#if !fixed}
  <!-- The column heads outside the sideways scroller, so they can stick under the head row; they follow it sideways. -->
  <div class="headclip" class:css-sync={cssSync} bind:this={headEl} bind:offsetHeight={headH} onscroll={fromHead} use:headSwipe style:top="{stickTop + toolsH}px" style:--hmax="{hmax}px">
    <div class="table" style:min-width="calc({grid.minRem}rem + var(--trail))">{@render thead()}</div>
  </div>
{/if}
<div class="scroll" bind:this={scrollEl} use:hscroll onscroll={fromTable}>
    <div class="table" style:min-width="calc({grid.minRem}rem + var(--trail))" bind:this={tableEl}>
      {#if fixed}{@render thead()}{/if}
      <ul>
        {#each visible as t, i (t.id)}
          {@const cat = app.categories.get(t.id)}
          {@const eff = app.effective.get(t.id)}
          {@const check = checkAt >= 0 ? app.checkState(t.id) : null}
          <!-- Right-click on a cell (mouse only; a finger's long press marks a range): its menu "Filtern nach …" (Vincent, 2026-12-17). -->
          <li data-testid={testid} class="row" style:grid-template-columns={grid.template} onpointerdown={() => (app.activeList = { list, rows: base })} oncontextmenu={(e) => cellMenu(e, t.id)}>
            <button
              class="tx grid"
              style:grid-template-columns={grid.template}
              class:selected={sel?.has(t.id)}
              use:longpress={() => range(t.id)}
              onpointerdown={(e) => (pointer = e.pointerType)}
              onclick={(e) => click(e, t.id)}
              ondblclick={() => dblclick(t.id)}
              onkeydown={(e) => rowKey(e, i)}
              onkeyup={(e) => e.key === ' ' && e.preventDefault()}
              onfocus={(e) => rememberRow(e.currentTarget)}
              aria-pressed={selectable ? !!sel?.has(t.id) : undefined}
              aria-label={counterparty(t)}
            >
              {#each layout as x (x.c.key)}
                {#if x.own}
                  <!-- The list's own column: one line per value with its symbol; what differs from the other side is filled. -->
                  <span class="td note" data-col={x.c.key}>
                    {#each x.c.lines(t) as l, j (j)}
                      <span class="nline" class:diff={l.diff} data-diff={l.diff ? '' : undefined}>{#if l.icon}<span class="src" role="img" aria-label={l.label} title={l.label}><Icon name={l.icon} /></span>{/if}<span class="ntext">{l.text}</span></span>
                    {/each}
                  </span>
                {:else}
                {@const c = x.c}
                {#if c.key === 'checked'}
                  <span class="td" data-col={c.key}></span>
                {:else if c.key === 'category'}
                  <span class="td" data-col={c.key} class:conflict={cat?.conflict} class:muted={eff?.rule}>{#if eff}<CategoryName {app} path={eff.category} />{/if}{cat?.conflict ? ' ⚠' : ''}</span>
                {:else if c.key === 'comment'}
                  <!-- One line per note, its source as a symbol in front (Vincent, 2026-12-08: not "Regel:"). -->
                  <span class="td note" data-col={c.key}>
                    {#each ctx.notes(t) as n, j (j)}
                      <span class="nline"><span class="src" role="img" aria-label={NOTE_SOURCE[n.source].label} title={NOTE_SOURCE[n.source].label}><Icon name={NOTE_SOURCE[n.source].icon} /></span><span class="ntext">{n.due ? `${formatDate(n.due)} · ` : ''}{n.text}</span></span>
                    {/each}
                  </span>
                {:else if c.key === 'rule' && eff && !eff.rule}
                  <!-- Set by hand: the bar's "Manuell" symbol and word, in the primary colour, not a chip (Vincent, 2026-12-08: a chip looks clickable). -->
                  <span class="td manual" data-col={c.key}><Icon name="label" />{MANUAL}</span>
                {:else if c.kind === 'amount'}
                  <span class="td num end" data-col={c.key} class:income={t.amountCents > 0}>{text(c, t)}</span>
                {:else}
                  <span class="td" data-col={c.key} class:num={c.key === 'iban' || c.kind === 'date'}>{text(c, t)}</span>
                {/if}
                {/if}
              {/each}
            </button>
            {#if check}
              <!-- A toggle of its own (role checkbox, so the row stays the one button of its line). -->
              <button
                class="check {check}"
                style:grid-column={checkAt + 1}
                role="checkbox"
                aria-checked={check === 'yes'}
                aria-label={CHECK_LABEL[check]}
                title={check === 'yes' || check === 'no' ? undefined : CHECK_LABEL[check]}
                aria-disabled={!canCheck(check) || undefined}
                data-testid="check"
                tabindex="-1"
                onclick={() => app.toggleCheck(t.id)}
              ><Icon name={CHECK_ICON[check]} /></button>
            {/if}
          </li>
          {#if i === marker}<li class="more" aria-hidden="true" use:more></li>{/if}
        {:else}
          <li class="muted empty">{!all.length ? empty : !searching ? 'Kein Umsatz passt zu den Filtern.' : active.length ? 'Kein Umsatz passt zu Suche und Filtern.' : 'Kein Umsatz passt zur Suche.'}</li>
        {/each}
      </ul>
    </div>
  </div>
{#if overflowW && !fixed}
  <div class="hbar" bind:this={barEl} bind:offsetHeight={hbarH} onscroll={fromBar} style:bottom={barBottom} aria-hidden="true" data-testid="{testid}-hbar">
    <div style:width="{overflowW}px"></div>
  </div>
{/if}
{#if rows.length && fixed}
  <!-- In the corner of the rows' box, clear of its sideways scroll bar. -->
  <div class="top-corner" use:totop style:bottom="{barH}px" style:right="{barW}px">
    <button class="totop" class:on={up} aria-label="Nach oben" title="Nach oben" data-testid="{testid}-top" onclick={toTop}><Icon name="toTop" /></button>
  </div>
{:else if rows.length}
  <!-- 64 px: the button (40), its gap below the last row (8) and its margin above the bars (16). -->
  <div class="top-anchor" use:totop style:bottom="calc({barBottom} + {overflowW ? hbarH : 0}px + 64px)">
    <button class="totop" class:on={up} aria-label="Nach oben" title="Nach oben" data-testid="{testid}-top" onclick={toTop}><Icon name="toTop" /></button>
  </div>
{/if}
</div>
</div>

<style>
  .txtable {
    display: contents;
    --trail: 0px;
  }
  /* A finger (Vincent, 2026-12-16: the last column's line "kann man nicht gut greifen"): room after the last column, so
     its line stays clear of the screen's edge (and of the back gesture there) when the rows are scrolled to the end, and
     every line takes a 32 px wide touch. */
  @media (pointer: coarse) {
    .txtable {
      --trail: 24px;
    }
  }
  /* The column heads follow the rows' sideways scroll in the browser itself (see cssSync). */
  .body {
    timeline-scope: --rows;
  }
  .txtable:not(.fixed) .scroll {
    scroll-timeline: --rows x;
  }
  .headclip.css-sync {
    overflow-x: hidden;
    touch-action: pan-y;
  }
  .headclip.css-sync > .table {
    animation: rows-x linear both;
    animation-timeline: --rows;
  }
  @keyframes rows-x {
    from {
      transform: none;
    }
    to {
      transform: translateX(calc(-1 * var(--hmax, 0px)));
    }
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .tx {
    width: 100%;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    /* The arrows keep the row clear of the header and of the bar at the bottom. */
    scroll-margin: var(--stick-m, 72px) 0 120px;
  }
  .tx:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: -2px;
  }
  /* One head row: "Alle", the list's chips, "Tabelle" (Vincent, 2026-12-07: nothing stacks); see the phone's below. */
  .tools {
    display: flex;
    align-items: center;
    gap: 4px 8px;
    min-height: 48px;
    padding: 0 8px 0 16px;
  }
  .right {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    white-space: nowrap;
  }
  .fchip {
    display: inline-flex;
    align-items: center;
    padding: 0;
    overflow: hidden;
  }
  .fchip button {
    border: none;
    background: transparent;
    font: inherit;
    color: inherit;
    cursor: pointer;
    min-height: 30px;
  }
  .fbtn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .fbtn :global(svg) {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }
  .flabel {
    padding: 0 4px 0 12px;
  }
  .ficon {
    display: grid;
    place-items: center;
    padding: 0 8px;
  }
  .ficon :global(svg) {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }
  /* The chips stay in the one head row: what doesn't fit scrolls sideways (Material's chip row), so the row never
     grows a line and nothing below moves when "Alle" turns into "3 ausgewählt" (2026-12-09). */
  .chips {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: var(--md-touch); /* the chips' 48 px touch targets fit, so nothing scrolls up and down */
    overflow-x: auto;
    scrollbar-width: none;
  }
  .chips > :global(.chip) {
    flex: none;
    white-space: nowrap;
  }
  .scope {
    gap: 0;
  }
  .sn {
    white-space: pre;
  }
  /* The PC: "Alle", the chips, the count (pushed right), "Tabelle". */
  .lead {
    display: contents;
  }
  .count {
    order: 2;
    margin-left: auto;
    white-space: nowrap;
  }
  .chips {
    order: 1;
  }
  .find {
    flex: 0 1 17rem;
    min-width: 9rem;
    order: 3;
    margin-left: auto;
  }
  .right {
    order: 4;
  }
  .tools:has(.count) .find,
  .find + .right {
    margin-left: 0;
  }
  /* The phone (compact window, as WIDE_QUERY; Vincent, 2026-12-16: no line of its own for the chips, vertical room
     comes first): one row. "Alle" keeps the width of "999 ausgewählt" and the count of a filtered list stands small
     under it, both always in the same place, so marking rows or filtering moves nothing; the chips scroll sideways in
     the room between it and "Tabelle". */
  @media not all and (min-width: 600px) and (min-height: 480px) {
    .tools {
      gap: 8px;
      padding-left: 12px;
    }
    .lead {
      display: grid;
      grid-template-rows: 22px 16px;
      align-content: center;
      flex: none;
      width: 8.25rem;
      min-height: var(--md-touch);
    }
    .lead > :global(.all) {
      min-height: 22px;
    }
    .count {
      grid-row: 2;
      margin: 0 0 0 28px;
      font: var(--md-label-medium);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* The chips and the search share the room before "Tabelle"; while one types, the search has all of it. */
    .chips {
      flex: 0 1 auto;
    }
    /* "Nur diese Regel" keeps its whole label: the empty search beside it is only its symbol until it is tapped, and the
       chip's number is left out (the count stands under "Alle"). With a search typed the label ends with "…". */
    .find.tight:not(:focus-within) {
      flex: none;
      width: 40px;
      min-width: 0;
    }
    .sn {
      display: none;
    }
    .chips > .scope {
      flex: 0 1 auto;
      min-width: 0;
    }
    .slabel {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .tools:has(.find:focus-within) .chips {
      display: none;
    }
    .find {
      flex: 1 1 0;
      min-width: 6rem;
      margin-left: 0;
    }
    .right {
      margin-left: 0;
    }
  }
  /* Rows off the screen skip layout and paint until they come near it (estimated at one row's height). */
  li {
    display: block;
    content-visibility: auto;
    contain-intrinsic-size: auto 49px;
  }
  /* A row: the row's button over the whole line and the "Geprüft" symbol in the same grid, at its column. */
  li.row {
    display: grid;
    gap: 0 1rem;
    padding: 0 calc(16px + var(--trail)) 0 16px;
  }
  li.row > .tx {
    grid-row: 1;
    grid-column: 1 / -1;
    margin: 0 calc(-16px - var(--trail)) 0 -16px;
    width: auto;
  }
  .check {
    grid-row: 1;
    z-index: 1;
    position: relative;
    align-self: start;
    justify-self: start;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    margin-top: 2px;
    margin-left: -4px;
    padding: 0;
    border: none;
    border-radius: var(--md-shape-full);
    background: transparent;
    color: var(--md-outline);
    cursor: pointer;
  }
  /* The touch target is 48 px (Material), around the 32 px symbol. */
  .check::after {
    content: '';
    position: absolute;
    inset: -8px;
  }
  .check :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
  .check.yes {
    color: var(--md-primary);
  }
  /* Locked by an open follow-up or without a category: greyed out, its symbol says why. */
  .check.locked,
  .check.uncategorized {
    color: var(--md-on-surface-variant);
    opacity: 0.38;
    cursor: default;
  }
  .check:focus-visible {
    outline: 2px solid var(--md-primary);
  }
  li.more {
    content-visibility: visible;
    height: 0;
    border: none;
  }
  li + li {
    border-top: 1px solid var(--md-outline-variant);
  }
  .conflict {
    color: var(--md-error);
  }
  .empty {
    padding: 16px;
  }
  .scroll {
    overflow-x: auto;
  }
  /* Where the page (or a screen's content) scrolls, the head row and the column heads stick at its top while the list
     is in view (Vincent, 2026-12-14), over the rows, in the colour of the list's surface. */
  .txtable:not(.fixed) .tools,
  .headclip {
    position: sticky;
    z-index: 2;
    background: var(--list-bg);
  }
  .headclip {
    overflow-x: auto;
    scrollbar-width: none;
  }
  .headclip::-webkit-scrollbar {
    display: none;
  }
  .hbar {
    display: none;
  }
  /* The PC (Vincent, 2026-12-11: "Es sollen nur die TAs scrollen"): the table takes the rest of its box, its rows scroll
     inside both ways under the column heads, which stay; the list's own scroll bars show (no bar of its own at the
     window's bottom). In a box without a set height it is simply as long as its rows. */
  .txtable.fixed {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    gap: inherit;
  }
  .fixed .tools {
    flex: none;
  }
  .fixed .body {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }
  .txtable.fixed .scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    scrollbar-width: auto;
    scrollbar-color: var(--md-outline) transparent;
  }
  .fixed .thead {
    position: sticky;
    top: 0;
    z-index: 2;
    background: var(--list-bg);
  }
  /* Room after the last row for "Nach oben", so at the end it doesn't cover the row. */
  .fixed ul:has(> li.row) {
    padding-bottom: 56px;
  }
  .top-corner {
    position: absolute;
    left: 0;
    height: 0;
    z-index: 3;
  }
  .top-corner .totop {
    top: auto;
    bottom: 16px;
  }
  .top-anchor {
    position: sticky;
    z-index: 1;
    height: 0;
  }
  /* Material's small FAB, round like every button here, neutral (App-Präferenzen: the strong colour only for what is
     chosen), one container level above the list as it floats over it. */
  .totop {
    position: absolute;
    top: 8px;
    right: 16px;
    display: grid;
    place-items: center;
    width: var(--md-button-height);
    height: var(--md-button-height);
    padding: 0;
    border: none;
    border-radius: var(--md-shape-full);
    background: var(--md-surface-container-high);
    color: var(--md-on-surface);
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.3);
    cursor: pointer;
    visibility: hidden;
    opacity: 0;
    transform: scale(0.6);
    transition: opacity var(--md-motion), transform var(--md-motion), visibility 0s 250ms;
  }
  .totop.on {
    visibility: visible;
    opacity: 1;
    transform: none;
    transition: opacity var(--md-motion), transform var(--md-motion);
  }
  /* The touch target is 48 px (Material), around the 40 px button. */
  .totop::after {
    content: '';
    position: absolute;
    inset: -4px;
  }
  .totop :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
  .totop:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .totop,
    .totop.on {
      transition: none;
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .scroll {
      scrollbar-width: none;
    }
    .hbar {
      display: block;
      position: sticky;
      z-index: 1;
      overflow-x: auto;
      overflow-y: hidden;
      background: var(--md-surface-container);
      scrollbar-color: var(--md-outline) var(--md-surface-container);
    }
    .hbar > div {
      height: 1px;
    }
  }
  .thead,
  .tx.grid {
    display: grid;
    gap: 0 1rem;
    padding: 0 calc(16px + var(--trail)) 0 16px;
    align-items: center;
  }
  .thead {
    border-bottom: 1px solid var(--md-outline-variant);
    color: var(--md-on-surface-variant);
    font: var(--md-label-large);
  }
  .th {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    min-height: var(--md-touch);
    border-radius: var(--md-shape-field);
    cursor: grab;
  }
  .resize {
    position: absolute;
    top: 8px;
    bottom: 8px;
    right: -0.5rem;
    width: 12px;
    margin-right: -6px;
    cursor: col-resize;
    touch-action: none;
    z-index: 1;
  }
  .resize::after {
    content: '';
    position: absolute;
    left: 5px;
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--md-outline-variant);
    border-radius: 1px;
  }
  .resize.auto {
    pointer-events: none;
  }
  .resize:hover::after {
    background: var(--md-primary);
  }
  @media (pointer: coarse) {
    .resize {
      width: 32px;
      margin-right: -16px;
    }
    .resize::after {
      left: 15px;
    }
  }
  .th.end {
    justify-content: flex-end;
  }
  .th.over {
    box-shadow: inset 3px 0 0 var(--md-primary);
  }
  .th button {
    border: none;
    background: transparent;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  .sort {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    min-height: var(--md-touch);
    padding: 0;
    text-align: left;
  }
  .sort .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mark {
    display: inline-flex;
    align-items: center;
    color: var(--md-primary);
    font-size: 0.75rem;
  }
  .mark :global(svg),
  .label.icon :global(svg) {
    width: 18px;
    height: 18px;
    fill: currentColor;
    flex: none;
  }
  .label.icon {
    display: grid;
  }
  .label.icon :global(svg) {
    width: 24px;
    height: 24px;
  }
  /* A filtered column: its name in colour, as the funnel did. */
  .sort.filtered .label {
    color: var(--md-primary);
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .tx.grid {
    min-height: 48px;
    padding-top: 8px;
    padding-bottom: 8px;
    align-items: start;
  }
  /* Every column wraps, nothing is cut off (Vincent, 2026-12-26: "Alle sollen brechen"). */
  .td {
    min-width: 0;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  :global(.oneline) .td,
  :global(.oneline) .ntext {
    white-space: nowrap;
  }
  .td.manual {
    display: flex;
    align-items: flex-start;
    gap: 4px;
    color: var(--md-primary);
    font-weight: 500;
  }
  .td.manual :global(svg) {
    width: 16px;
    height: 1lh;
    flex: none;
    fill: currentColor;
  }
  /* "Virtuell": the check in the colour of Kommentar's symbols, at the first line's height. */
  .td.mark {
    display: flex;
    color: var(--md-on-surface-variant);
  }
  .td.end {
    text-align: right;
    font-weight: 500;
  }
  .td.note {
    font-size: var(--text-secondary);
    color: var(--md-on-surface-variant);
  }
  /* Long notes wrap; the symbol stays at their first line. */
  .nline {
    display: flex;
    align-items: flex-start;
    gap: 4px;
    min-width: 0;
  }
  .ntext {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  /* What differs between the two sides of a list's own columns (Bereinigen), like the rule table's cells. */
  .nline.diff {
    background: var(--diff-bg);
    color: var(--md-on-surface);
    box-shadow: var(--diff-ring);
    border-radius: var(--md-shape-field);
    padding: 1px 6px;
    margin: 1px -6px;
  }
  .src {
    display: inline-flex;
    align-items: center;
    flex: none;
    height: 1lh;
  }
  .src :global(svg) {
    width: 16px;
    height: 16px;
    fill: currentColor;
  }
  /* Selected: colour only, no check box, so the phone keeps its width (Vincent, 2026-12-07). */
  .tx.selected {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    box-shadow: inset 4px 0 0 var(--md-primary);
  }
  .tx {
    user-select: none;
    -webkit-touch-callout: none;
  }
</style>
