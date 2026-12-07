<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { CATEGORY_SEP } from '../lib/names';
  import { deeperOptions, exactCategory, pathParts, searchCategories, similarCategories, typedPath } from '../lib/catsearch';
  import { onMount } from 'svelte';
  /**
   * Search or create a category, in one field (Vincent, 2026-12-07). Levels are typed with ">", each
   * level is offered from the existing ones, matching is tolerant of typos; "Neu anlegen" appears only
   * without an exact match and after a "Meintest du …?" for a near miss. New levels are marked.
   * Always its own screen (Material search view): the field has the keyboard when it opens; a tap on a
   * level or a category puts the keyboard away until the field is tapped again (Vincent, 2026-12-07).
   */
  let {
    app,
    current = undefined,
    allowNone = true,
    onpick,
  }: {
    app: App;
    /** The category now set, null = none, undefined = several. */
    current?: string | null | undefined;
    /** Offer "Ohne" (clears the category). */
    allowNone?: boolean;
    onpick: (category: string | null) => void;
  } = $props();
  let query = $state('');
  let input = $state<HTMLInputElement>();
  onMount(() => input?.focus());
  const known = $derived(app.knownCategories);

  const typed = $derived(typedPath(query));
  const exact = $derived(exactCategory(query, known));
  const matches = $derived(searchCategories(query, known).slice(0, 60).map((m) => m.category));
  const similar = $derived(exact ? [] : similarCategories(query, known).slice(0, 2));
  const deeper = $derived(deeperOptions(query, known));
  const parts = $derived(typed && !exact ? pathParts(typed, known) : []);
  function pick(c: string | null) {
    input?.blur();
    onpick(c);
  }
  function deeperTo(q: string) {
    query = q;
    input?.blur();
  }
  // Enter or Tab takes the best match; without one a new category only when no known one is a typo away.
  function onKey(e: KeyboardEvent) {
    if (!((e.key === 'Tab' && query.trim()) || e.key === 'Enter')) return;
    const first = exact ?? matches[0] ?? (typed && !similar.length ? typed : null);
    if (!first) return;
    e.preventDefault();
    pick(first);
  }
  const noSel = (e: Event) => e.preventDefault();
</script>

<div class="search">
  <label class="field grow">
    <span>Suche</span>
    <input bind:this={input} bind:value={query} placeholder="Suchen oder neu, Ebenen mit >" autocomplete="off" onkeydown={onKey} />
  </label>
  {#if allowNone}
    <button class="chip" class:selected={current === null} onclick={() => pick(null)}>Ohne</button>
  {/if}
</div>
<div class="box list">
    {#if deeper.length}
      <div class="deeper" role="group" aria-label="Ebene">
        {#each deeper as d (d.name)}
          <button class="lvl" onmousedown={noSel} onclick={() => deeperTo(d.query)}>{d.name} ›</button>
        {/each}
      </div>
    {/if}
    <ul aria-label="Kategorien">
      {#each matches as c (c)}
        <li><button class="item" class:selected={current === c} onmousedown={noSel} onclick={() => pick(c)}>{c}</button></li>
      {/each}
      {#if typed && !exact}
        {#if similar.length}
          <li class="hint" data-testid="meintest-du">
            <span class="muted">Meintest du</span>
            {#each similar as c (c)}
              <button class="lvl" onmousedown={noSel} onclick={() => pick(c)}>{c}</button>
            {/each}
            <span class="muted">?</span>
          </li>
        {/if}
        <li>
          <button class="item create" onmousedown={noSel} onclick={() => pick(typed)}>
            <span class="muted">Neu anlegen: </span>
            {#each parts as p, i (i)}{#if i}{CATEGORY_SEP}{/if}<span class:new={p.isNew}>{p.name}</span>{/each}
          </button>
        </li>
      {:else if !matches.length}
        <li class="muted empty">Keine Kategorie passt.</li>
      {/if}
    </ul>
  </div>


<style>
  .search {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }
  .grow {
    flex: 1;
  }
  .chip.selected,
  .item.selected {
    background: var(--md-primary);
    color: var(--md-on-primary);
    border-color: transparent;
  }
  .list {
    padding: 8px 0;
    gap: 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .deeper {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    padding: 0 16px 8px;
  }
  .lvl {
    min-height: var(--md-chip-height);
    padding: 0 12px;
    border-radius: var(--md-shape-chip);
    border: 1px solid var(--md-outline);
    background: transparent;
    cursor: pointer;
  }
  .item {
    width: 100%;
    min-height: 48px;
    padding: 0 16px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .create .new {
    color: var(--md-primary);
    font-weight: 500;
    text-decoration: underline dashed;
    text-underline-offset: 3px;
  }
  .hint {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    padding: 8px 16px;
  }
  .empty {
    padding: 8px 16px;
  }
</style>
