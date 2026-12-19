<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { vorgangSplit } from '../lib/vorgang';
  import { CATEGORY_SEP, categoryKey } from '../lib/names';
  /**
   * A category as text, the same everywhere. A Vorgang reads differently, but not grey, which means "from a rule"
   * (Vincent, 2026-12-08): the path above it stays as it is, the Vorgang follows in its own colour, by colour only
   * (Vincent, 2026-12-19: "ohne Checkbox … nur mit Farben", colours used nowhere else): open an orange that stands out,
   * closed a muted teal ("Abgeschlossen irgendwas Unscheinbareres, offen etwas, was man schneller erkennt"), so one sees
   * where it starts and whether it is open.
   * fit: one line in a narrow cell; the path above is shortened first, so the Vorgang stays readable (TxTable's widths
   * add what the parts hide, see data-clip). Each part that is cut keeps its right end, "…" on the left (Vincent,
   * 2026-12-16: "das rechte Ende soll am längsten stehen bleiben").
   * With name, only that is shown (a row of the tree), marked like the Vorgang path lies in, or as mark says (a row
   * that holds the Vorgänge "Vorgänge" does not show; "both" without a symbol).
   */
  let { app, path, name, mark, fit = false, newVorgang = false, bare = false }: { app: App; path: string; name?: string; mark?: 'open' | 'closed' | 'both'; fit?: boolean; newVorgang?: boolean; bare?: boolean } = $props();
  // bare: only bold, where what holds the name shows the Knoten itself (the chips and columns of "Kategorie wählen").
  // newVorgang: a category chosen with "Neuer Vorgang", not saved yet, reads as the open Vorgang it will be.
  const split = $derived(vorgangSplit(path, newVorgang ? new Map([...app.vorgaenge, [categoryKey(path), { category: path, closed: false }]]) : app.vorgaenge));
  const kind = $derived(mark ?? (split ? (split.closed ? 'closed' : 'open') : null));
  const label = $derived(kind === 'closed' ? 'Abgeschlossener Vorgang' : kind === 'open' ? 'Offener Vorgang' : 'Vorgänge');
  // A Knoten (Vincent, 2026-12-14: "was ist Node, was ist Leaf"): a category with sub-categories other than Vorgänge reads
  // bold on a filled background, everywhere; in a path only its own name, the last part. A Vorgang keeps its own mark.
  // Not violet with the tree symbol any more (Vincent, 2026-12-16: hard to tell from grey, the symbol read as a letter).
  // In a narrow cell the path above is a right-to-left box, which drops a trailing space; a no-break space keeps the gap
  // before the Vorgang, now that no symbol stands there (Vincent, 2026-12-19).
  const node = $derived(!kind && app.categoryNodes.has(categoryKey(path)));
  const nodeAt = $derived(node && name === undefined && path.includes(CATEGORY_SEP) ? path.lastIndexOf(CATEGORY_SEP) + CATEGORY_SEP.length : 0);
</script>

{#if node && name !== undefined}<span class="node" class:bare title="Hat Unterkategorien" data-node>{name}</span>{:else if node}<span class:fit data-fit={fit || undefined} title={path}>{#if nodeAt}<span class="head" data-clip><span dir="ltr">{path.slice(0, nodeAt)}</span></span>{/if}<span class="node" class:bare title="Hat Unterkategorien" data-node data-clip><span dir="ltr">{path.slice(nodeAt)}</span></span></span>{:else if name !== undefined}{#if kind}<span class="vorgang" title={label} data-vorgang={kind}>{name}</span>{:else}{name}{/if}{:else if split}<span class:fit data-fit={fit || undefined} title={path}>{#if split.head}<span class="head" data-clip><span dir="ltr">{fit ? split.head.replace(/ $/, '\u00a0') : split.head}</span></span>{/if}<span class="vorgang" title={label} data-vorgang={kind}><span class="tail" data-clip><span dir="ltr">{split.tail}</span></span></span></span>{:else if fit}<span class="fit" data-fit title={path}><span class="plain" data-clip><span dir="ltr">{path}</span></span></span>{:else}{path}{/if}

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
  .fit {
    display: inline-flex;
    max-width: 100%;
  }
  /* A part that may be cut loses its left end first: right-to-left box, its text inside kept left-to-right. */
  .fit [data-clip] {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    direction: rtl;
    text-align: left;
  }
  .fit .head {
    flex: 0 1 auto;
    white-space: pre;
  }
  .fit .plain {
    white-space: nowrap;
  }
  .fit .vorgang,
  .fit .node {
    flex: none;
    max-width: 100%;
    white-space: nowrap;
  }
  .fit .vorgang {
    display: inline-flex;
    align-items: baseline;
  }
</style>
