<script lang="ts">
  import { reserve } from '../lib/selbar';
  import { KEY } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import RuleTable from './RuleTable.svelte';
  import SortToggle from './SortToggle.svelte';
  import { ruleMatches } from '../lib/rules/search';
  import { whenLabel } from '../lib/rules/chips';
  let { app }: { app: App } = $props();

  const sel = $derived(app.selection);
  $effect(() => () => void (app.sorting === 'rules' && (app.sorting = null))); // leaving Regeln ends "Reihenfolge"
  // Search and the chip "Ohne Name" (Vincent, 2026-12-08: "Such/Filterfunktion um schnell eine Regel zu finden").
  const shown = $derived(
    app.rules.filter(
      (r) =>
        (!app.ruleNoName || !r.entry.comment.trim()) &&
        ruleMatches({ nr: app.ruleNumbers.get(r.entry.rule) ?? 0, name: r.entry.comment, condition: whenLabel(r.entry.when), category: r.entry.category, note: r.entry.note }, app.ruleQuery),
    ),
  );
  // What the search hides leaves the selection, so an action never touches a rule that isn't shown.
  $effect(() => {
    const ids = new Set(shown.map((r) => r.entry.rule));
    const cur = app.selection;
    if (cur && [...cur].some((id) => !ids.has(id))) {
      const rest = [...cur].filter((id) => ids.has(id));
      app.selection = rest.length ? new Set(rest) : null;
    }
  });
  // "Namen vorschlagen" applies to the selected ones without a Name.
  const unnamed = $derived(!!sel && app.rules.some((r) => sel.has(r.entry.rule) && !r.entry.comment.trim()));
  // Bereinigen looks at rules and at manual categorizations ("Regel möglich", Vincent 2026-12-10): greyed out without both.
  const nothingToClean = $derived(!app.rules.length && ![...app.categories.values()].some((t) => !!t.category));
</script>

<section class="box">
  <div class="row top">
    <span class="btns">
      <button class="btn" disabled={app.busy || !!sel} aria-keyshortcuts={KEY.rule} onclick={() => (app.editingRule = '')}><Icon name="add" /><Mn text="Neue Regel" k={KEY.rule} /></button>
      <!-- Rules that do nothing, are superfluous or could become one (Vincent, 2026-12-09), and rules manual
           categorizations could become (2026-12-10), on their own screen. -->
      <button class="btn" disabled={app.busy || !!sel || nothingToClean} aria-keyshortcuts={KEY.cleanup} onclick={() => (app.cleaning = true)}><Icon name="cleanup" /><Mn text="Bereinigen" k={KEY.cleanup} /></button>
    </span>
    <label class="field search">
      <span>Suche</span>
      <input type="search" data-search bind:value={app.ruleQuery} autocomplete="off" placeholder="Nummer oder Text" />
    </label>
  </div>
</section>

<section class="box list" class:fill={app.rules.length > 0} aria-label="Regeln">
  {#if app.rules.length === 0}
    <p class="muted">Noch keine Regeln.</p>
  {:else}
    <RuleTable {app} rules={shown} total={app.rules.length} sortable={app.sorting === 'rules'} {sel} setSel={(n) => (app.selection = n)} ondelete={(id) => app.deleteRules(new Set([id]))}>
      {#snippet tools()}
        <button class="chip" class:selected={app.ruleNoName} aria-pressed={app.ruleNoName} onclick={() => (app.ruleNoName = !app.ruleNoName)}>Ohne Name</button>
        <SortToggle {app} list="rules" />
      {/snippet}
    </RuleTable>
    {#if !shown.length}<p class="muted">Keine Regel passt.</p>{/if}
  {/if}
</section>

{#if sel}
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl" use:reserve>
    <button aria-keyshortcuts={KEY.suggestName} disabled={app.busy || !unnamed} onclick={() => app.nameRules(sel)}><Icon name="badge" /><span><Mn text="Namen vorschlagen" k={KEY.suggestName} /></span></button>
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
  .top {
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px 16px;
  }
  /* "Neue Regel" and "Bereinigen" centred on the search field's line when they fit in one row. */
  .top .btns {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-self: flex-end;
    margin-bottom: calc((var(--md-field-height) - 40px) / 2);
  }
  .search {
    flex: 1 1 240px;
    min-width: 0;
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
