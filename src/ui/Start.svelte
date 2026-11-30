<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { counterparty } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import { longpress } from '../lib/longpress';
  import Icon from './Icon.svelte';
  import { activeFilters, addSort, applyView, clickSort, setWidth, filterLabel, gridTemplate, isActive, moveColumn, setFilter, shownColumns, type ColumnDef, type ColumnKey, type RowContext } from '../lib/table';
  import type { Transaction } from '../lib/transactions';
  let { app }: { app: App } = $props();
  let input: HTMLInputElement;
  let onlyFollowUp = $state(false);

  // Table with headers on wide windows; two-line entries on the phone (App-Präferenzen: "Handy" below 600 × 480 px).
  const wideQuery = window.matchMedia('(min-width: 600px) and (min-height: 480px)');
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const on = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });

  const view = $derived(app.tableView);
  const ctx: RowContext = {
    category: (t) => app.effective.get(t.id)?.category ?? '',
    comment: (t) => app.notes.get(t.id) ?? '',
  };
  const cols = $derived(shownColumns(view));
  const grid = $derived(gridTemplate(cols, view.widths));
  const filters = $derived(activeFilters(view));
  const showComment = $derived(view.columns.some((c) => c.key === 'comment' && c.shown));

  const followUps = $derived(app.folder ? app.transactions.filter((t) => app.followUps.has(t.id)) : []);
  const shown = $derived(applyView(onlyFollowUp ? followUps : app.transactions, view, ctx));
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
  $effect(() => {
    if (!followUps.length) onlyFollowUp = false;
  });
  const sel = $derived(app.selection);
  const selVirtual = $derived(!!sel && app.transactions.every((t) => !sel.has(t.id) || t.virtual));
  function toggle(id: string) {
    const next = new Set(sel ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    app.selection = next.size ? next : null;
  }

  const result = $derived.by(() => {
    const r = app.lastImport;
    if (!r) return '';
    if (r.duplicateFile) return `${r.name}: schon importiert`;
    const parts = [`${r.added} neu`, `${r.known} schon vorhanden`];
    if (r.relinked) parts.push(`${r.relinked} neu zugeordnet`);
    if (r.missing) parts.push(`${r.missing} nicht mehr im Auszug`);
    return `${r.name}: ${parts.join(', ')}`;
  });
</script>

<section class="box">
  <div class="row">
    <div class="btns">
      <button class="btn" disabled={app.busy} onclick={() => input.click()}>CSV importieren</button>
      <button class="btn" disabled={app.busy} onclick={() => (app.editingVirtual = '')}><Icon name="add" />Virtuell</button>
    </div>
  </div>
  <input
    bind:this={input}
    type="file"
    accept=".csv,text/csv"
    hidden
    data-testid="csv-input"
    onchange={async () => {
      const file = input.files?.[0];
      input.value = '';
      if (file) await app.importFile(file);
    }}
  />
  <!-- The result line has its place from the start, so nothing jumps. -->
  <div class="row status">
    <p class="muted result" role="status">{result}</p>
    <!-- Table settings sit in the status line, where they cost little height. -->
    <div class="right">
      {#if shown.length !== app.transactions.length}<span class="muted num" data-testid="shown-count">{shown.length} von {app.transactions.length}</span>{/if}
      <button class="icon-btn" aria-label="Tabelle" title="Spalten und Sortierung" onclick={() => (app.tableOpen = true)}><Icon name="columns" /></button>
    </div>
  </div>
</section>

{#if sel}
  <div class="selbar" role="toolbar" aria-label="Auswahl">
    <button class="icon-btn" aria-label="Auswahl beenden" onclick={() => (app.selection = null)}>✕</button>
    <span class="count num" data-testid="selected-count">{sel.size}</span>
    <button class="btn text" onclick={() => (app.selection = new Set(shown.map((t) => t.id)))}>Alle auswählen</button>
  </div>
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    <button disabled={app.busy} onclick={() => (app.pickingMany = [...sel])}><Icon name="category" /><span>Kategorie</span></button>
    <!-- Only transactions entered by hand can be deleted. -->
    {#if selVirtual}<button disabled={app.busy} onclick={() => app.deleteVirtual(sel)}><Icon name="delete" /><span>Löschen</span></button>{/if}
  </div>
{/if}

<section class="box list" aria-label="Umsätze">
  {#if followUps.length || filters.length}
    <div class="filters">
      {#if followUps.length}
        <button class="chip" class:selected={onlyFollowUp} aria-pressed={onlyFollowUp} onclick={() => (onlyFollowUp = !onlyFollowUp)}>
          Nachverfolgen · <span class="num">{followUps.length}</span>
        </button>
      {/if}
      {#each filters as f (f.def.key)}
        <span class="chip fchip" data-testid="filter-chip">
          <button class="flabel" onclick={() => (app.filtering = f.def.key)}>{filterLabel(f.def, f.filter)}</button>
          <button class="ficon" aria-label="Filter entfernen: {f.def.label}" onclick={() => app.setTableView(setFilter(view, f.def.key, null))}><Icon name="delete" /></button>
        </span>
      {/each}
    </div>
  {/if}
  {#if app.transactions.length === 0}
    <p class="muted">Noch keine Umsätze.</p>
  {:else if wide}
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
              <button class="fbtn" class:active={isActive(view.filters[c.key])} aria-label="Filter {c.label}" onclick={() => (app.filtering = c.key)}><Icon name="filter" /></button>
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
          {#each shown as t (t.id)}
            {@const cat = app.categories.get(t.id)}
            {@const eff = app.effective.get(t.id)}
            <li data-testid="tx">
              <button
                class="tx grid"
                style:grid-template-columns={grid.template}
                class:selected={sel?.has(t.id)}
                use:longpress={() => toggle(t.id)}
                onclick={() => (sel ? toggle(t.id) : (app.picking = t.id))}
                aria-label="Kategorie für {counterparty(t)}"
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
            <li class="muted empty">Kein Umsatz passt zu den Filtern.</li>
          {/each}
        </ul>
      </div>
    </div>
  {:else}
    <ul>
      {#each shown as t (t.id)}
        {@const cat = app.categories.get(t.id)}
        {@const eff = app.effective.get(t.id)}
        {@const note = showComment ? app.notes.get(t.id) : undefined}
        <li data-testid="tx">
          <button
            class="tx"
            class:selected={sel?.has(t.id)}
            use:longpress={() => toggle(t.id)}
            onclick={() => (sel ? toggle(t.id) : (app.picking = t.id))}
            aria-label="Kategorie für {counterparty(t)}"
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
        <li class="muted empty">Kein Umsatz passt zu den Filtern.</li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  p {
    margin: 0;
  }
  .result {
    min-height: 1.5rem;
    min-width: 0;
  }
  .status {
    margin: -8px -8px -8px 0;
  }
  .list {
    padding: 8px 0;
  }
  .list > p {
    padding: 8px 16px;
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
    gap: 12px;
    align-items: center;
    padding: 8px 16px;
    min-height: 56px;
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
    font-size: 0.875rem;
  }
  .amount {
    font-size: 1.125rem;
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
  .right {
    display: flex;
    align-items: center;
    gap: 8px;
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
    cursor: pointer;
    min-height: 38px;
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
    font-size: 0.875rem;
    color: var(--md-on-surface-variant);
  }
  .tx.selected {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }
  .tx {
    user-select: none;
    -webkit-touch-callout: none;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 0 16px 8px;
  }
  .chip {
    min-height: 40px;
    padding: 0 16px;
    border-radius: var(--md-shape-chip);
    border: 1px solid var(--md-outline);
    background: transparent;
    font: var(--md-label-large);
    cursor: pointer;
  }
  .chip.selected {
    background: var(--md-primary);
    color: var(--md-on-primary);
    border-color: transparent;
  }
  .selbar {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 3;
    min-height: 64px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 16px 0 4px;
    background: var(--md-surface-container);
  }
  .count {
    flex: 1;
    font: var(--md-title-large);
  }
  .btn.text {
    border: none;
  }
  .actions {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 3;
    display: flex;
    justify-content: center;
    padding: 12px 0 calc(16px + env(safe-area-inset-bottom));
    background: var(--md-surface-container);
  }
  .actions button {
    flex: 0 1 120px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    border: none;
    background: transparent;
    font: var(--md-label-large);
    min-height: 56px;
    cursor: pointer;
  }
  .actions :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
</style>
