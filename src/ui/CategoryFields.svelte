<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import type { App, SearchState } from '../lib/app.svelte';
  import Icon from './Icon.svelte';
  import CategoryName from './CategoryName.svelte';
  import Mn from './Mn.svelte';
  import NoteField from './NoteField.svelte';
  import { onMount, type Snippet } from 'svelte';
  /**
   * Kategorie, Kommentar and Nachverfolgen, in this order, the same in the "Manuell" dialog and the rule
   * editor (Vincent, 2026-12-07: "Bei Regel sind Kommentare unten, bei manuellem Kategorisieren oben. Das
   * verwirrt."). The category is chosen on its own screen ("Kategorie wählen"); choosing only fills the
   * field, "Speichern" of the dialog saves everything as one step. Kommentar and Nachverfolgen are the same field
   * (NoteField): it shows what the transactions share, emptied it takes theirs away, "Verschiedene" when theirs differ
   * (Vincent, 2026-12-09).
   */
  let {
    app,
    category = $bindable(),
    newVorgang = $bindable(false),
    comment = $bindable(''),
    commentMixed = $bindable(false),
    followUp = $bindable(''),
    followUpMixed = $bindable(false),
    allowNone = false,
    archived = false,
    autoOpen = false,
    backToPicker = false,
    followUpHint = '',
    children,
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
    /** The transactions have different Nachverfolgen (or some none): like commentMixed. */
    followUpMixed?: boolean;
    /** Offer "Ohne" (clears the category). */
    allowNone?: boolean;
    /** Offer closed Vorgänge after the chip "Abgeschlossene" (only "Manuell": no rule may lead to them). */
    archived?: boolean;
    /** Open "Kategorie wählen" at once (the dialog is there to choose one). */
    autoOpen?: boolean;
    /** After choosing, the back gesture goes back to "Kategorie wählen" once ("Manuell", see app.manualBack). */
    backToPicker?: boolean;
    /** Supporting text under Nachverfolgen: which transactions get it (the rule editor). */
    followUpHint?: string;
    /** More fields at the end of the box (the rule editor's "Nachverfolgen der Ausgewählten"). */
    children?: Snippet;
  } = $props();
  // Where "Kategorie wählen" was left when a category was chosen: the back gesture returns there once.
  let left: SearchState | null = null;
  // "Neuer Vorgang" is offered in both forms (Manuell and the rule editor).
  const choose = (resume?: SearchState) =>
    (app.pickCategory = {
      current: category,
      allowNone,
      archived,
      vorgang: true,
      resume,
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

<section class="box" aria-label="Kategorie">
  <button class="pick" aria-keyshortcuts={KEY.category} data-testid="category-field" onclick={() => choose()}>
    <span class="label"><Mn text="Kategorie" k={KEY.category} /></span>
    <span class="value" class:none={category === undefined} data-testid="category-value"><span>{#if category === undefined}Kategorie wählen{:else if category === null}Ohne{:else}<CategoryName {app} path={category} newVorgang={newVorgang} />{/if}</span><Icon name="right" /></span>
  </button>
  <NoteField label="Kommentar" bind:value={comment} bind:mixed={commentMixed} />
  <NoteField label="Nachverfolgen" bind:value={followUp} bind:mixed={followUpMixed} hint={followUpHint} hintTestid="followup-hint" />
  {@render children?.()}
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
