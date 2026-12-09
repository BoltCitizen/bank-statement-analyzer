<script lang="ts">
  import Icon from './Icon.svelte';
  /**
   * A text field for several transactions at once: Kommentar and Nachverfolgen in "Manuell" and the rule editor, the
   * same everywhere (Vincent, 2026-12-09: Kommentar and Nachverfolgen behave alike). It shows what they share; emptied,
   * it takes theirs away. When theirs differ ("mixed"), it stays empty with "Verschiedene" in grey and each keeps its
   * own until the field is edited: typed text goes to all, and the trash icon in the field (or Backspace in it) takes
   * theirs away from all, as there is nothing in the field to delete.
   */
  let {
    label,
    value = $bindable(''),
    mixed = $bindable(false),
    hint = '',
    hintTestid,
  }: {
    label: string;
    value?: string;
    /** Theirs differ and the field wasn't edited: each keeps its own. */
    mixed?: boolean;
    /** Supporting text under the field (Material). */
    hint?: string;
    hintTestid?: string;
  } = $props();
  const id = $props.id();
  let input = $state<HTMLInputElement>();
  function clearAll() {
    mixed = false;
    value = '';
    input?.focus();
  }
</script>

<div class="field">
  <label for="{id}-in">{label}</label>
  <div class="wrap">
    <input
      bind:this={input}
      id="{id}-in"
      bind:value
      autocomplete="off"
      placeholder={mixed ? 'Verschiedene' : 'optional'}
      aria-describedby={hint ? `${id}-hint` : undefined}
      oninput={() => (mixed = false)}
      onkeydown={(e) => {
        if (mixed && value === '' && (e.key === 'Backspace' || e.key === 'Delete')) clearAll();
      }}
    />
    {#if mixed}
      <button type="button" class="icon-btn trail" aria-label="{label} bei allen löschen" title="Bei allen löschen" onclick={clearAll}><Icon name="delete" /></button>
    {/if}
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
  .wrap input {
    padding-right: 56px;
  }
  /* Material trailing icon: 24 px in a 48 px touch target, inside the field's right edge. */
  .trail {
    position: absolute;
    right: 4px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--md-on-surface-variant);
  }
</style>
