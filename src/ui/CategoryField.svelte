<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import type { App, SearchState } from '../lib/app.svelte';
  import Icon from './Icon.svelte';
  import CategoryName from './CategoryName.svelte';
  import Mn from './Mn.svelte';
  import { onMount } from 'svelte';
  /**
   * The field "Kategorie" of every form that sets a category: "Manuell" and the rule editor (in CategoryFields, with
   * Kommentar and Nachverfolgen) and "Virtuell" (Vincent, 2026-12-11: "Feld Kategorie, änderbar", there too). The
   * category is chosen on its own screen ("Kategorie wählen"); choosing only fills the field, "Speichern" of the form
   * saves it.
   */
  let {
    app,
    category = $bindable(),
    newVorgang = $bindable(false),
    allowNone = false,
    archived = false,
    autoOpen = false,
    backToPicker = false,
    level,
  }: {
    app: App;
    /** undefined: not chosen yet; null: "Ohne". */
    category?: string | null;
    /** The category is new from "Neuer Vorgang": saved, it becomes an open Vorgang (Vincent, 2026-12-09). */
    newVorgang?: boolean;
    /** Offer "Ohne" (clears the category). */
    allowNone?: boolean;
    /** Offer closed Vorgänge after the chip "Abgeschlossene" (a manual category only: no rule may lead to them). */
    archived?: boolean;
    /** Open "Kategorie wählen" at once (the dialog is there to choose one). */
    autoOpen?: boolean;
    /** After choosing, the back gesture goes back to "Kategorie wählen" once ("Manuell", see app.manualBack). */
    backToPicker?: boolean;
    /** Where "Kategorie wählen" opens while nothing is chosen (a level that can't be chosen itself). */
    level?: SearchState;
  } = $props();
  // Where "Kategorie wählen" was left when a category was chosen: the back gesture returns there once.
  let left: SearchState | null = null;
  // "Neuer Vorgang" is offered in every form.
  const choose = (resume?: SearchState) =>
    (app.pickCategory = {
      current: category,
      allowNone,
      archived,
      vorgang: true,
      resume: resume ?? (category === undefined ? level : undefined),
      onpick: (c, v, state) => {
        category = c;
        newVorgang = !!v;
        left = state ?? null;
      },
    });
  onMount(() => {
    if (autoOpen) choose();
    if (!backToPicker) return;
    // Vincent, 2026-12-10: back from "Manuell" left it for the screen below instead of going back to the choice.
    app.manualBack = () => {
      if (!left) return false;
      const at = left;
      left = null;
      choose(at);
      return true;
    };
    return () => (app.manualBack = null);
  });
</script>

<button class="pick" aria-keyshortcuts={KEY.category} data-testid="category-field" onclick={() => choose()}>
  <span class="label"><Mn text="Kategorie" k={KEY.category} /></span>
  <span class="value" class:none={category === undefined} data-testid="category-value"><span>{#if category === undefined}Kategorie wählen{:else if category === null}Ohne{:else}<CategoryName {app} path={category} newVorgang={newVorgang} />{/if}</span><Icon name="right" /></span>
</button>

<style>
  /* Looks like the text fields around it: label above, the value in an outlined box. */
  .pick {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .value {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: var(--md-field-height);
    padding: 0 8px 0 16px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
    overflow-wrap: anywhere;
  }
  .value.none {
    color: var(--md-on-surface-variant);
  }
  .value :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
    flex: none;
  }
  .pick:focus-visible {
    outline: none;
  }
  .pick:focus-visible .value {
    outline: 2px solid var(--md-primary);
    outline-offset: -1px;
  }
</style>
