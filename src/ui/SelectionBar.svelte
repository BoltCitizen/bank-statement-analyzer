<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  /**
   * The selection: a bar on top (count, "Alle auswählen") and the actions below. A tap on a transaction
   * only selects it (Vincent, 2026-12-07); everything else starts from here.
   * all: the ids "Alle auswählen" selects (none: no such button). onrule: how a rule starts from the chosen ones.
   */
  let {
    app,
    all,
    skip = false,
    del = false,
    onrule = (ids) => app.newRuleFrom(ids),
  }: { app: App; all?: string[]; skip?: boolean; del?: boolean; onrule?: (ids: string[]) => void } = $props();

  const sel = $derived(app.selection);
  const ids = $derived(sel ? [...sel] : []);
  // Only transactions entered by hand can be deleted.
  const allChosen = $derived(!!all && all.length > 0 && !!sel && all.every((id) => sel.has(id)));
  const allVirtual = $derived(!!sel && app.transactions.every((t) => !sel.has(t.id) || t.virtual));
</script>

{#if sel}
  <div class="selbar" role="toolbar" aria-label="Auswahl">
    <button class="icon-btn" aria-label="Auswahl beenden" onclick={() => (app.selection = null)}>✕</button>
    <span class="count num" data-testid="selected-count">{sel.size}</span>
    {#if all}
      <label class="all">
        <input
          type="checkbox"
          aria-label={allChosen ? 'Keinen auswählen' : 'Alle auswählen'}
          checked={allChosen}
          indeterminate={!allChosen && ids.length > 0}
          onchange={() => (app.selection = allChosen ? new Set() : new Set(all))}
        />
        <span>{allChosen ? 'Keinen' : 'Alle'}</span>
      </label>
    {/if}
  </div>
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    <button disabled={app.busy || !ids.length} onclick={() => (app.pickingMany = ids)}><Icon name="category" /><span>Kategorie</span></button>
    <button disabled={app.busy || !ids.length} onclick={() => onrule(ids)}><Icon name="filter" /><span>Regel erstellen</span></button>
    <button disabled={app.busy || !ids.length} onclick={() => (app.followingUp = ids)}><Icon name="flag" /><span>Nachverfolgen</span></button>
    <button disabled={app.busy || ids.length !== 1} title="Kommentar, virtuellen Umsatz ändern" onclick={() => ((app.picking = ids[0] ?? null), (app.selection = null))}><Icon name="list" /><span>Details</span></button>
    {#if skip}<button disabled={!ids.length} onclick={() => app.skip(ids)}><Icon name="skip" /><span>Überspringen</span></button>{/if}
    {#if del && allVirtual}<button disabled={app.busy} onclick={() => app.deleteVirtual(sel)}><Icon name="delete" /><span>Löschen</span></button>{/if}
  </div>
{/if}

<style>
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
  .all {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 0 8px;
    cursor: pointer;
  }
  .all input {
    width: 24px;
    height: 24px;
    margin: 0;
    accent-color: var(--md-primary);
    cursor: pointer;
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
    flex: 0 1 104px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    border: none;
    background: transparent;
    font: var(--md-label-large);
    min-height: 56px;
    padding: 0 4px;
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
