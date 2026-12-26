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
    at,
    level,
    focus = false,
    keep = '',
    key = KEY.category,
    label = 'Kategorie',
  }: {
    /** The field's key (M); '' where several stand in one window ("Aufteilen": one per part). */
    key?: string;
    /** Its label above the value. */
    label?: string;
    /** Takes the keyboard when it opens (Vincent, 2026-12-17: "der Cursor ist gleich im Kategorienfeld"). */
    focus?: boolean;
    /** Grey in the empty field: what applies while nothing is chosen ("Bearbeiten": the category now, and from where). */
    keep?: string;
    app: App;
    /** undefined: not chosen yet; null: "Ohne". */
    category?: string | null;
    /** The category is new from "Neuer Vorgang": saved, it becomes an open Vorgang (Vincent, 2026-12-09). */
    newVorgang?: boolean;
    /** Offer "Ohne" (clears the category). */
    allowNone?: boolean;
    /** Offer closed Vorgänge after the chip "Abgeschlossene" (a manual category only: no rule is newly led to them). */
    archived?: boolean;
    /** Open "Kategorie wählen" at once (the dialog is there to choose one). */
    autoOpen?: boolean;
    /** After choosing, the back gesture goes back to "Kategorie wählen" once ("Manuell", see app.manualBack). */
    backToPicker?: boolean;
    /** The category that applies now while nothing is chosen (from a rule): "Kategorie wählen" opens at its level. */
    at?: string;
    /** Where "Kategorie wählen" opens while nothing is chosen (a level that can't be chosen itself). */
    level?: SearchState;
  } = $props();
  // Where "Kategorie wählen" was left when a category was chosen: the back gesture returns there once.
  let left: SearchState | null = null;
  // "Neuer Vorgang" is offered in every form.
  let el = $state<HTMLButtonElement>();
  // Typing on the field starts the search with what was typed (Vincent, 2026-12-17: "ich könnte gleich tippen").
  function onkeydown(e: KeyboardEvent) {
    if (e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    choose({ node: category === undefined && level ? level.node : [], text: e.key });
  }
  // Left without choosing, "Kategorie wählen" gives the keyboard back to the field (Vincent, 2026-12-17: Tab goes on
  // from it to Kommentar). After a choice the focus stays off the fields, so plain Enter saves (2026-12-16).
  let picking = false;
  $effect(() => {
    if (app.pickCategory || !picking) return;
    picking = false;
    if (!chose) el?.focus();
  });
  let chose = false;
  const choose = (resume?: SearchState) => {
    picking = true;
    chose = false;
    return (app.pickCategory = {
      current: category,
      at: category === undefined ? at : undefined,
      allowNone,
      archived,
      vorgang: true,
      resume: resume ?? (category === undefined ? level : undefined),
      onpick: (c, v, state) => {
        category = c;
        newVorgang = !!v;
        left = state ?? null;
        chose = true;
      },
    });
  };
  onMount(() => {
    if (focus) el?.focus();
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

<button class="pick" bind:this={el} aria-keyshortcuts={key || undefined} data-testid="category-field" onclick={() => choose()} {onkeydown}>
  <span class="label"><Mn text={label} k={key} /></span>
  <span class="value" class:none={category === undefined} data-testid="category-value"><span>{#if category === undefined}{keep || 'Kategorie wählen'}{:else if category === null}Ohne{:else}<CategoryName {app} path={category} newVorgang={newVorgang} />{/if}</span><Icon name="right" /></span>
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
