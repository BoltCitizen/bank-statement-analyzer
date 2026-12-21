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
  // Every action of this list, most used first. The set depends on the list only, never on what is selected (an action that
  // doesn't apply is disabled), so nothing moves while selecting (Vincent, 2026-12-07).
  const none = $derived(app.busy || !ids.length);
  // The group "Bearbeiten" (Vincent, 2026-12-21, his choice B): the big button opens the window, the small ones beside it
  // are shortcuts into one of its fields.
  const shortcuts = $derived<Action[]>([
    { icon: 'label', text: 'Manuell', k: KEY.category, disabled: none, run: () => (app.editing = { ids, focus: 'category' }) },
    { icon: 'comment', text: 'Kommentar', k: KEY.comment, disabled: none, run: () => (app.editing = { ids, focus: 'comment' }) },
    { icon: 'flag', text: 'Nachverfolgen', k: KEY.followUp, disabled: none, run: () => (app.editing = { ids, focus: 'followUp' }) },
  ]);
  const actions = $derived.by(() => {
    const one = ids.length === 1;
    // "Löschen" is only inside "Bearbeiten" and "Regel", never in this bar (Vincent, 2026-12-08).
    const out: Action[] = [
      { icon: 'rule', text: 'Regel', k: KEY.rule, disabled: none || onlyParts, run: () => (someRule ? (app.listing = { kind: 'rules', ids }) : onrule(ids)) },
      { icon: 'receipt', text: 'Details', k: KEY.details, disabled: app.busy || !one, run: () => (app.picking = ids[0] ?? null) },
      { icon: turnsOn === false ? 'checkOn' : 'checkOff', text: 'Geprüft', k: KEY.checked, disabled: none || turnsOn === null, pressed: turnsOn === false, run: () => app.checkSelected(ids) },
    ];
    // "Aufteilen" (Vincent, 2026-12-20, seldom used, so last): one marked transaction; a part opens its split one's.
    out.push({ icon: 'split', text: 'Aufteilen', k: KEY.split, disabled: app.busy || !one, run: () => app.openSplit(ids[0]!) });
    if (skip) out.push({ icon: 'skip', text: 'Überspringen', k: KEY.skip, disabled: !ids.length, run: () => app.skip(ids) });
    return out;
  });
  // Every action stands in the bar with its name, none in a menu: in one row where the window is wide enough, else the
  // group "Bearbeiten" in a row of its own above the others. It depends on the window and the list only, never on what
  // is marked, so nothing moves.
  const GROUP = 448;
  const SLOT = 84;
  let width = $state(window.innerWidth);
  const twoRows = $derived(width < GROUP + actions.length * SLOT + 16);
</script>

<svelte:window bind:innerWidth={width} />

{#if sel}
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl" use:reserve>
    <!-- The sum of the marked ones on a line of its own above the actions (Vincent, 2026-12-20). -->
    <div class="sumline"><SelectionSum rows={app.transactions} {sel} /></div>
    <div class="edit" class:alone={twoRows} role="group" aria-label="Bearbeiten">
      <button class="main" aria-keyshortcuts={KEY.editTx} disabled={none} onclick={() => (app.editing = { ids, focus: 'window' })}><Icon name="edit" /><span><Mn text="Bearbeiten" k={KEY.editTx} /></span></button>
      {#each shortcuts as a (a.text)}
        <button aria-keyshortcuts={a.k} disabled={a.disabled} onclick={a.run}><Icon name={a.icon} /><span><Mn text={a.text} k={a.k} /></span></button>
      {/each}
    </div>
    {#if twoRows}<div class="break"></div>{/if}
    {#each actions as a (a.text)}
      <button aria-keyshortcuts={a.k} aria-pressed={a.pressed} disabled={a.disabled} onclick={a.run}><Icon name={a.icon} /><span><Mn text={a.text} k={a.k} /></span></button>
    {/each}
  </div>
{/if}

<style>
  /* Material 3 bottom app bar: icon with a short label. The group's size contrast is Vincent's choice, not Material's. */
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
  .actions button {
    min-width: min-content;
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
  .actions > button {
    flex: 1 1 0;
    max-width: 152px;
  }
  .actions button:disabled {
    opacity: 0.38;
  }
  .actions :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
  .break {
    flex: 1 0 100%;
    height: 4px;
  }
  /* One pill of connected buttons: "Bearbeiten" in the bar's text size, its shortcuts one step smaller and quieter. A
     neutral surface, never the primary colour (that one means selected). A disabled one fades its content only. */
  .edit {
    display: flex;
    gap: 2px;
    margin-right: 8px;
  }
  .edit > button {
    padding: 6px 14px;
    border-radius: var(--md-shape-chip);
    background: var(--md-surface-container-highest);
    font: var(--md-label-medium);
    color: var(--md-on-surface-variant);
  }
  .edit > button :global(svg) {
    width: 20px;
    height: 20px;
  }
  .edit > button.main {
    padding: 6px 20px 6px 24px;
    font: var(--md-label-large);
    color: var(--md-on-surface);
  }
  .edit > button.main :global(svg) {
    width: 24px;
    height: 24px;
  }
  .edit > button:first-child {
    border-start-start-radius: 28px;
    border-end-start-radius: 28px;
  }
  .edit > button:last-child {
    border-start-end-radius: 28px;
    border-end-end-radius: 28px;
  }
  .edit.alone {
    margin-right: 0;
  }
  @media (max-width: 599px) {
    .edit {
      flex: 1 0 100%;
    }
    .edit > button {
      flex: 1 1 auto;
      padding: 6px;
    }
    .edit > button.main {
      padding: 6px 4px 6px 12px;
    }
    .edit > button:last-child {
      padding-right: 12px;
    }
  }
</style>
