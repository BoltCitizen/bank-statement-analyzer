<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import type { App } from '../lib/app.svelte';
  import Icon from './Icon.svelte';
  import CategoryName from './CategoryName.svelte';
  import Mn from './Mn.svelte';
  import { onMount } from 'svelte';
  /**
   * Kategorie, Kommentar and Nachverfolgen, in this order, the same in the "Manuell" dialog and the rule
   * editor (Vincent, 2026-12-07: "Bei Regel sind Kommentare unten, bei manuellem Kategorisieren oben. Das
   * verwirrt."). The category is chosen on its own screen ("Kategorie wählen"); choosing only fills the
   * field, "Speichern" of the dialog saves everything as one step.
   */
  let {
    app,
    category = $bindable(),
    newVorgang = $bindable(false),
    comment = $bindable(''),
    commentMixed = $bindable(false),
    followUp = $bindable(''),
    allowNone = false,
    archived = false,
    autoOpen = false,
    followUpHint = '',
  }: {
    app: App;
    /** undefined: not chosen yet; null: "Ohne". */
    category?: string | null;
    /** The category is new from "Neuer Vorgang": saved, it becomes an open Vorgang (Vincent, 2026-12-09). */
    newVorgang?: boolean;
    comment?: string;
    /**
     * The transactions have different Kommentare: the empty field reads "Verschiedene" and each keeps its own until the
     * field is edited (then its text, or none, goes to all).
     */
    commentMixed?: boolean;
    followUp?: string;
    /** Offer "Ohne" (clears the category). */
    allowNone?: boolean;
    /** Offer closed Vorgänge after the chip "Abgeschlossene" (only "Manuell": no rule may lead to them). */
    archived?: boolean;
    /** Open "Kategorie wählen" at once (the dialog is there to choose one). */
    autoOpen?: boolean;
    /** Supporting text under Nachverfolgen: which transactions get it (the rule editor). */
    followUpHint?: string;
  } = $props();
  const hintId = $props.id();
  // "Neuer Vorgang" is offered in both forms (Manuell and the rule editor).
  const choose = () =>
    (app.pickCategory = {
      current: category,
      allowNone,
      archived,
      vorgang: true,
      onpick: (c, v) => {
        category = c;
        newVorgang = !!v;
      },
    });
  onMount(() => {
    if (autoOpen) choose();
  });
</script>

<section class="box" aria-label="Kategorie">
  <button class="pick" aria-keyshortcuts={KEY.category} data-testid="category-field" onclick={choose}>
    <span class="label"><Mn text="Kategorie" k={KEY.category} /></span>
    <span class="value" class:none={category === undefined} data-testid="category-value"><span>{#if category === undefined}Kategorie wählen{:else if category === null}Ohne{:else}<CategoryName {app} path={category} newVorgang={newVorgang} />{/if}</span><Icon name="right" /></span>
  </button>
  <label class="field">
    <span>Kommentar</span>
    <input bind:value={comment} autocomplete="off" placeholder={commentMixed ? 'Verschiedene' : 'optional'} oninput={() => (commentMixed = false)} />
  </label>
  <label class="field">
    <span>Nachverfolgen</span>
    <input bind:value={followUp} autocomplete="off" placeholder="optional" aria-describedby={followUpHint ? hintId : undefined} />
    {#if followUpHint}<small id={hintId} data-testid="followup-hint">{followUpHint}</small>{/if}
  </label>
</section>

<style>
  /* Looks like the text fields below it: label above, the value in an outlined box. */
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
