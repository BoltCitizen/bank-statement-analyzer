<script lang="ts">
  import type { App, SearchState } from '../lib/app.svelte';
  import { KEY } from '../lib/shortcuts';
  import CategoryField from './CategoryField.svelte';
  import NoteField from './NoteField.svelte';
  import type { Snippet } from 'svelte';
  /**
   * Kategorie, Kommentar and Nachverfolgen, in this order, the same in the "Manuell" dialog and the rule
   * editor (Vincent, 2026-12-07: "Bei Regel sind Kommentare unten, bei manuellem Kategorisieren oben. Das
   * verwirrt."). The category is chosen on its own screen ("Kategorie wählen", the field CategoryField); choosing only
   * fills the field, "Speichern" of the dialog saves everything as one step. Kommentar and Nachverfolgen are the same
   * field (NoteField): it shows what the transactions share, emptied it takes theirs away, "Verschiedene" when theirs
   * differ (Vincent, 2026-12-09).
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
    keep = '',
    at,
    level,
    focus,
    children,
  }: {
    /** Grey in the empty Kategorie field: what applies now ("Bearbeiten"). */
    keep?: string;
    /** The category that applies now while nothing is chosen (from a rule): "Kategorie wählen" opens at its level. */
    at?: string;
    /** Where "Kategorie wählen" opens while nothing is chosen (a new virtual one from a level). */
    level?: SearchState;
    /** The field with the focus when it opens ("Bearbeiten": the bar's action that opened it). */
    focus?: string;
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
    /** Offer closed Vorgänge after the chip "Abgeschlossene" (only "Manuell": no rule is newly led to them). */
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
</script>

<section class="box" aria-label="Kategorie">
  <CategoryField {app} bind:category bind:newVorgang {allowNone} {archived} {autoOpen} {backToPicker} {keep} {at} {level} focus={focus === 'category' && !autoOpen} />
  <NoteField label="Kommentar" bind:value={comment} bind:mixed={commentMixed} focus={focus === 'comment'} key={KEY.comment} />
  <NoteField label="Nachverfolgen" bind:value={followUp} bind:mixed={followUpMixed} hint={followUpHint} hintTestid="followup-hint" focus={focus === 'followUp'} key={KEY.followUp} />
  {@render children?.()}
</section>
