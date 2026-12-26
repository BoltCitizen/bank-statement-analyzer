<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import type { App } from '../lib/app.svelte';
  import { CATEGORY_SEP } from '../lib/names';
  import CategoryName from './CategoryName.svelte';
  import Icon from './Icon.svelte';
  import TxTable from './TxTable.svelte';
  import SelectionBar from './SelectionBar.svelte';
  let { app }: { app: App } = $props();
  let input: HTMLInputElement;

  const sel = $derived(app.selection);

  const result = $derived.by(() => {
    const r = app.lastImport;
    if (!r) return '';
    if (r.duplicateFile) return `${r.name}: schon importiert`;
    const parts = [`${r.added} neu`, `${r.known} schon vorhanden`];
    if (r.relinked) parts.push(`${r.relinked} neu zugeordnet`);
    if (r.missing) parts.push(`${r.missing} nicht mehr im Auszug`);
    return `${r.name}: ${parts.join(', ')}`;
  });
  // Closed Vorgänge the import opened again (Vincent, 2026-12-26), as long as they are open: "Rückgängig" closes them.
  const reopened = $derived((app.lastImport?.reopened ?? []).filter((v) => app.vorgangState(v.category) === 'open'));
</script>

<section class="box import">
  <div class="row">
    <div class="btns">
      <button class="btn" disabled={app.busy} aria-keyshortcuts={KEY.importCsv} onclick={() => input.click()}><Mn text="CSV importieren" k={KEY.importCsv} /></button>
      <!-- In selection mode V belongs to the bar's "Virtuell" (like "Überspringen" in Kategorisieren). -->
      <button class="btn" disabled={app.busy} aria-keyshortcuts={sel ? undefined : KEY.virtual} onclick={() => app.newVirtual()}><Icon name="add" /><Mn text="Virtuell" k={sel ? '' : KEY.virtual} /></button>
    </div>
    <!-- The result has its place from the start, so nothing jumps: on the PC right beside the buttons, on the phone on its
         own line below them (Vincent, 2026-12-11). -->
    <div class="result" role="status">
      <p class="muted line" title={result || undefined}>{result}</p>
      {#each reopened as v (v.category)}
        <p data-testid="reopened">Vorgang „<CategoryName {app} path={v.category} name={v.category.split(CATEGORY_SEP).at(-1)} />“ wieder offen: {v.count === 1 ? '1 neuer Umsatz' : `${v.count} neue Umsätze`}</p>
      {/each}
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
</section>

<SelectionBar {app} />

<!-- On the PC the list fills the rest of the window and only its rows scroll (fill). -->
<section class="box list" class:fill={app.transactions.length > 0} aria-label="Umsätze">
  {#if app.transactions.length === 0}
    <p class="muted">Noch keine Umsätze.</p>
  {:else}
    <TxTable {app} rows={app.transactions} ctx={app.rowContext} {sel} toggle={(id) => app.toggleSelected(id)} setSel={(n) => (app.selection = n)} />
  {/if}
</section>

<style>
  p {
    margin: 0;
  }
  .import .row {
    flex-wrap: wrap;
    justify-content: flex-start;
    row-gap: 12px;
  }
  .result {
    flex: 1 0 100%;
    min-height: 1.5rem;
    min-width: 0;
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .import .row {
      flex-wrap: nowrap;
    }
    /* Two lines, the result and a reopened Vorgang, are as high as the buttons: the list below doesn't move. */
    .result {
      flex: 0 1 auto;
      line-height: 20px;
    }
    /* One line beside the buttons; a long result ends with "…", the whole of it in its tooltip. */
    .line {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  .list {
    padding: 8px 0;
  }
  .list > p {
    padding: 8px 16px;
  }
</style>
