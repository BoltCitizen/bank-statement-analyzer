<script lang="ts">
  import Header from './ui/Header.svelte';
  import Setup from './ui/Setup.svelte';
  import Start from './ui/Start.svelte';
  import Settings from './ui/Settings.svelte';
  import Bottom from './ui/Bottom.svelte';
  import ImportMatch from './ui/ImportMatch.svelte';
  import CategoryPicker from './ui/CategoryPicker.svelte';
  import Migration from './ui/Migration.svelte';
  import type { App } from './lib/app.svelte';

  let { app, testBuild = false }: { app: App; testBuild?: boolean } = $props();

  $effect(() => {
    // The back gesture closes the settings page instead of leaving the app.
    const onPop = () => {
      if (closingLayer) return void (closingLayer = false); // our own history.back() after a layer closed
      if (app.picking) app.picking = null;
      else if (app.pendingMigration) app.cancelMigration();
      else if (app.pendingImport) app.cancelImport();
      else app.view = 'start';
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  });

  let layerOpen = false;
  let closingLayer = false;
  $effect(() => {
    // A full-screen layer gets a history entry, so the back gesture closes it.
    const open = !!app.pendingImport || !!app.picking || !!app.pendingMigration;
    if (open && !layerOpen) history.pushState({ layer: 'open' }, '');
    if (!open && layerOpen && history.state?.layer === 'open') {
      closingLayer = true;
      history.back();
    }
    layerOpen = open;
  });
</script>

{#if app.phase === 'ready'}
  <Header {app} />
  <main>
    {#if app.view === 'settings'}
      <Settings {app} {testBuild} />
    {:else}
      <Start {app} />
    {/if}
  </main>
  {#if app.pendingImport}
    <ImportMatch {app} />
  {/if}
  {#if app.picking}
    <CategoryPicker {app} />
  {/if}
  {#if app.pendingMigration}
    <Migration {app} />
  {/if}
{:else}
  <Setup {app} />
{/if}
<Bottom {app} />

<style>
  main {
    max-width: 720px;
    margin: 0 auto;
    padding: 8px 16px 160px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
</style>
