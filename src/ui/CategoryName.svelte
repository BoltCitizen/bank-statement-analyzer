<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { archivedSplit } from '../lib/archive';
  import Icon from './Icon.svelte';
  /**
   * A category as text, the same everywhere (Vincent, 2026-12-08: an archived sub-category reads differently, but not
   * grey, which means "from a rule"): the archive symbol in front and the whole path in the tertiary colour, so a cut-off
   * path in a narrow column still reads as archived.
   * With name, only that is shown (a row of the tree), marked when path is archived or mark is set (the row
   * "Archiviert" that holds the hidden archived sub-categories).
   */
  let { app, path, name, mark = false }: { app: App; path: string; name?: string; mark?: boolean } = $props();
  const split = $derived(archivedSplit(path, app.archived));
</script>

{#if name !== undefined}{#if split || mark}<span class="arch" title="Archiviert" data-archived><Icon name="archive" />{name}</span>{:else}{name}{/if}{:else if split}<span class="arch" title="Archiviert"><Icon name="archive" />{split[0]}<span data-archived>{split[1]}</span></span>{:else}{path}{/if}

<style>
  .arch {
    color: var(--md-tertiary);
  }
  .arch :global(svg) {
    width: 1.1em;
    height: 1.1em;
    margin-right: 2px;
    vertical-align: -0.2em;
    fill: currentColor;
  }
</style>
