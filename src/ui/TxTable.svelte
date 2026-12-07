<script lang="ts">
  /**
   * The transactions table: headers with sort, drag, width and filter on wide
   * windows, two-line entries on the phone. Umsätze and Kategorisieren share
   * it and its stored layout (columns, order, widths, sort).
   */
  import type { App } from '../lib/app.svelte';
  import { counterparty } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import { longpress } from '../lib/longpress';
  import Icon from './Icon.svelte';
  import { addSort, clickSort, setWidth, gridTemplate, isActive, moveColumn, shownColumns, type ColumnDef, type ColumnKey, type RowContext } from '../lib/table';
  import type { Transaction } from '../lib/transactions';
  let {
    app,
    rows,
    ctx,
    sel,
    toggle,
    testid = 'tx',
    empty = 'Keine Umsätze.',
    filters = true,
    setSel,
    onopen = (id) => (app.picking = id),
  }: {
    app: App;
    /** Already filtered and sorted. */
    rows: Transaction[];
    ctx: RowContext;
    sel: Set<string> | null;
    toggle: (id: string) => void;
    testid?: string;
    empty?: string;
    /** Filter buttons in the headers (Umsätze only). */
    filters?: boolean;
    /** Sets the whole selection; with it the list gets its small "Alle markieren" box (none: read-only list). */
    setSel?: (next: Set<string> | null) => void;
    /** A tap outside selection mode opens this transaction (default: the "Umsatz" dialog); inside a dialog pass a no-op. */
    onopen?: (id: string) => void;
  } = $props();

  // Material list pattern (Vincent, 2026-12-07): tap opens, long press (or "Alle markieren") starts selection, then a tap toggles.
  const tap = (id: string) => (sel ? toggle(id) : onopen(id));

  // "Alle markieren": every shown row in, or all out (the selection mode stays; ✕ in the bar ends it).
  const allChosen = $derived(rows.length > 0 && !!sel && rows.every((t) => sel.has(t.id)));
  const someChosen = $derived(!!sel && rows.some((t) => sel.has(t.id)));
  const markAll = () => setSel?.(allChosen ? new Set() : new Set(rows.map((t) => t.id)));

  // Table with headers on wide windows; two-line entries on the phone (App-Präferenzen: "Handy" below 600 × 480 px).
  const wideQuery = window.matchMedia('(min-width: 600px) and (min-height: 480px)');
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const on = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });

  const view = $derived(app.tableView);
  const cols = $derived(shownColumns(view));
  const grid = $derived(gridTemplate(cols, view.widths));
  const showComment = $derived(view.columns.some((c) => c.key === 'comment' && c.shown));
  const sortLevel = (key: ColumnKey) => {
    const i = view.sort.findIndex((s) => s.key === key);
    return i < 0 ? null : { n: i + 1, desc: view.sort[i]!.desc, abs: !!view.sort[i]!.abs };
  };

  // Drag and drop of column headers (mouse; on the phone the order is set under "Tabelle").
  let dragging = $state<ColumnKey | null>(null);
  let dragOver = $state<ColumnKey | null>(null);
  function drop(target: ColumnKey) {
    if (dragging) app.setTableView(moveColumn(view, dragging, target));
    dragging = dragOver = null;
  }

  // Column width: drag the right edge of a header; double-click fits it to its content.
  let resizing = false;
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  function startResize(e: PointerEvent, key: ColumnKey) {
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget as HTMLElement;
    const th = handle.parentElement!;
    const startX = e.clientX;
    const startW = th.getBoundingClientRect().width;
    resizing = true;
    handle.setPointerCapture(e.pointerId);
    let w = startW;
    const move = (ev: PointerEvent) => {
      w = Math.max(startW + ev.clientX - startX, 0);
      app.tableView = setWidth(view, key, w / remPx()); // shown at once, written on release
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      resizing = false;
      app.setTableView(setWidth(app.tableView, key, w / remPx()));
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }
  let tableEl = $state<HTMLElement | null>(null);
  function autoWidth(key: ColumnKey) {
    if (!tableEl) return;
    let px = 0;
    // Width the content needs, measured on its text (cells cut it off with "…").
    const range = document.createRange();
    const contentWidth = (el: Element) => {
      range.selectNodeContents(el);
      return range.getBoundingClientRect().width;
    };
    for (const el of tableEl.querySelectorAll<HTMLElement>(`[data-col="${key}"]`)) {
      const sort = el.querySelector('.sort');
      const filter = el.querySelector<HTMLElement>('.fbtn');
      const need = sort ? contentWidth(sort) + (filter?.offsetWidth ?? 0) : contentWidth(el);
      px = Math.max(px, need);
    }
    if (px) app.setTableView(setWidth(view, key, px / remPx() + 0.5));
  }

  function text(c: ColumnDef, t: Transaction): string {
    const v = c.get(t, ctx);
    if (c.kind === 'date') return v ? formatDate(String(v)) : '';
    if (c.kind === 'amount') return `${t.pending ? '≈ ' : ''}${formatCents(Number(v))}`;
    return String(v);
  }
</script>

{#snippet allBox()}
  {#if setSel && rows.length}
    <label class="all" title={allChosen ? 'Keine markieren' : 'Alle markieren'}>
      <input type="checkbox" aria-label={allChosen ? 'Keine markieren' : 'Alle markieren'} checked={allChosen} indeterminate={!allChosen && someChosen} onchange={markAll} />
      <span class="muted">Alle</span>
    </label>
  {/if}
{/snippet}

{#if wide}
  {@render allBox()}
  <div class="scroll">
    <div class="table" style:min-width="{grid.minRem}rem" bind:this={tableEl}>
      <div class="thead" role="row" style:grid-template-columns={grid.template}>
        {#each cols as c (c.key)}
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
            <button class="sort" title="Sortieren · mit Umschalttaste als weitere Stufe" onclick={(e) => app.setTableView(e.shiftKey ? addSort(view, c.key) : clickSort(view, c.key))}>
              <span class="label">{c.label}</span>
              {#if lvl}<span class="mark" data-testid="sort-{c.key}">{#if lvl.abs}<span>|</span>{/if}<Icon name={lvl.desc ? 'down' : 'up'} />{#if lvl.abs}<span>|</span>{/if}{#if view.sort.length > 1}<span class="num">{lvl.n}</span>{/if}</span>{/if}
            </button>
            {#if filters}<button class="fbtn" class:active={isActive(view.filters[c.key])} aria-label="Filter {c.label}" onclick={() => (app.filtering = c.key)}><Icon name="filter" /></button>{/if}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <span
              class="resize"
              draggable="false"
              title="Breite ziehen · Doppelklick: passend"
              data-testid="resize-{c.key}"
              onpointerdown={(e) => startResize(e, c.key)}
              ondblclick={() => autoWidth(c.key)}
            ></span>
          </div>
        {/each}
      </div>
      <ul>
        {#each rows as t (t.id)}
          {@const cat = app.categories.get(t.id)}
          {@const eff = app.effective.get(t.id)}
          <li data-testid={testid}>
            <button
              class="tx grid"
              style:grid-template-columns={grid.template}
              class:selected={sel?.has(t.id)}
              use:longpress={() => toggle(t.id)}
              onclick={() => tap(t.id)}
              aria-pressed={sel ? sel.has(t.id) : undefined}
              aria-label={counterparty(t)}
            >
              {#each cols as c (c.key)}
                {#if c.key === 'category'}
                  <span class="td" data-col={c.key} class:conflict={cat?.conflict} class:muted={eff?.rule}>{eff?.category ?? ''}{cat?.conflict ? ' ⚠' : ''}</span>
                {:else if c.key === 'comment'}
                  <span class="td note" data-col={c.key}>{app.notes.get(t.id) ?? ''}</span>
                {:else if c.kind === 'amount'}
                  <span class="td num end" data-col={c.key} class:income={t.amountCents > 0}>{text(c, t)}</span>
                {:else}
                  <span class="td" data-col={c.key} class:num={c.kind === 'date' || c.key === 'iban'} title={c.kind === 'text' ? text(c, t) : undefined}>{text(c, t)}</span>
                {/if}
              {/each}
            </button>
          </li>
        {:else}
          <li class="muted empty">{empty}</li>
        {/each}
      </ul>
    </div>
  </div>
{:else}
  {@render allBox()}
  <ul>
    {#each rows as t (t.id)}
      {@const cat = app.categories.get(t.id)}
      {@const eff = app.effective.get(t.id)}
      {@const note = showComment ? app.notes.get(t.id) : undefined}
      <li data-testid={testid}>
        <button
          class="tx"
          class:selected={sel?.has(t.id)}
          use:longpress={() => toggle(t.id)}
          onclick={() => tap(t.id)}
          aria-pressed={sel ? sel.has(t.id) : undefined}
          aria-label={counterparty(t)}
        >
        <div class="name">
          <span class="party">{counterparty(t)}</span>
          <span class="muted small">{formatDate(t.date)} · {t.purpose}</span>
          {#if note}<span class="small note">{note}</span>{/if}
        </div>
        <span class="num amount" class:income={t.amountCents > 0}>{t.pending ? '≈ ' : ''}{formatCents(t.amountCents)}</span>
        <span class="status" class:conflict={cat?.conflict} class:muted={eff?.rule}>{eff?.category ?? ''}{cat?.conflict ? ' ⚠' : ''}</span>
        </button>
      </li>
    {:else}
      <li class="muted empty">{empty}</li>
    {/each}
  </ul>
{/if}

<style>
  .all {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    padding: 0 16px;
    cursor: pointer;
  }
  .all input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--md-primary);
    cursor: pointer;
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
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 0.7fr);
  }
  li {
    display: block;
  }
  li + li {
    border-top: 1px solid var(--md-outline-variant);
  }
  .name {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .small {
    font-size: var(--text-secondary);
  }
  .amount {
    font-size: var(--text-amount);
    font-weight: 500;
    text-align: right;
    white-space: nowrap;
  }
  .status {
    text-align: right;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .conflict {
    color: var(--md-error);
  }
  .name > .note {
    white-space: pre-line;
    color: var(--md-on-surface-variant);
  }
  .empty {
    padding: 16px;
  }
  .scroll {
    overflow-x: auto;
  }
  .thead,
  .tx.grid {
    display: grid;
    gap: 0 1rem;
    padding: 0 16px;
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
  .resize:hover::after {
    background: var(--md-primary);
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
  .fbtn :global(svg) {
    width: 18px;
    height: 18px;
    fill: currentColor;
    flex: none;
  }
  .fbtn {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    border-radius: var(--md-shape-full);
    opacity: 0.6;
  }
  .fbtn.active {
    opacity: 1;
    color: var(--md-on-primary) !important;
    background: var(--md-primary) !important;
  }
  .tx.grid {
    min-height: 48px;
    padding-top: 8px;
    padding-bottom: 8px;
    align-items: start;
  }
  .td {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .td.end {
    text-align: right;
    font-weight: 500;
  }
  .td.note {
    white-space: pre-line;
    font-size: var(--text-secondary);
    color: var(--md-on-surface-variant);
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
