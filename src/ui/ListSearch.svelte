<script lang="ts">
  import Icon from './Icon.svelte';
  import { ROW } from '../lib/keys';
  import { WIDE_QUERY } from '../lib/table';
  /**
   * The search in a transaction list's head row (Vincent, 2026-12-26), 40 px and round like the bar controls. The PC: a
   * fixed width before "Tabelle". The phone (his choice: "im Platz zwischen Alle und dem Spaltensymbol"): it fills the
   * room there; the chips share it and step aside while one types (TxTable). "/" goes to it (App.svelte).
   */
  let { value, set }: { value: string; set: (v: string) => void } = $props();

  function key(e: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    if (e.isComposing) return;
    if (e.key === 'Escape' && value) {
      e.preventDefault(); // empties the search first; the next Escape closes or ends the selection as everywhere
      set('');
    } else if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'ArrowDown') {
      // It applies while typing: on to the rows; the phone only puts its keyboard away.
      e.preventDefault();
      const row = window.matchMedia(WIDE_QUERY).matches ? e.currentTarget.closest('.txtable')?.querySelector<HTMLElement>(ROW) : null;
      if (row) row.focus();
      else if (e.key === 'Enter') e.currentTarget.blur();
    }
  }
</script>

<label class="search" class:filled={!!value} title="Alle Felder durchsuchen, auch ausgeblendete Spalten">
  <Icon name="search" />
  <input type="search" data-search data-testid="list-search" aria-label="Umsätze durchsuchen" placeholder="Suche" autocomplete="off" enterkeyhint="search" {value} oninput={(e) => set(e.currentTarget.value)} onkeydown={key} />
</label>

<style>
  .search {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 40px;
    overflow: hidden;
    padding: 0 12px;
    border-radius: var(--md-shape-full);
    background: var(--md-surface-container-highest);
    cursor: text;
  }
  .search:focus-within {
    outline: 2px solid var(--md-primary);
    outline-offset: -2px;
  }
  .search :global(svg) {
    flex: none;
    width: 20px;
    height: 20px;
    fill: var(--md-on-surface-variant);
  }
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: none;
    outline: none;
    background: transparent;
    color: inherit;
    text-overflow: ellipsis;
  }
  /* The browser's own ✕, as in the other searches, but always there while something is typed. */
  input::-webkit-search-cancel-button {
    opacity: 1;
    pointer-events: auto;
    cursor: pointer;
  }
  @media not all and (min-width: 600px) and (min-height: 480px) {
    .search {
      padding: 0 10px;
      gap: 4px;
    }
    /* The typed text needs the room more than the symbol. */
    .search.filled :global(svg) {
      display: none;
    }
  }
</style>
