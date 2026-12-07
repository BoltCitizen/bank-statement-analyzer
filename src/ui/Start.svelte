<script lang="ts">
  import Mn from './Mn.svelte';
  import type { App } from '../lib/app.svelte';
  import Icon from './Icon.svelte';
  import TxTable from './TxTable.svelte';
  import SelectionBar from './SelectionBar.svelte';
  import type { RowContext } from '../lib/table';
  let { app }: { app: App } = $props();
  let input: HTMLInputElement;

  const ctx: RowContext = {
    category: (t) => app.effective.get(t.id)?.category ?? '',
    comment: (t) => app.notes.get(t.id) ?? '',
  };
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
</script>

<section class="box">
  <div class="row">
    <div class="btns">
      <button class="btn" disabled={app.busy} aria-keyshortcuts="I" onclick={() => input.click()}><Mn text="CSV importieren" k="i" /></button>
      <button class="btn" disabled={app.busy} aria-keyshortcuts="V" onclick={() => (app.editingVirtual = '')}><Icon name="add" /><Mn text="Virtuell" k="V" /></button>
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
  <p class="muted result" role="status">{result}</p>
</section>

<SelectionBar {app} del />

<section class="box list" aria-label="Umsätze">
  {#if app.transactions.length === 0}
    <p class="muted">Noch keine Umsätze.</p>
  {:else}
    <TxTable {app} rows={app.transactions} {ctx} {sel} toggle={(id) => app.toggleSelected(id)} setSel={(n) => (app.selection = n)} />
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
  .list {
    padding: 8px 0;
  }
  .list > p {
    padding: 8px 16px;
  }
</style>
