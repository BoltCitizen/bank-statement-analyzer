<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { counterparty } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  let { app }: { app: App } = $props();
  let input: HTMLInputElement;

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
    <button class="btn" disabled={app.busy} onclick={() => input.click()}>CSV importieren</button>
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

<section class="box list" aria-label="Umsätze">
  {#if app.transactions.length === 0}
    <p class="muted">Noch keine Umsätze.</p>
  {:else}
    <ul>
      {#each app.transactions as t (t.id)}
        {@const cat = app.categories.get(t.id)}
        {@const eff = app.effective.get(t.id)}
        <li data-testid="tx">
          <button class="tx" onclick={() => (app.picking = t.id)} aria-label="Kategorie für {counterparty(t)}">
          <div class="name">
            <span class="party">{counterparty(t)}</span>
            <span class="muted small">{formatDate(t.date)} · {t.purpose}</span>
          </div>
          <span class="num amount" class:income={t.amountCents > 0}>{t.pending ? '≈ ' : ''}{formatCents(t.amountCents)}</span>
          <span class="status" class:conflict={cat?.conflict} class:muted={eff?.rule}>{eff?.category ?? ''}{cat?.conflict ? ' ⚠' : ''}</span>
          </button>
        </li>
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
</style>
