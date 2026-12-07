<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { whenLabel } from '../lib/rules/chips';
  import CondText from './CondText.svelte';
  import SelectAll from './SelectAll.svelte';
  import { longpress } from '../lib/longpress';
  let { app }: { app: App } = $props();

  const sel = $derived(app.selection);
  function toggle(id: string) {
    const next = new Set(sel ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    app.selection = next.size ? next : null;
  }
  function tap(id: string) {
    if (sel) toggle(id);
    else app.editingRule = id;
  }
</script>

<section class="box">
  <div class="row">
    <button class="btn" disabled={app.busy || !!sel} aria-keyshortcuts={KEY.rule} onclick={() => (app.editingRule = '')}><Icon name="add" /><Mn text="Neue Regel" k={KEY.rule} /></button>
  </div>
</section>

<section class="box list" aria-label="Regeln">
  {#if app.rules.length === 0}
    <p class="muted">Noch keine Regeln.</p>
  {:else}
    <div class="listhead"><SelectAll ids={app.rules.map((r) => r.entry.rule)} {sel} setSel={(n) => (app.selection = n)} /></div>
    <ul>
      {#each app.rules as r (r.entry.rule)}
        <li data-testid="rule">
          <button
            class="rule"
            class:selected={sel?.has(r.entry.rule)}
            use:longpress={() => toggle(r.entry.rule)}
            onclick={() => tap(r.entry.rule)}
            aria-pressed={sel ? sel.has(r.entry.rule) : undefined}
          >
            <div class="name">
              {#if r.error}<span class="error">⚠ {whenLabel(r.entry.when)}</span>{:else}<CondText when={r.entry.when} />{/if}
              {#if r.error}<span class="small error">{r.error}</span>{:else if r.entry.comment}<span class="muted small">{r.entry.comment}</span>{/if}
            </div>
            <span class="num amount" aria-label="Umsätze">{app.ruleCounts.get(r.entry.rule) ?? 0}</span>
            <span class="status">{r.entry.category}</span>
          </button>
          <button class="icon-btn" aria-label="Regel löschen: {whenLabel(r.entry.when)}" title="Regel löschen" disabled={app.busy || !!sel} onclick={() => app.deleteRules(new Set([r.entry.rule]))}><Icon name="delete" /></button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

{#if sel}
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    <button aria-keyshortcuts={KEY.moveUp} disabled={app.busy} onclick={() => app.moveRules(sel, -1)}><Icon name="up" /><span><Mn text="Nach oben" k={KEY.moveUp} /></span></button>
    <button aria-keyshortcuts={KEY.moveDown} disabled={app.busy} onclick={() => app.moveRules(sel, 1)}><Icon name="down" /><span><Mn text="Nach unten" k={KEY.moveDown} /></span></button>
    <button aria-keyshortcuts={KEY.delete} disabled={app.busy} onclick={() => app.deleteRules(sel)}><Icon name="delete" /><span><Mn text="Löschen" k={KEY.delete} /></span></button>
  </div>
{/if}

<style>
  .small {
    font-size: var(--text-secondary);
  }
  p {
    margin: 0;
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
  .list li {
    display: flex;
    align-items: center;
    padding-right: 8px;
  }
  .list li > .icon-btn {
    flex: none;
  }
  .rule {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 0.7fr);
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
  .rule.selected {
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
    font-size: 1.25rem;
    text-align: center;
    min-width: 3ch;
  }
  .status {
    text-align: right;
    overflow-wrap: anywhere;
  }
  .error {
    color: var(--md-error);
  }
  /* "Alle" and the count at the head of the list (Vincent, 2026-12-07: no bar on top, nothing moves). */
  .listhead {
    display: flex;
    align-items: center;
    min-height: 48px;
    padding: 0 16px;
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
  .actions button:disabled {
    opacity: 0.38;
  }
  .actions :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
</style>
