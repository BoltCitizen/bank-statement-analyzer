<script lang="ts">
  import Header from './ui/Header.svelte';
  import Setup from './ui/Setup.svelte';
  import Start from './ui/Start.svelte';
  import Settings from './ui/Settings.svelte';
  import Bottom from './ui/Bottom.svelte';
  import ImportMatch from './ui/ImportMatch.svelte';
  import CategoryPicker from './ui/CategoryPicker.svelte';
  import CategoryLayer from './ui/CategoryLayer.svelte';
  import Migration from './ui/Migration.svelte';
  import Rules from './ui/Rules.svelte';
  import Stats from './ui/Stats.svelte';
  import RuleEditor from './ui/RuleEditor.svelte';
  import Nav from './ui/Nav.svelte';
  import VirtualForm from './ui/VirtualForm.svelte';
  import Cases from './ui/Cases.svelte';
  import Categorize from './ui/Categorize.svelte';
  import BulkCategory from './ui/BulkCategory.svelte';
  import FollowUpForm from './ui/FollowUpForm.svelte';
  import CaseForm from './ui/CaseForm.svelte';
  import TableSettings from './ui/TableSettings.svelte';
  import ColumnFilter from './ui/ColumnFilter.svelte';
  import type { App } from './lib/app.svelte';

  let { app, testBuild = false }: { app: App; testBuild?: boolean } = $props();

  // Every full-screen layer; sub-screens (Umsatz details, Kategorie for a form, a column's filter) sit above the one they came from.
  const isOpen = () =>
    !!app.pendingImport || !!app.picking || !!app.pickingMany || !!app.pickCategory || app.editingChip || !!app.followingUp || !!app.pendingMigration || app.editingRule !== null || !!app.selection || app.editingVirtual !== null || app.editingCase !== null || !!app.tableOpen || !!app.filtering;

  $effect(() => {
    // The back gesture closes the topmost layer instead of leaving the app.
    const onPop = () => {
      if (closingLayer) return void (closingLayer = false); // our own history.back() after a layer closed
      if (app.editingVirtual !== null) app.editingVirtual = null;
      else if (app.picking) app.picking = null;
      else if (app.editingChip) app.editingChip = false;
      else if (app.pickCategory) app.pickCategory = null;
      else if (app.filtering) app.filtering = null;
      else if (app.tableOpen) app.tableOpen = null;
      else if (app.editingCase !== null) app.editingCase = null;
      else if (app.pickingMany) app.pickingMany = null;
      else if (app.followingUp) app.followingUp = null;
      else if (app.editingRule !== null) app.closeRuleEditor();
      else if (app.selection) app.selection = null;
      else if (app.pendingMigration) app.cancelMigration();
      else if (app.pendingImport) app.cancelImport();
      else app.view = (history.state?.view as typeof app.view | undefined) ?? 'start';
      // A layer below stays open and needs its history entry again.
      if (isOpen()) history.pushState({ layer: 'open' }, '');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  });

  $effect(() => {
    // A changed table layout is written before the page goes away.
    const onHide = () => document.visibilityState === 'hidden' && void app.flushView();
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  });

  $effect(() => {
    // Escape does what the back gesture does: it closes the topmost layer or ends the selection.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && isOpen() && history.state?.layer === 'open') history.back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let layerOpen = false;
  let closingLayer = false;
  $effect(() => {
    // A full-screen layer gets a history entry, so the back gesture closes it.
    const open = isOpen();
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
  {#if app.view !== 'settings'}
    <!-- Stays during a selection (inert there), so nothing moves (Vincent, 2026-12-07). -->
    <Nav {app} />
  {/if}
  <main>
    {#if app.view === 'settings'}
      <Settings {app} {testBuild} />
    {:else if app.view === 'categorize'}
      <Categorize {app} />
    {:else if app.view === 'cases'}
      <Cases {app} />
    {:else if app.view === 'stats'}
      <Stats {app} />
    {:else if app.view === 'rules'}
      <Rules {app} />
    {:else}
      <Start {app} />
    {/if}
  </main>
  {#if app.pendingImport}
    <ImportMatch {app} />
  {/if}
  {#if app.pickingMany}
    <BulkCategory {app} />
  {/if}
  {#if app.followingUp}
    <FollowUpForm {app} />
  {/if}
  {#if app.editingCase !== null}
    <CaseForm {app} />
  {/if}
  {#if app.editingVirtual !== null}
    <VirtualForm {app} />
  {/if}
  {#if app.editingRule !== null}
    <RuleEditor {app} />
  {/if}
  {#if app.pendingMigration}
    <Migration {app} />
  {/if}
  {#if app.tableOpen}
    <TableSettings {app} />
  {/if}
  {#if app.filtering}
    {#key app.filtering}<ColumnFilter {app} />{/key}
  {/if}
  {#if app.pickCategory}
    <CategoryLayer {app} />
  {/if}
  {#if app.picking}
    <CategoryPicker {app} />
  {/if}
{:else}
  <Setup {app} />
{/if}
<Bottom {app} />

<style>
  /* Every view uses the full width of the window, on the phone and the laptop (Vincent, 2026-11-30). */
  main {
    padding: 8px 16px 160px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  @media (min-width: 600px) {
    main {
      padding-left: 24px;
      padding-right: 24px;
    }
  }
</style>
