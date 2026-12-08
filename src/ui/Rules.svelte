<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import RuleList from './RuleList.svelte';
  let { app }: { app: App } = $props();

  const sel = $derived(app.selection);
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
    <RuleList {app} rules={app.rules} {sel} setSel={(n) => (app.selection = n)} ondelete={(id) => app.deleteRules(new Set([id]))} />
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
  p {
    margin: 0;
  }
  .list {
    padding: 8px 0;
  }
  .list > p {
    padding: 8px 16px;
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
