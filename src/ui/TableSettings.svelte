<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { COLUMN, COLUMNS, DEFAULT_VIEW, MAX_SORT, WIDE_QUERY, columnsOf, defaultDesc, isActive, isAutoWidth, placeColumns, resetWidths, setAutoWidth, toggleColumn, widthsOf, type ColumnKey } from '../lib/table';
  import Icon from './Icon.svelte';
  import { Reorder } from './reorder.svelte';
  import SortToggle from './SortToggle.svelte';
  import { RULE_COLUMN, placeRuleColumns, resetRuleColumns, ruleColumnsOf, toggleRuleColumn } from '../lib/ruletable';
  let { app }: { app: App } = $props();

  // The rule table has its "Tabelle" too (Vincent, 2026-12-09: "Überall dieselbe Regeltabelle"): only its columns,
  // since its rows keep the rules' order and it has no filters.
  const forRules = untrack(() => !!app.tableOpen!.rules);

  // Changes apply at once; they are a view, not data, so "Rückgängig" does not take them back.
  const view = $derived(app.tableView);
  // The list that opened it: the filters here are that list's own (see App.listFilters).
  const { list, rows } = untrack(() => app.tableOpen!);
  const filters = $derived(app.filtersOf(list));
  // Columns are kept per window size: the phone has its own choice (Vincent, 2026-12-07).
  const wideQuery = window.matchMedia(WIDE_QUERY);
  let compact = $state(!wideQuery.matches);
  $effect(() => {
    const on = () => (compact = !wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });
  const columns = $derived(forRules ? ruleColumnsOf(view, compact) : columnsOf(view, compact));
  const label = (key: string) => (forRules ? RULE_COLUMN.get(key as never)!.label : COLUMN.get(key as ColumnKey)!.label);
  const unsorted = $derived(COLUMNS.filter((c) => !view.sort.some((s) => s.key === c.key)));
  // Widths have their own button, so this reset leaves them alone.
  const isDefault = $derived(
    JSON.stringify([view.columns, view.sort]) === JSON.stringify([DEFAULT_VIEW.columns, DEFAULT_VIEW.sort]) && !view.compactColumns && !Object.keys(filters).length,
  );
  // "An Bildschirm anpassen" (Vincent, 2026-12-08): the shown columns fill the window, by what their content needs. The
  // change is behind this screen, so the button shows a check for 2 s (App-Präferenzen); "doesn't fit" stays below it.
  let fitNote = $state('');
  let fitted = $state(false);
  // "Breiten automatisch" (Vincent, 2026-12-28): while on, the lists set the widths, so both buttons rest.
  const auto = $derived(isAutoWidth(view, compact));
  let fitTimer: ReturnType<typeof setTimeout> | undefined;
  function fitScreen() {
    const ok = app.fitters.get(list)?.() ?? true;
    fitNote = ok ? '' : 'Passt nicht ganz: Die Tabelle scrollt seitlich.';
    fitted = true;
    clearTimeout(fitTimer);
    fitTimer = setTimeout(() => (fitted = false), 2000);
  }
  function reset() {
    const { compactColumns: _, ...rest } = view;
    app.setTableView({ ...rest, columns: structuredClone(DEFAULT_VIEW.columns), sort: structuredClone(DEFAULT_VIEW.sort) });
    app.clearListFilters(list);
  }

  function addSort(key: string) {
    const def = COLUMN.get(key as ColumnKey);
    if (!def) return;
    app.setTableView({ ...view, sort: [...view.sort, { key: def.key, desc: defaultDesc(def) }].slice(0, MAX_SORT) });
  }
  function turn(i: number) {
    app.setTableView({ ...view, sort: view.sort.map((s, j) => (j === i ? { ...s, desc: !s.desc } : s)) });
  }
  function toggleAbs(i: number) {
    app.setTableView({ ...view, sort: view.sort.map((s, j) => (j === i ? (s.abs ? { key: s.key, desc: s.desc } : { ...s, abs: true }) : s)) });
  }
  // The columns' order: in the mode "Reihenfolge", dragged by the grip on the left, or ↑/↓ on it (like the rules in
  // Regeln and the categories in Auswertung, Vincent 2026-12-08). Closing "Tabelle" ends the mode.
  const sorting = $derived(app.sorting === 'columns');
  $effect(() => () => void (app.sorting === 'columns' && (app.sorting = null)));
  let colsEl = $state<HTMLElement>();
  let contentEl = $state<HTMLElement>();
  const reorder = new Reorder(
    () => colsEl,
    (keys, target, where) => app.setTableView(forRules ? placeRuleColumns(app.tableView, keys, target, where, compact) : placeColumns(app.tableView, keys, target, where, compact)),
    () => contentEl,
  );
  $effect.pre(() => {
    void columns;
    reorder.settle();
  });
  function removeSort(i: number) {
    app.setTableView({ ...view, sort: view.sort.filter((_, j) => j !== i) });
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="table-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.tableOpen = null)}><Icon name="close" /></button>
    <h1 id="table-title">Tabelle</h1>
  </header>
  <div class="content" bind:this={contentEl}>
    {#if !forRules}
    <section class="box" aria-labelledby="sort-title">
      <h2 id="sort-title">Sortierung</h2>
      <ol class="levels">
        {#each view.sort as s, i (s.key)}
          <li class="level" data-testid="sort-level">
            <span class="num n">{i + 1}.</span>
            <span class="grow label">{COLUMN.get(s.key)!.label}</span>
            {#if s.key === 'amount'}
              <button class="chip" class:selected={s.abs} aria-pressed={!!s.abs} onclick={() => toggleAbs(i)}>Absolut</button>
            {/if}
            <button class="icon-btn" aria-label="{COLUMN.get(s.key)!.label}: {s.desc ? 'absteigend' : 'aufsteigend'}" title={s.desc ? 'Absteigend' : 'Aufsteigend'} onclick={() => turn(i)}>
              <Icon name={s.desc ? 'down' : 'up'} />
            </button>
            <button class="icon-btn" aria-label="Sortierung entfernen: {COLUMN.get(s.key)!.label}" onclick={() => removeSort(i)}><Icon name="delete" /></button>
          </li>
        {:else}
          <li class="muted">Nach Datum, neueste zuerst.</li>
        {/each}
      </ol>
      {#if view.sort.length < MAX_SORT}
        <label class="field">
          <span>{view.sort.length ? 'Danach sortieren nach' : 'Sortieren nach'}</span>
          <select
            value=""
            onchange={(e) => {
              addSort(e.currentTarget.value);
              e.currentTarget.value = '';
            }}
          >
            <option value="" disabled>Spalte wählen</option>
            {#each unsorted as c (c.key)}<option value={c.key}>{c.label}</option>{/each}
          </select>
        </label>
      {/if}
    </section>
    {/if}

    <section class="box" aria-labelledby="cols-title">
      <div class="row"><h2 id="cols-title">Spalten</h2><SortToggle {app} list="columns" /></div>
      <p class="muted">{compact ? 'Für schmale Fenster (Handy), getrennt vom großen Fenster. Passen sie nicht nebeneinander, wischt die Tabelle seitwärts.' : 'Für große Fenster, getrennt vom Handy.'}</p>
      <!-- The width actions sit with the columns, not in the footer: three buttons there took four lines on the phone. -->
      {#if !forRules}
      <div class="row pair">
        <span id="auto-widths">Breiten automatisch für geringste Höhe</span>
        <button
          class="switch"
          role="switch"
          aria-checked={auto}
          aria-labelledby="auto-widths"
          onclick={() => {
            fitNote = '';
            app.setTableView(setAutoWidth(view, !auto, compact));
          }}><span class="handle"></span></button
        >
      </div>
      <div class="widths">
        <button class="btn fit" aria-label="An Bildschirm anpassen" disabled={auto || !rows.length} onclick={fitScreen}><span class:hide={fitted}>An Bildschirm anpassen</span><span class:hide={!fitted} aria-hidden={!fitted}><Icon name="check" /></span></button>
        <button class="btn" disabled={auto || !Object.keys(widthsOf(view, compact)).length} onclick={() => app.setTableView(resetWidths(view, compact))}>Spaltenbreiten zurücksetzen</button>
      </div>
      {#if fitNote}<p class="muted" role="status">{fitNote}</p>{/if}
      {/if}
      <ul class="cols" bind:this={colsEl} class:dragging={!!reorder.dragging} class:dropping={reorder.dropping}>
        {#each columns as c (c.key)}
          {@const def = { label: label(c.key) }}
          <li class="col" data-testid="col-{c.key}" data-key={c.key} class:lifted={reorder.dragging === c.key} style:transform={reorder.shift(c.key) ? `translateY(${reorder.shift(c.key)}px)` : null}>
            {#if sorting}
              <button
                class="icon-btn grip"
                data-grip
                aria-label="Verschieben: {def.label}"
                title="Ziehen, oder ↑/↓"
                onpointerdown={(e) => reorder.start(e, c.key, new Set([c.key]))}
                onkeydown={(e) => reorder.key(e, c.key, new Set([c.key]))}
                oncontextmenu={(e) => e.preventDefault()}><Icon name="drag" /></button
              >
            {/if}
            <label class="check grow"><input type="checkbox" checked={c.shown} onchange={() => {
                  fitNote = ''; // about the columns shown before
                  app.setTableView(forRules ? toggleRuleColumn(view, c.key as never, compact) : toggleColumn(view, c.key as ColumnKey, compact));
                }} />{def.label}</label>
            {#if !forRules}
              <button class="icon-btn fbtn" class:active={isActive(filters[c.key as ColumnKey])} aria-label="Filter {def.label}" onclick={() => (app.filtering = { list, rows, key: c.key as ColumnKey })}><Icon name="filter" /></button>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  </div>
  <DialogFooter>
    {#if forRules}
      <button class="btn" disabled={!(compact ? view.compactRuleColumns : view.ruleColumns)} onclick={() => app.setTableView(resetRuleColumns(view, compact))}>Spalten zurücksetzen</button>
    {:else}
      <button class="btn" disabled={isDefault} onclick={reset}>Spalten, Sortierung und Filter zurücksetzen</button>
    {/if}
  </DialogFooter>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 10;
    background: var(--md-surface);
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 64px;
    padding: 0 16px 0 4px;
  }
  h1 {
    margin: 0;
    font: var(--md-title-large);
  }
  .content {
    flex: 1;
    overflow: auto;
    padding: 0 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  ol,
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  p {
    margin: 0;
  }
  .level,
  .col {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 56px;
  }
  .col + .col {
    border-top: 1px solid var(--md-outline-variant);
  }
  /* While dragging the others move aside (App-Präferenzen); the same as the rules in Regeln (RuleTable). */
  .dragging .col:not(.lifted) {
    transition: transform 150ms ease;
  }
  .dropping .col {
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .dragging .col:not(.lifted) {
      transition: none;
    }
  }
  .col.lifted {
    position: relative;
    z-index: 2;
    background: var(--md-surface-container-high);
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.3);
  }
  .grip {
    flex: none;
    touch-action: none;
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .dragging .grip {
    cursor: grabbing;
  }
  .n {
    width: 1.5rem;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    cursor: pointer;
  }
  .check input {
    width: 24px;
    height: 24px;
    flex: none;
  }
  .fbtn.active {
    background: var(--md-primary);
    color: var(--md-on-primary);
  }
  select {
    min-height: var(--md-field-height);
    padding: 0 16px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
    background: transparent;
    font: inherit;
    color: inherit;
  }
  select option {
    background: var(--md-surface-container-high);
  }
  .chip {
    flex: none;
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(720px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
  }
  .widths {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  /* The check takes the text's place for 2 s, at the same width. */
  .btn.fit {
    display: inline-grid;
    place-items: center;
  }
  .btn.fit > span {
    grid-area: 1 / 1;
    display: inline-flex;
  }
  .hide {
    visibility: hidden;
  }
</style>
