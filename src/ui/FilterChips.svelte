<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { filterLabel, type TableList } from '../lib/table';
  import type { ColumnKey } from '../lib/table';
  import type { RuleKey } from '../lib/ruletable';
  import Icon from './Icon.svelte';
  /**
   * A list's active filters in its head row, the same for transactions and rules. The PC: a chip per filter. The phone
   * (Vincent, 2026-12-16: "Keine separate Filterzeile"): one button, the funnel and their number (the search shares the
   * room, 2026-12-26); its own screen lists them, opens each and deletes them.
   */
  let { app, source, wide }: { app: App; source: TableList; wide: boolean } = $props();
  const table = $derived(app.listTable(source));
  const active = $derived(table.active());
</script>

{#if !wide && active.length}
  <button class="chip fbtn" data-testid="filters-button" aria-label="Aktive Filter: {active.length}" onclick={() => (app.filtersOpen = source)}><Icon name="filter" /><span class="num">{active.length}</span></button>
{:else}
  {#each active as f (f.def.key)}
    <span class="chip fchip" data-testid="filter-chip">
      <button class="flabel" onclick={() => (app.filtering = { ...source, key: f.def.key as ColumnKey | RuleKey })}>{filterLabel(f.def, f.filter)}</button>
      <button class="ficon" aria-label="Filter entfernen: {f.def.label}" onclick={() => table.setFilter(f.def.key, null)}><Icon name="delete" /></button>
    </span>
  {/each}
{/if}

<style>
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
</style>
