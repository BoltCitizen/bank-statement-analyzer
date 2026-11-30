<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { categoryKey, normalizeCategory } from '../lib/names';
  /** current: the category now set, null = none, undefined = several different. */
  let { app, current, onpick }: { app: App; current: string | null | undefined; onpick: (category: string | null) => void } = $props();
  let query = $state('');

  // New categories only through their own row, which appears once "#" is typed.
  const isNew = $derived(query.trimStart().startsWith('#'));
  const typed = $derived(normalizeCategory(query.replace(/^\s*#/, '')));
  const matches = $derived.by(() => {
    const q = categoryKey(query.replace(/^\s*#/, ''));
    const words = q.split(/[\s·-]+/).filter(Boolean);
    return app.knownCategories.filter((c) => {
      const k = c.toLocaleLowerCase('de-DE');
      return words.every((w) => k.includes(w));
    });
  });
  const exists = $derived(app.knownCategories.some((c) => categoryKey(c) === categoryKey(typed)));

  function first(): string | null {
    if (isNew && typed && !exists) return typed;
    return matches[0] ?? null;
  }
</script>

<div class="search">
  <label class="field grow">
    <span>Suche</span>
    <input
      bind:value={query}
      placeholder="Kategorie, neu mit #"
      autocomplete="off"
      onkeydown={(e) => {
        const pick = first();
        if ((e.key === 'Tab' && query.trim()) || e.key === 'Enter') {
          if (pick) {
            e.preventDefault();
            onpick(pick);
          }
        }
      }}
    />
  </label>
  <button class="chip" class:selected={current === null} onclick={() => onpick(null)}>Ohne</button>
</div>
<ul class="box list" aria-label="Kategorien">
  {#if isNew && typed && !exists}
    <li><button class="item" onclick={() => onpick(typed)}>Neu „{typed}“ anlegen</button></li>
  {/if}
  {#each matches as c (c)}
    <li>
      <button class="item" class:selected={current === c} onclick={() => onpick(c)}>{c}</button>
    </li>
  {:else}
    {#if !isNew}<li class="muted empty">Keine Kategorie passt. Neu mit „#“ anlegen.</li>{/if}
  {/each}
</ul>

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
    list-style: none;
    margin: 0;
    padding: 8px 0;
    gap: 0;
  }
  .item {
    width: 100%;
    min-height: 56px;
    padding: 0 16px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .empty {
    padding: 16px;
  }
</style>
