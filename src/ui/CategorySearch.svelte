<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { CATEGORY_SEP, categoryKey } from '../lib/names';
  import { deeperOptions, exactCategory, pathParts, searchCategories, similarCategories, typedPath } from '../lib/catsearch';
  import { untrack } from 'svelte';
  /**
   * Search or create a category, in one field (Vincent, 2026-12-07). Levels are typed with ">", each
   * level is offered from the existing ones, matching is tolerant of typos; "Neu anlegen" appears only
   * without an exact match and after a "Meintest du …?" for a near miss. New levels are marked.
   *
   * mode "dialog": the list is always shown, a pick is final (onpick). "Ohne" clears the category.
   * mode "inline": a field with the list under it while focused; the field keeps the chosen category,
   * onchange tells the exact category it names (null while it names none).
   */
  let {
    app,
    mode,
    current = undefined,
    query = $bindable(''),
    onpick = () => {},
    onchange = () => {},
  }: {
    app: App;
    mode: 'dialog' | 'inline';
    /** dialog: the category now set, null = none, undefined = several. */
    current?: string | null | undefined;
    query?: string;
    onpick?: (category: string | null) => void;
    onchange?: (category: string | null) => void;
  } = $props();
  let focused = $state(false);
  // Categories created in this editor count as known until saved (inline); one handed over already chosen too.
  let created = $state<string[]>(untrack(() => (mode === 'inline' && query.trim() && !app.knownCategories.some((c) => categoryKey(c) === categoryKey(query)) ? [typedPath(query) ?? ''] : [])).filter(Boolean));
  const known = $derived([...app.knownCategories, ...created]);

  const typed = $derived(typedPath(query));
  const exact = $derived(exactCategory(query, known));
  const matches = $derived(searchCategories(query, known).slice(0, 60).map((m) => m.category));
  const similar = $derived(exact ? [] : similarCategories(query, known).slice(0, 2));
  const deeper = $derived(deeperOptions(query, known));
  const parts = $derived(typed && !exact ? pathParts(typed, known) : []);
  const show = $derived(mode === 'dialog' || (focused && !(exact && categoryKey(exact) === categoryKey(query))));

  $effect(() => {
    if (mode === 'inline') onchange(exact);
  });

  function pick(c: string | null) {
    if (mode === 'dialog') onpick(c);
    else if (c) {
      if (!known.includes(c)) created = [...created, c];
      query = c;
    }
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
    <span>{mode === 'dialog' ? 'Suche' : 'Kategorie'}</span>
    <input
      bind:value={query}
      placeholder="Suchen oder neu, Ebenen mit >"
      autocomplete="off"
      onfocus={() => (focused = true)}
      onblur={() => (focused = false)}
      onkeydown={onKey}
    />
  </label>
  {#if mode === 'dialog'}
    <button class="chip" class:selected={current === null} onclick={() => pick(null)}>Ohne</button>
  {/if}
</div>
{#if show}
  <div class="box list" class:float={mode === 'inline'}>
    {#if deeper.length}
      <div class="deeper" role="group" aria-label="Ebene">
        {#each deeper as d (d.name)}
          <button class="lvl" onmousedown={noSel} onclick={() => (query = d.query)}>{d.name} ›</button>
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
{/if}

<style>
  .search {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }
  .grow {
    flex: 1;
  }
  .chip {
    min-height: var(--md-button-height);
    padding: 0 16px;
    border-radius: var(--md-shape-chip);
    border: 1px solid var(--md-outline);
    background: transparent;
    font: var(--md-label-large);
    cursor: pointer;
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
  .float {
    background: var(--md-surface-container-high);
    max-height: 40vh;
    overflow: auto;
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
    min-height: 40px;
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
