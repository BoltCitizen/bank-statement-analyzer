<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import Icon from './Icon.svelte';
  import { isMainView, type App } from '../lib/app.svelte';
  import type { Snippet } from 'svelte';
  /** children: the tabs, which stand beside the title on the PC (Nav). */
  let { app, children }: { app: App; children?: Snippet } = $props();
  const title = $derived(app.view === 'settings' ? 'Einstellungen' : app.view === 'rules' ? 'Regeln' : app.view === 'stats' ? 'Auswertung' : app.view === 'categorize' ? 'Kategorisieren' : 'Umsätze');
</script>

<header>
  <!-- A sub-page (Einstellungen) has the back arrow and no tabs. -->
  {#if !isMainView(app.view)}
    <button class="icon-btn" aria-label="Zurück" onclick={() => history.back()}><Icon name="back" /></button>
  {/if}
  <h1>{title}</h1>
  {@render children?.()}
  <span class="gap"></span>
  <button class="icon-btn" aria-label="Rückgängig" title="Rückgängig (Strg+Z)" aria-keyshortcuts={KEY.undo} disabled={!app.canUndo || app.busy} onclick={() => app.undo()}>
    <Icon name="undo" />
  </button>
  <button
    class="icon-btn"
    aria-label="Einstellungen"
    title="Einstellungen"
    disabled={app.view === 'settings'}
    onclick={() => {
      history.pushState({ view: 'settings' }, '');
      app.view = 'settings';
    }}
  >
    <Icon name="settings" />
  </button>
</header>

<style>
  header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 64px;
    padding: 0 4px 0 16px;
    background: var(--md-surface);
  }
  header:has(> .icon-btn:first-child) {
    padding-left: 4px;
  }
  h1 {
    margin: 0;
    font: var(--md-title-large);
    white-space: nowrap;
  }
  /* Pushes "Rückgängig" and the gear to the right edge, whatever stands beside the title. */
  .gap {
    flex: 1;
  }
</style>
