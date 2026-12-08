<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { archivedSplit } from '../lib/archive';
  import Icon from './Icon.svelte';
  /**
   * A category as text, the same everywhere. An archived sub-category reads differently, but not grey, which means
   * "from a rule" (Vincent, 2026-12-08): the active part of the path stays as it is and the archived part follows with
   * the archive symbol in the tertiary colour, so one sees where the active category ends (Vincent: "erkennbar, was
   * Hauptkategorie und was der archivierte Teil ist").
   * fit: one line in a narrow cell; the active part is shortened first, so the archived part stays readable (TxTable's
   * widths add what the parts hide, see data-fit).
   * With name, only that is shown (a row of the tree), marked when path is archived or mark is set (the row
   * "Archiviert" that holds the hidden archived sub-categories).
   */
  let { app, path, name, mark = false, fit = false }: { app: App; path: string; name?: string; mark?: boolean; fit?: boolean } = $props();
  const split = $derived(archivedSplit(path, app.archived));
</script>

{#if name !== undefined}{#if split || mark}<span class="arch" title="Archiviert" data-archived><Icon name="archive" />{name}</span>{:else}{name}{/if}{:else if split}<span class:fit data-fit={fit || undefined} title={path}>{#if split[0]}<span class="active">{split[0]}</span>{/if}<span class="arch" title="Archiviert" data-archived><Icon name="archive" />{split[1]}</span></span>{:else}{path}{/if}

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
  .fit {
    display: inline-flex;
    max-width: 100%;
  }
  .fit > span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .fit .active {
    flex: 0 1 auto;
    min-width: 0;
    white-space: pre;
  }
  .fit .arch {
    flex: none;
    max-width: 100%;
    white-space: nowrap;
  }
</style>
