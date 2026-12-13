<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import Icon from './Icon.svelte';
  import { inSettings, type App, type View } from '../lib/app.svelte';
  let { app }: { app: App } = $props();
  const TITLES: Record<View, string> = {
    start: 'Umsätze',
    categorize: 'Kategorisieren',
    stats: 'Auswertung',
    rules: 'Regeln',
    settings: 'Einstellungen',
    neverGroup: 'Nie gruppieren',
    neverSuggest: 'Nie vorschlagen',
  };
  const title = $derived(TITLES[app.view]);
  // Einstellungen and its sub-pages: the back arrow returns where they came from; the gear has nothing more to open.
  const settings = $derived(inSettings(app.view));
</script>

<header>
  {#if settings}
    <button class="icon-btn" aria-label="Zurück" onclick={() => history.back()}><Icon name="back" /></button>
  {/if}
  <h1>{title}</h1>
  <button class="icon-btn" aria-label="Rückgängig" title="Rückgängig (Strg+Z)" aria-keyshortcuts={KEY.undo} disabled={!app.canUndo || app.busy} onclick={() => app.undo()}>
    <Icon name="undo" />
  </button>
  <button
    class="icon-btn"
    aria-label="Einstellungen"
    title="Einstellungen"
    disabled={settings}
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
    flex: 1;
    margin: 0;
    font: var(--md-title-large);
    white-space: nowrap;
  }
</style>
