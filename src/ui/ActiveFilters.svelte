<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { filterLabel, type ColumnKey } from '../lib/table';
  import type { RuleKey } from '../lib/ruletable';
  let { app }: { app: App } = $props();

  /**
   * The phone's "Filter · N" in a list's head row (Vincent, 2026-12-16: "Keine separate Filterzeile. In der Zeile von
   * 'Alle' könnte ein Knopf sein, der die aktiven Filter zeigt und schnell löschen kann"): a screen of its own listing
   * the list's active filters. A tap on one opens its column's filter, its trash icon deletes it, "Alle löschen" deletes
   * all; with none left the screen closes. Each list filters its own rows (see App.listFilters). Rule tables use it too.
   */
  const source = untrack(() => app.filtersOpen!);
  const table = untrack(() => app.listTable(source));
  const active = $derived(table.active());
  const close = () => (app.filtersOpen = null);
  $effect(() => {
    if (!active.length) untrack(close);
  });
  function clearAll() {
    for (const f of active) table.setFilter(f.def.key, null);
    close();
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="filters-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={close}><Icon name="close" /></button>
    <h1 id="filters-title">Aktive Filter</h1>
  </header>
  <div class="content">
    <section class="box">
      <ul class="list" aria-label="Aktive Filter">
        {#each active as f (f.def.key)}
          <li data-testid="active-filter">
            <button class="item" onclick={() => (app.filtering = { ...source, key: f.def.key as ColumnKey | RuleKey })}>{filterLabel(f.def, f.filter)}</button>
            <button class="icon-btn" aria-label="Filter entfernen: {f.def.label}" onclick={() => table.setFilter(f.def.key, null)}><Icon name="delete" /></button>
          </li>
        {/each}
      </ul>
    </section>
  </div>
  <DialogFooter>
    <button class="btn" onclick={clearAll}><Icon name="delete" />Alle löschen</button>
  </DialogFooter>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 12;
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
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 0 16px 16px;
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .list li + li {
    border-top: 1px solid var(--md-outline-variant);
  }
  .item {
    flex: 1;
    min-width: 0;
    min-height: 56px;
    padding: 0 16px;
    border: none;
    background: transparent;
    color: inherit;
    font: var(--md-body-large);
    text-align: left;
    cursor: pointer;
  }
</style>
