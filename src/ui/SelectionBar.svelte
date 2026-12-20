<script lang="ts">
  import { reserve } from '../lib/selbar';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import SelectionSum from './SelectionSum.svelte';
  import type { IconName } from './icons';
  import { KEY } from '../lib/shortcuts';
  import type { App } from '../lib/app.svelte';
  /**
   * The selection's actions, in a bar at the bottom that lies over the page, so nothing moves (Vincent,
   * 2026-12-07: no bar on top; the count and "Alle" sit at the head of the list, see SelectAll).
   * Every action on transactions starts from here; a tap only marks, "Details" shows the one marked and keeps the
   * selection (Vincent, 2026-12-08).
   * The selection ends when its last row is taken out, with "Alle" unchecked, the back gesture or Escape.
   * onrule: how a new rule starts from the chosen ones (Kategorisieren falls back to the group's Kriterium).
   */
  let {
    app,
    skip = false,
    onrule = (ids) => app.newRuleFrom(ids),
  }: { app: App; skip?: boolean; onrule?: (ids: string[]) => void } = $props();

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
  // "Regel" lists the rules deciding some of them, else it starts a new rule at once. The virtual ones are changed and
  // deleted in "Bearbeiten" (Vincent, 2026-12-17: no list of them in between).
  // A part of a rule split counts as that rule's (Vincent, 2026-12-20: R on such a part reaches its rule).
  const someRule = $derived(ids.some((id) => !!app.effective.get(id)?.rule || app.partRules.has(id)));
  // No rule decides a part of a manual split (Vincent, 2026-12-20): "Regel" is greyed while only such parts are marked.
  const parts = $derived(new Set(app.transactions.filter((t) => t.part).map((t) => t.id)));
  const onlyParts = $derived(ids.length > 0 && ids.every((id) => parts.has(id) && !app.partRules.has(id)));

  interface Action {
    icon: IconName;
    text: string;
    k: string;
    disabled: boolean;
    run: () => void;
    /** A toggle ("Geprüft"): whether it is on for the selection. */
    pressed?: boolean;
  }
  // "Geprüft" (Vincent, 2026-12-08): checks the marked ones, or takes the checks back when all are checked; its symbol
  // shows which, like a row's. Greyed out when none of them can be checked (an open follow-up, or no category).
  const turnsOn = $derived(app.checkTurnsOn(ids));
  // Every action of this list, most used first; "Details" among the phone's first three, as a tap only marks (Vincent,
  // 2026-12-08). The set depends on the list only, never on what is selected (an
  // action that doesn't apply is disabled), so nothing moves while selecting (Vincent, 2026-12-07).
  const actions = $derived.by(() => {
    const none = app.busy || !ids.length;
    const one = ids.length === 1;
    // One action per way a category comes about (Vincent, 2026-12-08: "Kategorie" and "Manuell" side by side
    // confused, rules set categories too): "Manuell" sets or deletes the category set by hand, "Regel" changes,
    // deletes or adds the rules. "Löschen" is only inside them, never in this bar.
    const out: Action[] = [
      // "Manuell", "Kommentar" and "Nachverfolgen" open the one window "Bearbeiten" with the focus in their field
      // (Vincent, 2026-12-17: the keys stay, "aktivieren aber nur ein anderes Feld in der gleichen Sicht").
      { icon: 'label', text: 'Manuell', k: KEY.category, disabled: none, run: () => (app.editing = { ids, focus: 'category' }) },
      { icon: 'rule', text: 'Regel', k: KEY.rule, disabled: none || onlyParts, run: () => (someRule ? (app.listing = { kind: 'rules', ids }) : onrule(ids)) },
      { icon: 'receipt', text: 'Details', k: KEY.details, disabled: app.busy || !one, run: () => (app.picking = ids[0] ?? null) },
      { icon: 'comment', text: 'Kommentar', k: KEY.comment, disabled: none, run: () => (app.editing = { ids, focus: 'comment' }) },
      { icon: 'flag', text: 'Nachverfolgen', k: KEY.followUp, disabled: none, run: () => (app.editing = { ids, focus: 'followUp' }) },
      { icon: turnsOn === false ? 'checkOn' : 'checkOff', text: 'Geprüft', k: KEY.checked, disabled: none || turnsOn === null, pressed: turnsOn === false, run: () => app.checkSelected(ids) },
    ];
    // "Aufteilen" (Vincent, 2026-12-20, seldom used, so last): one marked transaction; a part opens its split one's.
    out.push({ icon: 'split', text: 'Aufteilen', k: KEY.split, disabled: app.busy || !one, run: () => app.openSplit(ids[0]!) });
    if (skip) out.push({ icon: 'skip', text: 'Überspringen', k: KEY.skip, disabled: !ids.length, run: () => app.skip(ids) });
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
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl" use:reserve>
    <!-- The sum of the marked ones on a line of its own above the actions (Vincent, 2026-12-20). -->
    <div class="sumline"><SelectionSum rows={app.transactions} {sel} /></div>
    {#each direct as a (a.text)}
      <button aria-keyshortcuts={a.k} aria-pressed={a.pressed} disabled={a.disabled} onclick={a.run}><Icon name={a.icon} /><span><Mn text={a.text} k={a.k} /></span></button>
    {/each}
    {#if rest.length}
      <div class="more">
        <button aria-haspopup="menu" aria-expanded={menu} aria-keyshortcuts={KEY.more} onclick={() => (menu = !menu)}><Icon name="more" /><span><Mn text="Mehr" k={KEY.more} /></span></button>
        {#if menu}
          <button class="scrim" aria-label="Menü schließen" onclick={() => (menu = false)}></button>
          <ul class="menu" role="menu" aria-label="Weitere Aktionen">
            {#each rest as a (a.text)}
              <li><button role={a.pressed === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={a.pressed} aria-keyshortcuts={a.k} disabled={a.disabled} onclick={() => ((menu = false), a.run())}><Icon name={a.icon} /><span><Mn text={a.text} k={a.k} /></span></button></li>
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
  .sumline {
    flex: 1 0 100%;
    display: flex;
    justify-content: center;
    padding-bottom: 4px;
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
