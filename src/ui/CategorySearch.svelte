<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { CATEGORY_SEP, categoryKey } from '../lib/names';
  import { deeperOptions, exactCategory, looksLikeNumber, numberMatches, numberQuery, pathParts, searchCategories, similarCategories, typedPath } from '../lib/catsearch';
  import Icon from './Icon.svelte';
  import CategoryName from './CategoryName.svelte';
  import { onMount, untrack } from 'svelte';
  /**
   * Search or create a category, in one field (Vincent, 2026-12-07). Levels are typed with ">" or opened
   * with the "Ebene" chips; a leaf is chosen at once, a node opens its level. The path above the field
   * goes back to any level; the back arrow and the back gesture go up one level (app.categoryUp).
   * Matching is tolerant of typos; "Neue Kategorie" creates what is typed under the open level, shown
   * with its new levels marked, and a near miss is offered first as "Meintest du …?".
   * Always its own screen (Material search view): the field has the keyboard when it opens; a tap on a
   * level or a category puts the keyboard away until the field is tapped again (Vincent, 2026-12-07).
   * Every category shows its number, and a typed number chooses it, like the Python app (Vincent, 2026-12-08:
   * "Zahlen kürzel für schnellere Eingabe"): "1.2" lists 1.2 and what is below it, Enter takes the first;
   * "1.2 Strom" (or "1.2 > Strom") names a category below 1.2. Numbers are always the whole tree's, also in a level.
   * Closed Vorgänge are not offered (Vincent, 2026-12-08); with archived (only "Manuell") the chip "Abgeschlossene"
   * adds them. Typed, a hidden closed one is named instead of being made new, so it never comes twice.
   * With levels ("Verschieben", "Zusammenführen") a level without bookings of its own (one with sub-categories) can be
   * chosen too (Vincent, 2026-12-08: "Medien" was not offered as an Oberkategorie): the search and the numbers list
   * the levels like categories, and an open level is the first row of its list. Without allowNew ("Zusammenführen":
   * only into a category that is there) it never makes one.
   * Every row has "›" at its end, which opens that category as the level, also one without sub-categories, so a new one
   * can be made below what the search found (Vincent, 2026-12-09: "falsch" found "Falsches Konto · Nats", a tap chose it,
   * and "Neue Kategorie" made "Falsch" on the top level); a tap on the row still chooses it. On the PC → does it for the
   * row marked with ↑/↓. With vorgang ("Manuell", the rule editor) "Neuer Vorgang" beside "Neue Kategorie" makes the new
   * sub-category an open Vorgang when the form saves.
   */
  let {
    app,
    current = undefined,
    allowNone = true,
    noneLabel = 'Ohne',
    archived = false,
    allowNew = true,
    levels = false,
    vorgang = false,
    onpick,
  }: {
    app: App;
    /** The category now set, null = none, undefined = several. */
    current?: string | null | undefined;
    /** Offer "Ohne" (clears the category). */
    allowNone?: boolean;
    /** The words of that chip ("Oberste Ebene" when a parent is chosen). */
    noneLabel?: string;
    /** Offer the chip "Abgeschlossene" (Vincent, 2026-12-08: only manual categorizing may go into a closed Vorgang). */
    archived?: boolean;
    /** Offer "Neue Kategorie"; without it only categories and levels that are there can be chosen. */
    allowNew?: boolean;
    /** Levels with sub-categories can be chosen too (an Oberkategorie, a Zielkategorie). */
    levels?: boolean;
    /** Offer "Neuer Vorgang" (with allowNew): onpick then gets vorgang true. */
    vorgang?: boolean;
    onpick: (category: string | null, vorgang?: boolean) => void;
  } = $props();
  // The open level (its names) and what is typed below it.
  let node = $state<string[]>([]);
  let text = $state('');
  // Closed Vorgänge only after the chip; it starts on when the current category is in one, so it can be seen.
  let showArchived = $state(untrack(() => archived && !!app.archivedLevel(current)));
  const known = $derived(showArchived ? app.knownCategories : app.knownCategories.filter((c) => !app.archivedLevel(c)));
  const numbers = $derived(app.categoryNumbers);
  // A typed number: only the number lists its category and those below it; with a name after it, that name below it.
  const num = $derived(numberQuery(text, numbers));
  const byNumber = $derived(!!num?.path && !num.rest);
  const badNumber = $derived(!!num && !num.path);
  const pathQuery = (path: string) => `${path.split(CATEGORY_SEP).join(' > ')} > `;
  const query = $derived(num?.path && num.rest ? pathQuery(num.path) + num.rest : node.length ? `${node.join(' > ')} > ${text}` : text);
  let input = $state<HTMLInputElement>();
  onMount(() => {
    input?.focus();
    app.categoryUp = () => {
      if (!node.length) return false;
      open(node.slice(0, -1));
      return true;
    };
    return () => (app.categoryUp = null);
  });

  const typed = $derived(byNumber || badNumber ? null : typedPath(query));
  // What is typed is a hidden closed Vorgang, lies below one, or has the Name of one or of a level below it: it is
  // named, and never made new (a second "Teneriffa 2026" at the top would be a near-duplicate).
  const hidden = $derived.by(() => {
    if (showArchived) return null;
    const direct = app.archivedLevel(num?.path && !num.rest ? num.path : typed);
    if (direct || !typed) return direct;
    const name = categoryKey(typed.split(CATEGORY_SEP).at(-1)!);
    for (const c of app.knownCategories) {
      const level = app.archivedLevel(c);
      if (!level) continue;
      const parts = c.split(CATEGORY_SEP);
      for (let i = level.split(CATEGORY_SEP).length; i <= parts.length; i++) if (categoryKey(parts[i - 1]!) === name) return parts.slice(0, i).join(CATEGORY_SEP);
    }
    return null;
  });
  // What can be chosen: the known categories, with levels also every level above one (all of them have a number).
  const pickable = $derived(levels ? [...new Set([...known, ...[...numbers.keys()].filter((c) => showArchived || !app.archivedLevel(c))])] : known);
  const exact = $derived(byNumber ? (pickable.includes(num!.path!) ? num!.path : null) : badNumber ? null : exactCategory(query, pickable));
  const matches = $derived(
    badNumber
      ? []
      : byNumber
        ? numberMatches(num!.nr, numbers, pickable).slice(0, 60)
        : !text.trim()
          ? // Nothing typed: the level's categories in the order of their numbers.
            numberMatches('', numbers, searchCategories(query, pickable).map((m) => m.category)).slice(0, 60)
          : searchCategories(query, pickable).slice(0, 60).map((m) => m.category),
  );
  // With levels a level that is named exactly heads the list, so a tap can choose it.
  const offers = $derived(levels && exact && !matches.includes(exact) ? [exact, ...matches] : matches);
  const similar = $derived(typed && !exact && !byNumber && text.trim() ? similarCategories(query, pickable).slice(0, 2) : []);
  const deeper = $derived(badNumber ? [] : deeperOptions(byNumber ? pathQuery(num!.path!) : query, known, numbers));
  // "Neue Kategorie": what is typed, under the open level, unless it exists; a new level is never a number.
  const fresh = $derived(allowNew && text.trim() && typed && !exact && !hidden && !pathParts(typed, known).some((p) => p.isNew && looksLikeNumber(p.name)) ? typed : null);
  const parts = $derived(fresh ? pathParts(fresh, known) : []);
  // "Neuer Vorgang": only a sub-category, not below a closed one; why not stands right under it, with the way there.
  const vorgangWhy = $derived.by(() => {
    if (!vorgang || !fresh) return null;
    if (!fresh.includes(CATEGORY_SEP)) return 'Vorgang nur unter einer Oberkategorie: › öffnet sie.';
    const why = app.vorgangProblem(fresh);
    return why && `„Neuer Vorgang“: ${why}`;
  });
  // The levels that have sub-categories here; "›" opens them, and any row when a new one can be made below it.
  const parents = $derived(new Set(pickable.flatMap((c) => c.split(CATEGORY_SEP).slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join(CATEGORY_SEP)))));
  const here = $derived(node.join(CATEGORY_SEP));
  const canOpen = (c: string) => c !== here && (allowNew || parents.has(c));
  function pick(c: string | null, asVorgang = false) {
    input?.blur();
    onpick(c, asVorgang);
  }
  function open(levels: string[]) {
    node = levels;
    text = '';
  }
  /** "›" on a row: its category becomes the open level (the keyboard goes away, as with a level chip). */
  function openRow(c: string) {
    input?.blur();
    open(c.split(CATEGORY_SEP));
  }
  function level(d: { path: string; leaf: boolean }) {
    input?.blur();
    if (d.leaf) pick(d.path);
    else open(d.path.split(CATEGORY_SEP));
  }
  // ↑/↓ go through the offers (Vincent, 2026-12-07: by keyboard); Enter takes the marked one.
  const options = $derived<string[]>([...offers, ...similar]);
  let active = $state(-1);
  $effect(() => {
    void query;
    active = -1;
  });
  $effect(() => {
    if (active >= 0) document.getElementById(`cs-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
  });
  // Enter or Tab takes the best match; without one a new category only when no known one is a typo away.
  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length) active = e.key === 'ArrowDown' ? Math.min(active + 1, options.length - 1) : Math.max(active - 1, 0);
      return;
    }
    if (e.key === 'ArrowRight' && active >= 0 && active < offers.length && canOpen(offers[active]!)) {
      e.preventDefault();
      open(offers[active]!.split(CATEGORY_SEP));
      return;
    }
    if (e.key === 'Backspace' && !text && node.length) {
      e.preventDefault();
      open(node.slice(0, -1));
      return;
    }
    if (e.key === 'Enter' && active >= 0 && options[active] !== undefined) {
      e.preventDefault();
      pick(options[active]!);
      return;
    }
    if (!((e.key === 'Tab' && text.trim()) || e.key === 'Enter')) return;
    const first = exact ?? matches[0] ?? (allowNew && typed && !similar.length && !hidden ? typed : null);
    if (!first) return;
    e.preventDefault();
    pick(first);
  }
  const noSel = (e: Event) => e.preventDefault();
</script>

{#if node.length}
  <nav class="path" aria-label="Pfad" data-testid="category-path">
    <button class="crumb" onmousedown={noSel} onclick={() => open([])}>Alle</button>
    {#each node as name, i (i)}
      <span class="sep" aria-hidden="true">›</span>
      {#if i < node.length - 1}
        <button class="crumb" onmousedown={noSel} onclick={() => open(node.slice(0, i + 1))}>{name}</button>
      {:else}
        <span class="crumb here" aria-current="location">{name}</span>
      {/if}
    {/each}
  </nav>
{/if}
<label class="field">
  <span>Suche</span>
  <input
    bind:this={input}
    bind:value={text}
    placeholder={node.length ? `In ${node.at(-1)} suchen oder neu` : 'Nummer, Suche oder neu, Ebenen mit >'}
    autocomplete="off"
    data-search
    role="combobox"
    aria-expanded="true"
    aria-controls="cs-options"
    aria-activedescendant={active >= 0 ? `cs-opt-${active}` : undefined}
    onkeydown={onKey}
  />
</label>
{#if allowNone || archived || allowNew}
  <div class="acts">
    {#if allowNone}
      <button class="chip" class:selected={current === null} onclick={() => pick(null)}>{noneLabel}</button>
    {/if}
    {#if archived}
      <button class="chip" class:selected={showArchived} aria-pressed={showArchived} data-testid="show-archived" onmousedown={noSel} onclick={() => (showArchived = !showArchived)}>Abgeschlossene</button>
    {/if}
    {#if allowNew}
      <button class="btn" disabled={!fresh} onmousedown={noSel} onclick={() => fresh && pick(fresh)}><Icon name="add" />Neue Kategorie</button>
      {#if vorgang}
        <button class="btn new-vorgang" disabled={!fresh || !!vorgangWhy} data-testid="new-vorgang" onmousedown={noSel} onclick={() => fresh && !vorgangWhy && pick(fresh, true)}><Icon name="vorgangOpen" />Neuer Vorgang</button>
      {/if}
    {/if}
    {#if fresh}
      <span class="fresh" data-testid="new-category">{#each parts as p, i (i)}{#if i}{CATEGORY_SEP}{/if}<span class:new={p.isNew}>{p.name}</span>{/each}</span>
    {/if}
    {#if vorgangWhy}
      <span class="why muted" data-testid="new-vorgang-why">{vorgangWhy}</span>
    {/if}
  </div>
{/if}
<div class="box list">
  {#if deeper.length}
    <div class="deeper" role="group" aria-label="Ebene">
      {#each deeper as d (d.name)}
        <button class="lvl" onmousedown={noSel} onclick={() => level(d)}>{#if numbers.get(d.path)}<span class="nr">{numbers.get(d.path)}</span>{' '}{/if}<CategoryName {app} path={d.path} name={d.leaf ? d.name : `${d.name} ›`} /></button>
      {/each}
    </div>
  {/if}
  <ul id="cs-options" aria-label="Kategorien">
    {#each offers as c, i (c)}
      <li class="row-item" class:selected={current === c}>
        <button id="cs-opt-{i}" class="item" data-testid="category-option" class:active={active === i} onmousedown={noSel} onclick={() => pick(c)}>{#if numbers.get(c)}<span class="nr">{numbers.get(c)}</span>{' '}{/if}<CategoryName {app} path={c} /></button>
        {#if canOpen(c)}
          {@const name = c.split(CATEGORY_SEP).at(-1)}
          <button class="icon-btn open" aria-label="Ebene öffnen: {name}" title="Ebene öffnen: {name}" data-testid="open-level" onmousedown={noSel} onclick={() => openRow(c)}><Icon name="right" /></button>
        {/if}
      </li>
    {/each}
    {#if similar.length}
      <li class="hint" data-testid="meintest-du">
        <span class="muted">Meintest du</span>
        {#each similar as c, j (c)}
          <button id="cs-opt-{offers.length + j}" class="lvl" class:active={active === offers.length + j} onmousedown={noSel} onclick={() => pick(c)}><CategoryName {app} path={c} /></button>
        {/each}
        <span class="muted">?</span>
      </li>
    {/if}
    {#if hidden}
      <li class="muted empty" data-testid="archived-hint">„{hidden.split(CATEGORY_SEP).at(-1)}“ ist abgeschlossen.{archived ? ' „Abgeschlossene“ zeigt es.' : ''}</li>
    {/if}
    {#if !hidden && !offers.length && !similar.length}
      <li class="muted empty">{badNumber ? `Keine Kategorie hat die Nummer ${num?.nr}.` : 'Keine Kategorie passt.'}</li>
    {/if}
  </ul>
</div>

<style>
  .path {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 4px;
    min-height: 40px;
  }
  .crumb {
    min-height: var(--md-chip-height);
    padding: 0 8px;
    border: none;
    border-radius: var(--md-shape-chip);
    background: transparent;
    color: var(--md-primary);
    font: var(--md-label-large);
    cursor: pointer;
  }
  .crumb.here {
    display: inline-flex;
    align-items: center;
    color: inherit;
    cursor: default;
  }
  .sep {
    color: var(--md-on-surface-variant);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  .fresh {
    overflow-wrap: anywhere;
  }
  .row-item {
    display: flex;
    align-items: center;
    padding-right: 4px;
  }
  .row-item.selected {
    background: var(--md-primary);
    color: var(--md-on-primary);
  }
  .row-item.selected .item,
  .row-item.selected .open,
  .row-item.selected .nr {
    color: inherit;
  }
  .open {
    flex: none;
    color: var(--md-on-surface-variant);
  }
  .new-vorgang :global(svg) {
    fill: var(--vorgang-open);
  }
  .why {
    flex-basis: 100%;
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
    flex: 1;
    min-width: 0;
    width: 100%;
    min-height: 48px;
    padding: 0 16px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .active {
    outline: 2px solid var(--md-primary);
    outline-offset: -2px;
  }
  .fresh .new {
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
