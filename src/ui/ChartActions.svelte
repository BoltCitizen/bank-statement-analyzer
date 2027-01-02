<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  /** What acts on the whole category tree of Diagramme: in the tree's head on wide windows, above the tree on the
   * screen "Kategorien wählen". Only symbols for the tree, so it stays one line and the lists get the height. */
  let { app, nodes }: { app: App; nodes: string[] } = $props();
  const c = $derived(app.charts);
</script>

<div class="btns">
  <button class="btn" disabled={!c.picked.size} onclick={() => (c.picked = new Map())}>Alle abwählen</button>
  <button class="btn symbols" title="Alle aufklappen" disabled={nodes.every((n) => c.expanded.has(n))} onclick={() => (c.expanded = new Set([...c.expanded, ...nodes]))}><Icon name="expandAll" /><span>Alle aufklappen</span></button>
  <button class="btn symbols" title="Alle zuklappen" disabled={!nodes.some((n) => c.expanded.has(n))} onclick={() => (c.expanded = new Set())}><Icon name="collapseAll" /><span>Alle zuklappen</span></button>
</div>

<style>
  .symbols {
    width: var(--md-button-height);
    padding: 0;
    justify-content: center;
  }
  .symbols span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
