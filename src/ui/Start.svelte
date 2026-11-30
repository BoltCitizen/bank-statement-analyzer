<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { counterparty } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import { longpress } from '../lib/longpress';
  import Icon from './Icon.svelte';
  let { app }: { app: App } = $props();
  let input: HTMLInputElement;
  let onlyFollowUp = $state(false);

  const followUps = $derived(app.folder ? app.transactions.filter((t) => app.followUps.has(t.id)) : []);
  const shown = $derived(onlyFollowUp ? followUps : app.transactions);
  $effect(() => {
    if (!followUps.length) onlyFollowUp = false;
  });
  const sel = $derived(app.selection);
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
      <button class="btn" disabled={app.busy} onclick={() => (app.editingVirtual = '')}><Icon name="add" />Umsatz</button>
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

{#if sel}
  <div class="selbar" role="toolbar" aria-label="Auswahl">
    <button class="icon-btn" aria-label="Auswahl beenden" onclick={() => (app.selection = null)}>✕</button>
    <span class="count num" data-testid="selected-count">{sel.size}</span>
    <button class="btn text" onclick={() => (app.selection = new Set(app.transactions.filter((t) => t.virtual).map((t) => t.id)))}>Alle auswählen</button>
  </div>
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    <button disabled={app.busy} onclick={() => app.deleteVirtual(sel)}><Icon name="delete" /><span>Löschen</span></button>
  </div>
{/if}

<section class="box list" aria-label="Umsätze">
  {#if followUps.length}
    <div class="filters">
      <button class="chip" class:selected={onlyFollowUp} aria-pressed={onlyFollowUp} onclick={() => (onlyFollowUp = !onlyFollowUp)}>
        Nachverfolgen · <span class="num">{followUps.length}</span>
      </button>
    </div>
  {/if}
  {#if app.transactions.length === 0}
    <p class="muted">Noch keine Umsätze.</p>
  {:else}
    <ul>
      {#each shown as t (t.id)}
        {@const cat = app.categories.get(t.id)}
        {@const eff = app.effective.get(t.id)}
        {@const fu = app.followUps.get(t.id)}
        <li data-testid="tx">
          <button
            class="tx"
            class:selected={sel?.has(t.id)}
            use:longpress={() => t.virtual && toggle(t.id)}
            onclick={() => (sel ? t.virtual && toggle(t.id) : (app.picking = t.id))}
            aria-label="Kategorie für {counterparty(t)}"
          >
          <div class="name">
            <span class="party">{counterparty(t)}</span>
            <span class="muted small">{formatDate(t.date)} · {t.virtual ? 'Von Hand · ' : ''}{t.purpose}</span>
            {#if fu !== undefined}<span class="small followup">⚑ {app.followUpDue.get(t.id) ? `${formatDate(app.followUpDue.get(t.id)!)} · ` : ''}{fu}</span>{/if}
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
  .followup {
    color: var(--md-primary);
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
