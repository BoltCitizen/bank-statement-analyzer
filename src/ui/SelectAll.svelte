<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  /**
   * The head of a list's selection (Vincent, 2026-12-07: no bar on top): a tri-state box, "Alle" or
   * "N ausgewählt". Checked: all shown rows; unchecked: the selection ends (Material).
   */
  let { ids, sel, setSel }: { ids: string[]; sel: Set<string> | null; setSel: (next: Set<string> | null) => void } = $props();
  const allChosen = $derived(ids.length > 0 && !!sel && ids.every((id) => sel.has(id)));
  const someChosen = $derived(!!sel && ids.some((id) => sel.has(id)));
  const markAll = () => setSel(allChosen ? null : new Set(ids));
</script>

<label class="all" title={allChosen ? 'Keine markieren' : 'Alle markieren'}>
  <input type="checkbox" data-select-all aria-keyshortcuts={KEY.selectAll} aria-label={allChosen ? 'Keine markieren' : 'Alle markieren'} checked={allChosen} indeterminate={!allChosen && someChosen} onchange={markAll} />
  {#if sel?.size}
    <span><span class="num" data-testid="selected-count">{sel.size}</span> <Mn text="ausgewählt" k={KEY.selectAll} /></span>
  {:else}
    <span class="muted"><Mn text="Alle" k={KEY.selectAll} /></span>
  {/if}
</label>

<style>
  .all {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    cursor: pointer;
    white-space: nowrap;
  }
  .all input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--md-primary);
    cursor: pointer;
  }
</style>
