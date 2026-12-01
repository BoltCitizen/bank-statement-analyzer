<script lang="ts">
  /**
   * An ⓘ next to a term: hover shows the explanation as a tooltip, a tap
   * opens it as a line below the term (App-Präferenzen: help behind a button, not in the screen).
   */
  let { term, text }: { term: string; text: string } = $props();
  let open = $state(false);
  const id = `help-${Math.random().toString(36).slice(2, 8)}`;
</script>

<button class="help" type="button" aria-label="Erklärung: {term}" aria-expanded={open} aria-controls={id} title={text} onclick={() => (open = !open)}>
  <svg viewBox="0 -960 960 960" aria-hidden="true"><path d="M440-280h80v-240h-80v240Zm40-320q17 0 28.5-11.5T520-640q0-17-11.5-28.5T480-680q-17 0-28.5 11.5T440-640q0 17 11.5 28.5T480-600Zm0 520q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" /></svg>
</button>
{#if open}
  <p class="note" {id} role="note">{text}</p>
{/if}

<style>
  /* Small and close to its term; the tap target stays 48 px through the padding. */
  .help {
    width: 32px;
    height: 32px;
    margin: -8px 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--md-on-surface-variant);
    opacity: 0.7;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
    vertical-align: middle;
    flex: none;
  }
  .help:hover {
    opacity: 1;
  }
  .help svg {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }
  .help[aria-expanded='true'] {
    color: var(--md-primary);
    opacity: 1;
  }
  /* In a flex row the note takes a full line of its own at the end (order after the row's items). */
  .note {
    flex-basis: 100%;
    order: 10;
    margin: 0;
    padding: 8px 12px;
    border-left: 3px solid var(--md-primary);
    background: var(--md-surface-container);
    color: var(--md-on-surface-variant);
  }
</style>
