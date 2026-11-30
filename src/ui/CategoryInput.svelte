<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { categoryKey, normalizeCategory } from '../lib/names';
  import { untrack } from 'svelte';
  /** query: what is typed; chosen: the category it names exactly (known, or new with "#"), else null. */
  let { app, query = $bindable(''), chosen = $bindable(null) }: { app: App; query?: string; chosen?: string | null } = $props();
  let focused = $state(false);
  // A new category handed over already chosen (e.g. from "Kategorisieren") counts as created.
  let newCats = $state<string[]>(untrack(() => (query.trim() && !app.knownCategories.some((c) => categoryKey(c) === categoryKey(query)) ? [normalizeCategory(query)] : [])));

  const all = $derived([...app.knownCategories, ...newCats]);
  const isNew = $derived(query.trimStart().startsWith('#'));
  const typed = $derived(normalizeCategory(query.replace(/^\s*#/, '')));
  const exact = $derived(all.find((c) => categoryKey(c) === categoryKey(typed)) ?? null);
  const matches = $derived.by(() => {
    const words = categoryKey(typed).split(/[\s·-]+/).filter(Boolean);
    return all.filter((c) => words.every((w) => c.toLocaleLowerCase('de-DE').includes(w)));
  });
  const show = $derived(focused && !(exact && categoryKey(exact) === categoryKey(query)));
  $effect(() => {
    chosen = exact;
  });

  function pick(c: string) {
    if (!all.includes(c)) newCats = [...newCats, c];
    query = c;
  }
</script>

<label class="field">
  <span>Kategorie</span>
  <input
    bind:value={query}
    placeholder="Kategorie, neu mit #"
    autocomplete="off"
    onfocus={() => (focused = true)}
    onblur={() => (focused = false)}
    onkeydown={(e) => {
      const first = isNew && typed && !exact ? typed : matches[0];
      if (((e.key === 'Tab' && query.trim()) || e.key === 'Enter') && first) {
        e.preventDefault();
        pick(first);
      }
    }}
  />
</label>
{#if show}
  <ul class="suggest" role="listbox" aria-label="Kategorien">
    {#if isNew && typed && !exact}
      <li>
        <button class="item" role="option" aria-selected="false" onmousedown={(e) => e.preventDefault()} onclick={() => pick(typed)}>Neu „{typed}“ anlegen</button>
      </li>
    {/if}
    {#each matches as c (c)}
      <li><button class="item" role="option" aria-selected="false" onmousedown={(e) => e.preventDefault()} onclick={() => pick(c)}>{c}</button></li>
    {/each}
  </ul>
{/if}

<style>
  .suggest {
    list-style: none;
    margin: 0;
    padding: 4px 0;
    border-radius: var(--md-shape-card);
    background: var(--md-surface-container-high);
    max-height: 40vh;
    overflow: auto;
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
  .suggest li:first-child .item {
    background: var(--md-surface-container-highest);
  }
</style>
