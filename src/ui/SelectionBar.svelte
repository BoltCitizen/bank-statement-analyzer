<script lang="ts">
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import type { IconName } from './icons';
  import { KEY } from '../lib/shortcuts';
  import type { App } from '../lib/app.svelte';
  /**
   * The selection's actions, in a bar at the bottom that lies over the page, so nothing moves (Vincent,
   * 2026-12-07: no bar on top; the count and "Alle" sit at the head of the list, see SelectAll).
   * Every action on transactions starts from here; a tap outside selection mode only shows the details.
   * The selection ends when its last row is taken out, with "Alle" unchecked, the back gesture or Escape.
   * onrule: how a rule starts from the chosen ones. decided: the list can hold categorized transactions (not
   * Kategorisieren), so it has "Regeln" and "Manuell".
   */
  let {
    app,
    skip = false,
    decided = true,
    onrule = (ids) => app.newRuleFrom(ids),
  }: { app: App; skip?: boolean; decided?: boolean; onrule?: (ids: string[]) => void } = $props();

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
  // What the lists "Regeln", "Manuell" and "Virtuell" would hold; an empty one is greyed out.
  const someRule = $derived(ids.some((id) => !!app.effective.get(id)?.rule));
  const someManual = $derived(ids.some((id) => !!app.categories.get(id)?.category));
  const someVirtual = $derived(!!sel && app.transactions.some((t) => t.virtual && sel.has(t.id)));
  const list = (kind: 'rules' | 'manual' | 'virtual') => (app.listing = { kind, ids });

  interface Action {
    icon: IconName;
    text: string;
    k: string;
    /** Accessible name when the label is shorter. */
    label?: string;
    disabled: boolean;
    run: () => void;
  }
  // Every action of this list, most used first. The set depends on the list only, never on what is selected (an
  // action that doesn't apply is disabled), so nothing moves while selecting (Vincent, 2026-12-07).
  const actions = $derived.by(() => {
    const none = app.busy || !ids.length;
    const one = ids.length === 1;
    const out: Action[] = [
      { icon: 'category', text: 'Kategorie', k: KEY.category, disabled: none, run: () => (app.pickingMany = ids) },
      { icon: 'add', text: 'Regel', k: KEY.rule, label: 'Regel erstellen', disabled: none, run: () => onrule(ids) },
      { icon: 'flag', text: 'Nachverfolgen', k: KEY.followUp, disabled: none, run: () => (app.followingUp = ids) },
    ];
    // Separate lists to change or delete what already decides the selected ones (Vincent, 2026-12-08): the rules,
    // the manual categories. "Löschen" is only inside them, never in this bar.
    if (decided) {
      out.push({ icon: 'filter', text: 'Regeln', k: KEY.rules, disabled: app.busy || !someRule, run: () => list('rules') });
      out.push({ icon: 'hand', text: 'Manuell', k: KEY.manual, disabled: app.busy || !someManual, run: () => list('manual') });
    }
    out.push({ icon: 'list', text: 'Details', k: KEY.details, disabled: app.busy || !one, run: () => ((app.picking = ids[0] ?? null), (app.selection = null)) });
    if (skip) out.push({ icon: 'skip', text: 'Überspringen', k: KEY.skip, disabled: !ids.length, run: () => app.skip(ids) });
    // The ones entered by hand, to change or delete them (Vincent, 2026-12-08: like the rules and manual ones).
    out.push({ icon: 'note', text: 'Virtuell', k: KEY.virtual, disabled: app.busy || !someVirtual, run: () => list('virtual') });
    return out;
  });
  // Material: as many actions in the bar as fit its width, the rest under "Mehr" (Vincent, 2026-12-07: "am PC
  // nicht unter Mehr, da ist in der Leiste noch viel Platz"). The phone keeps three and "Mehr".
  const SLOT = 112;
  let width = $state(window.innerWidth);
  const fit = $derived(Math.max(4, Math.floor((width - 16) / SLOT)));
  const direct = $derived(actions.length <= fit ? actions : actions.slice(0, fit - 1));
  const rest = $derived(actions.slice(direct.length));
</script>

<svelte:window bind:innerWidth={width} />

{#if sel}
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    {#each direct as a (a.text)}
      <button aria-label={a.label} aria-keyshortcuts={a.k} disabled={a.disabled} onclick={a.run}><Icon name={a.icon} /><span><Mn text={a.text} k={a.k} /></span></button>
    {/each}
    {#if rest.length}
      <div class="more">
        <button aria-haspopup="menu" aria-expanded={menu} aria-keyshortcuts={KEY.more} onclick={() => (menu = !menu)}><Icon name="more" /><span><Mn text="Mehr" k={KEY.more} /></span></button>
        {#if menu}
          <button class="scrim" aria-label="Menü schließen" onclick={() => (menu = false)}></button>
          <ul class="menu" role="menu" aria-label="Weitere Aktionen">
            {#each rest as a (a.text)}
              <li><button role="menuitem" aria-label={a.label} aria-keyshortcuts={a.k} disabled={a.disabled} onclick={() => ((menu = false), a.run())}><Icon name={a.icon} /><span><Mn text={a.text} k={a.k} /></span></button></li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  /* Material 3 bottom app bar: icon with a short label; what doesn't fit goes behind "Mehr" (Vincent, 2026-12-07). */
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
    flex: 1 1 0;
    min-width: 72px;
    max-width: 152px;
    white-space: nowrap;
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
    flex: 1 1 0;
    min-width: 72px;
    max-width: 152px;
  }
  .more > button {
    width: 100%;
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
