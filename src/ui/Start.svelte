<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import Icon from './Icon.svelte';
  import TxTable from './TxTable.svelte';
  import { activeFilters, applyView, filterLabel, setFilter, type RowContext } from '../lib/table';
  let { app }: { app: App } = $props();
  let input: HTMLInputElement;
  let onlyFollowUp = $state(false);


  const view = $derived(app.tableView);
  const ctx: RowContext = {
    category: (t) => app.effective.get(t.id)?.category ?? '',
    comment: (t) => app.notes.get(t.id) ?? '',
  };
  const filters = $derived(activeFilters(view));

  const followUps = $derived(app.folder ? app.transactions.filter((t) => app.followUps.has(t.id)) : []);
  const shown = $derived(applyView(onlyFollowUp ? followUps : app.transactions, view, ctx));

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
  {:else}
    <TxTable {app} rows={shown} {ctx} {sel} {toggle} onpick={(id) => (app.picking = id)} empty="Kein Umsatz passt zu den Filtern." />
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
