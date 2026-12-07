<script lang="ts">
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import type { App } from '../lib/app.svelte';
  /**
   * The selection's actions, in a bar at the bottom that lies over the page, so nothing moves (Vincent,
   * 2026-12-07: no bar on top; the count and "Alle" sit at the head of the list, see SelectAll).
   * Every action on transactions starts from here; a tap outside selection mode only shows the details.
   * The selection ends when its last row is taken out, with "Alle" unchecked, the back gesture or Escape.
   * onrule: how a rule starts from the chosen ones.
   */
  let {
    app,
    skip = false,
    del = false,
    onrule = (ids) => app.newRuleFrom(ids),
  }: { app: App; skip?: boolean; del?: boolean; onrule?: (ids: string[]) => void } = $props();

  const sel = $derived(app.selection);
  const ids = $derived(sel ? [...sel] : []);
  let menu = $state(false);
  $effect(() => {
    if (!sel) menu = false;
  });
  // Escape closes the open menu first, before it ends the selection.
  $effect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      menu = false;
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  // Only transactions entered by hand can be changed or deleted.
  const allVirtual = $derived(!!sel && app.transactions.every((t) => !sel.has(t.id) || t.virtual));
</script>

{#if sel}
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    <button aria-keyshortcuts="K" disabled={app.busy || !ids.length} onclick={() => (app.pickingMany = ids)}><Icon name="category" /><span><Mn text="Kategorie" k="K" /></span></button>
    <button aria-label="Regel erstellen" aria-keyshortcuts="R" disabled={app.busy || !ids.length} onclick={() => onrule(ids)}><Icon name="filter" /><span><Mn text="Regel" k="R" /></span></button>
    <button aria-keyshortcuts="N" disabled={app.busy || !ids.length} onclick={() => (app.followingUp = ids)}><Icon name="flag" /><span><Mn text="Nachverfolgen" k="N" /></span></button>
    <div class="more">
      <button aria-haspopup="menu" aria-expanded={menu} aria-keyshortcuts="M" onclick={() => (menu = !menu)}><Icon name="more" /><span><Mn text="Mehr" k="M" /></span></button>
      {#if menu}
        <button class="scrim" aria-label="Menü schließen" onclick={() => (menu = false)}></button>
        <ul class="menu" role="menu" aria-label="Weitere Aktionen">
          <li><button role="menuitem" aria-keyshortcuts="D" disabled={app.busy || ids.length !== 1} onclick={() => ((menu = false), (app.picking = ids[0] ?? null), (app.selection = null))}><Icon name="list" /><span><Mn text="Details" k="D" /></span></button></li>
          {#if skip}<li><button role="menuitem" aria-keyshortcuts="Ü" disabled={!ids.length} onclick={() => ((menu = false), app.skip(ids))}><Icon name="skip" /><span><Mn text="Überspringen" k="Ü" /></span></button></li>{/if}
          {#if allVirtual && ids.length === 1}<li><button role="menuitem" aria-keyshortcuts="Ä" disabled={app.busy} onclick={() => ((menu = false), (app.editingVirtual = ids[0]!), (app.selection = null))}><Icon name="edit" /><span><Mn text="Ändern" k="Ä" /></span></button></li>{/if}
          {#if del && allVirtual}<li><button role="menuitem" aria-keyshortcuts="L" disabled={app.busy} onclick={() => ((menu = false), app.deleteVirtual(sel))}><Icon name="delete" /><span><Mn text="Löschen" k="L" /></span></button></li>{/if}
        </ul>
      {/if}
    </div>
  </div>
{/if}

<style>
  /* Material 3 bottom app bar: icon with a one-word label, wrapping; the rare actions behind "Mehr" (Vincent, 2026-12-07). */
  .actions {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 3;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0 4px;
    padding: 8px 8px calc(12px + env(safe-area-inset-bottom));
    background: var(--md-surface-container);
  }
  /* On the phone it takes exactly the place of the navigation bar, so nothing moves. */
  @media (max-width: 599px) {
    .actions {
      min-height: calc(var(--nav-height) + env(safe-area-inset-bottom));
      align-content: center;
    }
  }
  .actions > button,
  .more > button {
    flex: 1 1 auto;
    min-width: 72px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 6px 4px;
    border: none;
    background: transparent;
    font: inherit;
    font-size: var(--text-secondary);
    line-height: 1.2;
    color: inherit;
    min-height: 56px;
    cursor: pointer;
  }
  .actions > button:disabled,
  .more > button:disabled {
    opacity: 0.38;
  }
  .actions :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
  .more {
    position: relative;
    display: flex;
    flex: 1 1 auto;
  }
  .scrim {
    position: fixed;
    inset: 0;
    border: none;
    background: transparent;
    cursor: default;
  }
  .menu {
    position: absolute;
    right: 0;
    bottom: calc(100% + 8px);
    min-width: 200px;
    margin: 0;
    padding: 8px 0;
    list-style: none;
    border-radius: var(--md-shape-card);
    background: var(--md-surface-container-high);
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.3);
  }
  .menu button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    padding: 0 16px;
    border: none;
    background: transparent;
    font: inherit;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .menu button:disabled {
    opacity: 0.38;
  }
</style>
