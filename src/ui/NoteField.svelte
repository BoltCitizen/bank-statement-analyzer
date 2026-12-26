<script lang="ts">
  import Icon from './Icon.svelte';
  import { onMount } from 'svelte';
  import { altLetter, keyScope, shortcutTarget } from '../lib/keys';
  import { KEY } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import WrapInput from './WrapInput.svelte';
  /**
   * A text field for several transactions at once: Kommentar and Nachverfolgen in "Manuell" and the rule editor, the
   * same everywhere (Vincent, 2026-12-09: Kommentar and Nachverfolgen behave alike). It shows what they share; emptied,
   * it takes theirs away. When theirs differ ("mixed"), it stays empty with "Verschiedene" in grey and each keeps its
   * own until the field is edited: typed text goes to all, and the trash icon in the field (or Backspace in it) takes
   * theirs away from all, as there is nothing in the field to delete.
   * The trash icon is always there and empties the whole field (Vincent, 2026-12-10: "ein Knopf löschen, der das ganze
   * Feld löscht"); greyed out while there is nothing to delete. Every Kommentar and Nachverfolgen field is this one: the
   * rule editor's "Nachverfolgen der Ausgewählten" too.
   */
  let {
    label,
    value = $bindable(''),
    mixed = $bindable(false),
    hint = '',
    hintTestid,
    required = false,
    focus = false,
    onenter,
    key,
  }: {
    /** The field's own key (Kommentar K, Nachverfolgen N; Vincent, 2026-12-17): it puts the cursor in the field. */
    key?: string;
    label: string;
    value?: string;
    /** Theirs differ and the field wasn't edited: each keeps its own. */
    mixed?: boolean;
    /** Supporting text under the field (Material). */
    hint?: string;
    hintTestid?: string;
    /** The field must not be empty: no "optional" in it. */
    required?: boolean;
    /** Takes the keyboard when it opens. */
    focus?: boolean;
    /** Enter in the field (the "Nachverfolgen" dialog saves). */
    onenter?: () => void;
  } = $props();
  const id = $props.id();
  let input = $state<HTMLTextAreaElement>();
  onMount(() => {
    if (focus) input?.focus();
  });
  function clearAll() {
    mixed = false;
    value = '';
    input?.focus();
  }
</script>

<div class="field">
  <label for="{id}-in" aria-keyshortcuts={key}>{#if key}<Mn text={label} k={key} />{:else}{label}{/if}</label>
  <div class="wrap">
    <WrapInput
      bind:el={input}
      id="{id}-in"
      bind:value
      placeholder={mixed ? 'Verschiedene' : required ? undefined : 'optional'}
      aria-describedby={hint ? `${id}-hint` : undefined}
      oninput={() => (mixed = false)}
      onkeydown={(e) => {
        if (mixed && value === '' && (e.key === 'Backspace' || e.key === 'Delete')) clearAll();
        // Alt+L in the field empties it (Vincent, 2026-12-16: "Wenn ich Nachverfolgen löschen will, gehe ich N, aber
        // dann fehlt der Shortcut zum Löschen"); outside a field L is the dialog's "Löschen".
        if (e.altKey && !e.ctrlKey && !e.metaKey && altLetter(e.code) === KEY.delete.toLowerCase()) {
          e.preventDefault();
          clearAll();
          return;
        }
        if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return;
        // Enter after typing saves the dialog (Vincent, 2026-12-16: "Ich tippe einen Kommentar ein und will mit Enter
        // bestätigen"): its own handler, else the topmost dialog's primary button (the one with Ctrl+Enter).
        if (onenter) return onenter();
        const target = shortcutTarget(keyScope(), KEY.primary);
        if (target) {
          e.preventDefault();
          target.click();
        }
      }}
    />
    <button type="button" class="icon-btn trail" aria-label="{label} löschen" title="Löschen (Alt+{KEY.delete} im Feld)" disabled={!mixed && value === ''} onclick={clearAll}><Icon name="delete" /></button>
  </div>
  {#if hint}<small id="{id}-hint" data-testid={hintTestid}>{hint}</small>{/if}
</div>

<style>
  .wrap {
    position: relative;
    display: flex;
    flex-direction: column;
  }
  /* Room for the trailing icon always, so the text never moves when it comes or goes. */
  .wrap :global(textarea) {
    padding-right: 56px;
  }
  /* Material trailing icon: 24 px in a 48 px touch target, inside the field's right edge, on its first line however far it grows. */
  .trail {
    position: absolute;
    right: 4px;
    top: 4px;
    color: var(--md-on-surface-variant);
  }
  .trail:disabled {
    opacity: 0.38;
    cursor: default;
  }
</style>
