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
  import Categorize from './ui/Categorize.svelte';
  import EditDialog from './ui/EditDialog.svelte';
  import SplitDialog from './ui/SplitDialog.svelte';
  import CategoryRename from './ui/CategoryRename.svelte';
  import CategoryMove from './ui/CategoryMove.svelte';
  import CategoryMerge from './ui/CategoryMerge.svelte';
  import TableSettings from './ui/TableSettings.svelte';
  import ColumnFilter from './ui/ColumnFilter.svelte';
  import FieldMenu from './ui/FieldMenu.svelte';
  import ActiveFilters from './ui/ActiveFilters.svelte';
  import SelectionList from './ui/SelectionList.svelte';
  import Cleanup from './ui/Cleanup.svelte';
  import RuleTransactions from './ui/RuleTransactions.svelte';
  import { isMainView, viewOf, type App } from './lib/app.svelte';
  import NeverList from './ui/NeverList.svelte';
  import { saveScreen } from './lib/screen';
  import { tick } from 'svelte';
  import { KEY } from './lib/shortcuts';
  import { datePick } from './lib/datepick.svelte';
  import DatePicker from './ui/DatePicker.svelte';
  import { info } from './lib/info.svelte';
  import InfoLayer from './ui/InfoLayer.svelte';
  import CloseVorgang from './ui/CloseVorgang.svelte';
  import { altLetter, idle, isTyping, keyScope, selectAllBox, shortcutTarget, startRow, usable } from './lib/keys';

  let { app, testBuild = false }: { app: App; testBuild?: boolean } = $props();

  // Every full-screen layer; sub-screens (Umsatz details, Kategorie for a form, a column's filter) sit above the one they came from.
  const isOpen = () =>
    !!app.fieldMenu || !!app.pendingImport || !!app.picking || !!app.editing || !!app.splitting || !!app.pickCategory || app.editingChip || app.ruleSplitting || !!app.pendingMigration || app.editingRule !== null || !!app.listing || app.cleaning || !!app.ruleTxOpen || !!app.selection || !!app.tableOpen || !!app.filtersOpen || !!app.filtering || !!app.statOpen || !!app.renamingCategory || !!app.movingCategory || !!app.mergingCategory || !!app.confirmingClose || app.periodOpen || !!app.sorting || !!datePick.req || !!info.req;

  $effect(() => {
    // The back gesture closes the topmost layer instead of leaving the app.
    const onPop = () => {
      if (closingLayer) return void (closingLayer = false); // our own history.back() after a layer closed
      if (app.fieldMenu) app.fieldMenu = null; // a cell's menu lies above everything
      else if (info.req) info.req = null; // an explanation or the calendar lies above every other layer
      else if (datePick.req) datePick.req = null;
      else if (app.confirmingClose) app.confirmingClose = null; // the question before closing a Vorgang changes nothing
      else if (app.picking) app.picking = null;
      else if (app.editingChip) app.editingChip = false;
      else if (app.pickCategory) {
        if (!app.categoryUp?.()) app.pickCategory = null; // the back gesture goes up one level first
      }
      else if (app.ruleSplitting) app.ruleSplitting = false; // a rule's "Aufteilung", below "Kategorie wählen"
      else if (app.splitting) app.splitting = null; // below "Kategorie wählen", which opens from its rows
      else if (app.editing) {
        // Below "Kategorie wählen", which opens from it; after choosing, back to "Kategorie wählen" first.
        if (!app.manualBack?.()) (app.editing = null), (app.virtualFrom = null);
      }
      else if (app.filtering) app.filtering = null;
      else if (app.filtersOpen) app.filtersOpen = null; // below a column's filter, which opens from it
      else if (app.sorting === 'columns') app.sorting = null; // the mode "Reihenfolge" inside "Tabelle" first
      else if (app.tableOpen) app.tableOpen = null;
      else if (app.ruleTxOpen) app.ruleTxOpen = null; // a rule's transactions, back to its table
      else if (app.editingRule !== null) app.closeRuleEditor();
      else if (app.listing) app.listing = null;
      else if (app.cleaning) app.cleaning = false;
      else if (app.renamingCategory) app.renamingCategory = null;
      else if (app.movingCategory) app.movingCategory = null;
      else if (app.mergingCategory) app.mergingCategory = null;
      else if (app.selection) app.selection = null;
      else if (app.statOpen) app.closeStat(); // back to the category screen it was opened from, if any
      else if (app.periodOpen) app.periodOpen = false;
      else if (app.sorting) app.sorting = null; // the mode "Reihenfolge" of Auswertung or Regeln
      else if (app.pendingMigration) app.cancelMigration();
      else if (app.pendingImport) app.cancelImport();
      else app.view = viewOf(history.state?.view);
      // A layer below stays open and needs its history entry again.
      if (isOpen()) history.pushState({ layer: 'open' }, '');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  });

  $effect(() => {
    // A reload of this window shows the same screen again (App.restore; Vincent, 2026-12-26).
    if (app.phase === 'ready') saveScreen(app.screen);
  });

  $effect(() => {
    // A changed table layout is written before the page goes away.
    const onHide = () => document.visibilityState === 'hidden' && void app.flushView();
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  });

  // Keys on the PC (Vincent, 2026-12-07): they act in the topmost layer only, see lib/keys.ts.
  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing) return;
    const typing = isTyping(e.target);
    // Enter in a field is that field's own (saving, closing); it never goes on as a press of the row or button that
    // gets the focus once the dialog has closed (Vincent, 2026-12-08: saving with Enter opened a transaction).
    if (e.key === 'Enter' && typing && (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) e.preventDefault();
    const scope = keyScope();
    const ctrl = e.ctrlKey || e.metaKey;
    const press = (el: HTMLElement | null) => {
      if (!el) return;
      e.preventDefault();
      el.click();
    };
    // Escape does what the back gesture does: it closes the topmost layer or ends the selection.
    if (e.key === 'Escape') {
      if (isOpen() && history.state?.layer === 'open') history.back();
      return;
    }
    // Ctrl+Enter saves the dialog, also from inside a field.
    // Never the focused row's or button's own press, also while that button is greyed out.
    if (e.key === 'Enter' && ctrl) {
      e.preventDefault();
      return press(shortcutTarget(scope, 'Control+Enter'));
    }
    // Plain Enter saves too while no field or button has the focus, e.g. right after choosing in "Manuell" (Vincent,
    // 2026-12-16); a field or button keeps its own Enter.
    if (e.key === 'Enter' && !e.altKey && !e.shiftKey && scope !== document.body && idle(scope, e.target)) return press(shortcutTarget(scope, 'Control+Enter'));
    if (typing) {
      // Alt+letter presses the underlined button from inside a field too.
      if (e.altKey && !ctrl) {
        const k = altLetter(e.code);
        if (k) press(shortcutTarget(scope, k));
      }
      return;
    }
    if (ctrl && !e.altKey) {
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) return press(shortcutTarget(scope, KEY.undo));
      return;
    }
    if (!e.altKey && !e.repeat && e.key.toLowerCase() === KEY.selectAll.toLowerCase()) {
      // "A": all rows of the list with the focus (or the first list); the box does it, so it is one path.
      const box = selectAllBox(scope, e.target);
      if (!box || !usable(box)) return;
      e.preventDefault();
      if (!box.checked) box.click();
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) {
      // From outside a list the arrows go to the row last used, else the first one.
      if (e.target instanceof HTMLElement && e.target.closest('[role="menu"], [role="radiogroup"], [role="listbox"]')) return;
      const row = startRow(scope);
      if (!row) return;
      e.preventDefault();
      row.focus();
      return;
    }
    if (e.repeat || e.key.length !== 1) return;
    if (e.key === '/') {
      const search = [...scope.querySelectorAll<HTMLElement>('[data-search]')].find(usable);
      if (search) {
        e.preventDefault();
        search.focus();
      }
      return;
    }
    press(shortcutTarget(scope, e.altKey ? (altLetter(e.code) ?? e.key) : e.key));
  }

  $effect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Focus: a layer takes it when it opens; when it closes, it goes back where it was (else to a row), so the keys go on.
  const depth = () =>
    [app.pendingImport, app.cleaning, app.listing, app.ruleTxOpen, app.editing, app.splitting, app.editingRule !== null, app.pendingMigration, app.tableOpen, app.filtersOpen, app.filtering, app.pickCategory, app.editingChip, app.ruleSplitting, app.picking, app.statOpen, app.renamingCategory, app.movingCategory, app.mergingCategory, app.confirmingClose, app.periodOpen, datePick.req, info.req].filter(Boolean).length;
  let shownDepth = 0;
  const focusStack: (Element | null)[] = [];
  $effect(() => {
    const d = depth();
    const before = document.activeElement;
    while (shownDepth < d) {
      focusStack.push(before);
      shownDepth++;
    }
    let back: Element | null = null;
    while (shownDepth > d) {
      back = focusStack.pop() ?? null;
      shownDepth--;
    }
    const opened = focusStack.length && back === null;
    void tick().then(() => {
      const scope = keyScope();
      const active = document.activeElement;
      if (opened) {
        if (scope !== document.body && !scope.contains(active)) {
          scope.tabIndex = -1;
          scope.focus({ preventScroll: true });
        }
        return;
      }
      if (active && active !== document.body && scope.contains(active)) return;
      const to = back instanceof HTMLElement && back.isConnected && scope.contains(back) && usable(back) ? back : startRow(scope);
      if (to) to.focus({ preventScroll: true });
      else if (scope !== document.body) {
        scope.tabIndex = -1;
        scope.focus({ preventScroll: true });
      }
    });
  });

  // Another view opens at its top: the tabs stay in sight while scrolling on the PC (Vincent, 2026-12-08), so the page
  // must not keep the old view's scroll position.
  // The back gesture to Umsätze must not bring back the browser's old scroll position either.
  history.scrollRestoration = 'manual';
  $effect.pre(() => {
    void app.view;
    window.scrollTo(0, 0); // before the new view is built, so its list starts with the first rows
    document.querySelector('main')?.scrollTo(0, 0); // the PC scrolls main, not the window
  });

  // After a reload the browser still has the layer's entry; the first run below closes it if its layer isn't reopened.
  let layerOpen = history.state?.layer === 'open';
  let closingLayer = false;
  $effect(() => {
    if (app.phase !== 'ready') return;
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
  <!-- On the PC the window doesn't scroll: the header stays, and a view's list scrolls its own rows (Vincent, 2026-12-11). -->
  <div class="shell">
  <Header {app}>
    {#if isMainView(app.view)}
      <!-- Stays during a selection (inert there), so nothing moves (Vincent, 2026-12-07). On the PC the tabs stand in the
           header's row beside the title (Vincent, 2026-12-11); on the phone they are the bar at the bottom. -->
      <Nav {app} />
    {/if}
  </Header>
  <main>
    {#if app.view === 'settings'}
      <Settings {app} {testBuild} />
    {:else if app.view === 'neverGroup'}
      <NeverList {app} kind="group" />
    {:else if app.view === 'neverSuggest'}
      <NeverList {app} kind="suggest" />
    {:else if app.view === 'categorize'}
      <Categorize {app} />
    {:else if app.view === 'stats'}
      <Stats {app} />
    {:else if app.view === 'rules'}
      <Rules {app} />
    {:else}
      <Start {app} />
    {/if}
  </main>
  </div>
  {#if app.pendingImport}
    <ImportMatch {app} />
  {/if}
  <!-- "Bereinigen" lies below what opens from it: the rule editor, a rule's transactions, "Tabelle". -->
  {#if app.cleaning}
    <Cleanup {app} />
  {/if}
  <!-- The selection's list "Regel" lies below what opens from it: the rule editor, "Kategorie", the details. -->
  {#if app.listing}
    {#key app.listing}<SelectionList {app} />{/key}
  {/if}
  <!-- A rule's transactions (the count button in the rule table), below the details that open from them. -->
  {#if app.ruleTxOpen}
    {#key app.ruleTxOpen}<RuleTransactions {app} />{/key}
  {/if}
  {#if app.editing}
    <EditDialog {app} />
  {/if}
  {#if app.splitting}
    <SplitDialog {app} />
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
  {#if app.filtersOpen}
    <ActiveFilters {app} />
  {/if}
  {#if app.filtering}
    {#key app.filtering}<ColumnFilter {app} />{/key}
  {/if}
  {#if app.renamingCategory}
    <CategoryRename {app} />
  {/if}
  {#if app.movingCategory}
    <CategoryMove {app} />
  {/if}
  {#if app.mergingCategory}
    <CategoryMerge {app} />
  {/if}
  {#if app.pickCategory}
    <CategoryLayer {app} />
  {/if}
  {#if app.picking}
    <CategoryPicker {app} />
  {/if}
  {#if app.confirmingClose}
    <CloseVorgang {app} path={app.confirmingClose} />
  {/if}
  {#if datePick.req}
    {#key datePick.req}<DatePicker req={datePick.req} />{/key}
  {/if}
  {#if info.req}
    <InfoLayer req={info.req} />
  {/if}
  {#if app.fieldMenu}
    {#key app.fieldMenu}<FieldMenu {app} />{/key}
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
  .shell {
    display: contents;
  }
  /* The PC (App-Präferenzen: from 600 × 480 px): the window keeps its height and nothing in it scrolls but a view's list
     rows (Vincent, 2026-12-11: "Es sollen nur die TAs scrollen, alles bis Header bleibt immer sichtbar"). main scrolls
     only what doesn't fit (Einstellungen, a very low window); its bottom stays clear of the selection's bar. */
  @media (min-width: 600px) and (min-height: 480px) {
    .shell {
      display: flex;
      flex-direction: column;
      height: 100dvh;
    }
    main {
      flex: 1 1 0;
      min-height: 0;
      overflow: auto;
      padding-bottom: calc(16px + var(--selbar, 0px));
    }
  }
</style>
