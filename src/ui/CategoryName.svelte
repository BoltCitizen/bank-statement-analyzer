<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { vorgangSplit } from '../lib/vorgang';
  import { CATEGORY_SEP, categoryKey } from '../lib/names';
  import Icon from './Icon.svelte';
  /**
   * A category as text, the same everywhere. A Vorgang reads differently, but not grey, which means "from a rule"
   * (Vincent, 2026-12-08): the path above it stays as it is, the Vorgang follows with its symbol and colour, open an
   * empty box in red that stands out, closed the box with its check in a muted green ("Abgeschlossen irgendwas
   * Unscheinbareres, offen etwas, was man schneller erkennt"), so one sees where it starts and whether it is open.
   * fit: one line in a narrow cell; the path above is shortened first, so the Vorgang stays readable (TxTable's widths
   * add what the parts hide, see data-fit).
   * With name, only that is shown (a row of the tree), marked like the Vorgang path lies in, or as mark says (a row
   * that holds the Vorgänge "Vorgänge" does not show; "both" without a symbol).
   */
  let { app, path, name, mark, fit = false, newVorgang = false, bare = false }: { app: App; path: string; name?: string; mark?: 'open' | 'closed' | 'both'; fit?: boolean; newVorgang?: boolean; bare?: boolean } = $props();
  // bare: only bold, where what holds the name shows the Knoten itself (the chips and columns of "Kategorie wählen").
  // newVorgang: a category chosen with "Neuer Vorgang", not saved yet, reads as the open Vorgang it will be.
  const split = $derived(vorgangSplit(path, newVorgang ? new Map([...app.vorgaenge, [categoryKey(path), { category: path, closed: false }]]) : app.vorgaenge));
  const kind = $derived(mark ?? (split ? (split.closed ? 'closed' : 'open') : null));
  const icon = $derived(kind === 'closed' ? 'vorgangClosed' : kind === 'open' ? 'vorgangOpen' : null);
  const label = $derived(kind === 'closed' ? 'Abgeschlossener Vorgang' : kind === 'open' ? 'Offener Vorgang' : 'Vorgänge');
  // A Knoten (Vincent, 2026-12-14: "was ist Node, was ist Leaf"): a category with sub-categories other than Vorgänge reads
  // bold on a filled background, everywhere; in a path only its own name, the last part. A Vorgang keeps its own mark.
  // Not violet with the tree symbol any more (Vincent, 2026-12-16: hard to tell from grey, the symbol read as a letter).
  const node = $derived(!kind && app.categoryNodes.has(categoryKey(path)));
  const nodeAt = $derived(node && name === undefined && path.includes(CATEGORY_SEP) ? path.lastIndexOf(CATEGORY_SEP) + CATEGORY_SEP.length : 0);
</script>

{#if node && name !== undefined}<span class="node" class:bare title="Hat Unterkategorien" data-node>{name}</span>{:else if node}<span class:fit data-fit={fit || undefined} title={path}>{#if nodeAt}<span class="head">{path.slice(0, nodeAt)}</span>{/if}<span class="node" class:bare title="Hat Unterkategorien" data-node>{path.slice(nodeAt)}</span></span>{:else if name !== undefined}{#if kind}<span class="vorgang" title={label} data-vorgang={kind}>{#if icon}<Icon name={icon} />{/if}{name}</span>{:else}{name}{/if}{:else if split}<span class:fit data-fit={fit || undefined} title={path}>{#if split.head}<span class="head">{split.head}</span>{/if}<span class="vorgang" title={label} data-vorgang={kind}><Icon name={icon!} />{split.tail}</span></span>{:else}{path}{/if}

<style>
  .vorgang[data-vorgang='open'] {
    color: var(--vorgang-open);
  }
  .vorgang[data-vorgang='closed'] {
    color: var(--vorgang-closed);
  }
  .node {
    font-weight: 700;
  }
  .node:not(.bare) {
    padding: 0 4px;
    border-radius: var(--md-shape-field);
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }
  .vorgang :global(svg) {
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
  .fit .head {
    flex: 0 1 auto;
    min-width: 0;
    white-space: pre;
  }
  .fit .vorgang,
  .fit .node {
    flex: none;
    max-width: 100%;
    white-space: nowrap;
  }
</style>
