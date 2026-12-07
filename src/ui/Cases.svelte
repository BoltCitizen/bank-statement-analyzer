<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { formatCents } from '../lib/format';
  import { longpress } from '../lib/longpress';
  let { app }: { app: App } = $props();

  const sel = $derived(app.selection);
  function toggle(id: string) {
    const next = new Set(sel ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    app.selection = next.size ? next : null;
  }
  const openTotal = $derived(app.cases.filter((c) => !c.done).reduce((s, c) => s + c.open, 0));
</script>

{#if sel}
  <div class="selbar" role="toolbar" aria-label="Auswahl">
    <button class="icon-btn" aria-label="Auswahl beenden" onclick={() => (app.selection = null)}><Icon name="close" /></button>
    <span class="count num" data-testid="selected-count">{sel.size}</span>
    <button class="btn text" onclick={() => (app.selection = new Set(app.cases.map((c) => c.entry.cid)))}>Alle auswählen</button>
  </div>
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    <button disabled={app.busy} onclick={() => app.deleteCases(sel)}><Icon name="delete" /><span>Löschen</span></button>
  </div>
{/if}

<section class="box">
  <div class="row">
    <button class="btn" disabled={app.busy || !!sel} onclick={() => (app.editingCase = '')}><Icon name="add" />Neuer Fall</button>
    <span class="num total" data-testid="open-total">{openTotal ? `≈ ${formatCents(openTotal)} offen` : ''}</span>
  </div>
</section>

<section class="box list" aria-label="Fälle">
  {#if !app.cases.length}
    <p class="muted">Noch keine Erstattungen.</p>
  {:else}
    <ul>
      {#each app.cases as c (c.entry.cid)}
        <li data-testid="case">
          <button
            class="case"
            class:selected={sel?.has(c.entry.cid)}
            use:longpress={() => toggle(c.entry.cid)}
            onclick={() => (sel ? toggle(c.entry.cid) : (app.editingCase = c.entry.cid))}
          >
            <span class="name">
              <span>{c.entry.name}</span>
              <span class="muted small">{c.expenses.length} {c.expenses.length === 1 ? 'Ausgabe' : 'Ausgaben'} · {c.reimbursements.length} {c.reimbursements.length === 1 ? 'Erstattung' : 'Erstattungen'}</span>
            </span>
            <span class="num amount">{c.done ? formatCents(Math.max(c.open, 0)) : `≈ ${formatCents(c.open)}`}</span>
            <span class="status" class:muted={c.done}>{c.done ? 'Erledigt' : 'Offen'}</span>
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
  .small {
    font-size: var(--text-secondary);
  }
  .total {
    color: var(--md-on-surface-variant);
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
  li + li {
    border-top: 1px solid var(--md-outline-variant);
  }
  .case {
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(5em, auto);
    gap: 12px;
    align-items: center;
    min-height: 64px;
    padding: 8px 16px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .case.selected {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }
  .name {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .amount {
    font-size: var(--text-amount);
    text-align: right;
  }
  .status {
    text-align: right;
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
