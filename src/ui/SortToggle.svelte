<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App, SortList } from '../lib/app.svelte';
  /**
   * The button "Reihenfolge" of every list sorted by dragging (Vincent, 2026-12-08: same everywhere; named "Reihenfolge", not "Sortieren", so it
   * doesn't clash with "Sortierung" of the table's rows; "Verschieben" in Auswertung, where the order comes from the
   * Names and dragging only changes the Oberkategorie, Vincent 2026-12-29): it turns the mode on
   * and off, filled while on, with the same text and width. Only in the mode do the rows have the grip, on the left; a
   * tree is fully open then. The back gesture and Escape end it too (App.svelte).
   */
  let { app, list }: { app: App; list: SortList } = $props();
  const on = $derived(app.sorting === list);
</script>

<button class="btn sort" class:filled={on} aria-pressed={on} data-testid="sort-toggle" onclick={() => (app.sorting = on ? null : list)}><Icon name="drag" />{list === 'categories' ? 'Verschieben' : 'Reihenfolge'}</button>

<style>
  .sort {
    flex: none;
    align-self: center;
  }
</style>
