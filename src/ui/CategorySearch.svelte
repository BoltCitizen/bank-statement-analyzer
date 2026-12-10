<script lang="ts">
  import type { App, SearchState } from '../lib/app.svelte';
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
   * The box of levels and the list (Vincent, 2026-12-10): with nothing typed only the box shows, the list comes with the
   * first character, and it never repeats what the box shows ("Nicht dass es zweimal exakt das gleiche steht"). A box
   * whose category can be chosen chooses it on a tap and has its own "›" like a row (Vincent, 2026-12-10: a leaf was
   * chosen at once, so nothing could be made below it); a level that is only a level opens on a tap. The open level shows
   * only in the path above the field, never again below it (Vincent, 2026-12-10); it is chosen by its name one level up.
   * ↑/↓ go through the boxes, then the rows.
   * resume brings back the level and the text it was left with (the back gesture from "Manuell" after choosing).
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
    resume = undefined,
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
    /** Open at this level with this text, as it was left. */
    resume?: SearchState;
    /** state: the level and the text it was chosen from, to come back to them. */
    onpick: (category: string | null, vorgang?: boolean, state?: SearchState) => void;
  } = $props();
  // The open level (its names) and what is typed below it.
  let node = $state<string[]>(untrack(() => [...(resume?.node ?? [])]));
  let text = $state(untrack(() => resume?.text ?? ''));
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
  // Without levels ("Manuell", the rule editor) a category with sub-categories can't be chosen, unless only Vorgänge lie
  // below it (Vincent, 2026-12-10: "Ein Knoten soll nicht als Kategorie gewählt werden dürfen … Außer es sind nur
  // Vorgänge unter dem Knoten"); typed, such a level is no "Neue Kategorie" either. Its box opens it.
  const kids = $derived.by(() => {
    const out = new Map<string, string[]>();
    for (const p of numbers.keys()) {
      const i = p.lastIndexOf(CATEGORY_SEP);
      if (i < 0) continue;
      const key = categoryKey(p.slice(0, i));
      const list = out.get(key);
      if (list) list.push(p);
      else out.set(key, [p]);
    }
    return out;
  });
  const lockedNode = (c: string) => !levels && !!kids.get(categoryKey(c))?.some((k) => !app.vorgangState(k));
  const pickable = $derived(levels ? [...new Set([...known, ...[...numbers.keys()].filter((c) => showArchived || !app.archivedLevel(c))])] : known.filter((c) => !lockedNode(c)));
  const exact = $derived(byNumber ? (pickable.includes(num!.path!) ? num!.path : null) : badNumber ? null : exactCategory(query, pickable));
  const matches = $derived(
    badNumber
      ? []
      : byNumber
        ? numberMatches(num!.nr, numbers, pickable).slice(0, 60)
        : !text.trim()
          ? [] // nothing typed: no list, only the box
          : searchCategories(query, pickable).slice(0, 60).map((m) => m.category),
  );
  // With levels a level that is named exactly heads the list, so a tap can choose it.
  const offers = $derived(levels && exact && !matches.includes(exact) ? [exact, ...matches] : matches);
  const similar = $derived(typed && !exact && !byNumber && text.trim() ? similarCategories(query, pickable).slice(0, 2) : []);
  const deeper = $derived(badNumber ? [] : deeperOptions(byNumber ? pathQuery(num!.path!) : query, known, numbers));
  // "Neue Kategorie": what is typed, under the open level, unless it exists; a new level is never a number.
  const fresh = $derived(allowNew && text.trim() && typed && !exact && !hidden && !lockedNode(typed) && !pathParts(typed, known).some((p) => p.isNew && looksLikeNumber(p.name)) ? typed : null);
  const parts = $derived(fresh ? pathParts(fresh, known) : []);
  // Typed, a level with sub-categories says why "Neue Kategorie" is greyed out.
  const nodeWhy = $derived(allowNew && text.trim() && typed && lockedNode(typed) ? `„${typed.split(CATEGORY_SEP).at(-1)}“ hat Unterkategorien: › öffnet sie.` : null);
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
  // Nothing typed: only the box; the list comes with the first character (Vincent, 2026-12-10).
  const blank = $derived(!text.trim());
  // The boxes: the next level. One whose category can be chosen chooses it, its "›" opens it; one that is only a level
  // opens.
  type Option = { path: string; name: string; pick: boolean; open: boolean };
  const boxes = $derived<Option[]>(
    deeper.map((d) => {
      const can = pickable.includes(d.path);
      return { path: d.path, name: d.name, pick: can, open: !can || canOpen(d.path) };
    }),
  );
  // The list below never repeats a box, nor the open level the path above shows (Vincent, 2026-12-10: "Nicht dass es
  // zweimal exakt das gleiche steht"; "eine geöffnete Kategorie ganz oben gezeigt und nochmal da drunter").
  const inBox = $derived(new Set([...boxes.map((b) => b.path), here]));
  const rows = $derived(blank ? [] : offers.filter((c) => !inBox.has(c)));
  const hints = $derived(similar.filter((c) => !inBox.has(c)));
  function pick(c: string | null, asVorgang = false) {
    input?.blur();
    onpick(c, asVorgang, { node: $state.snapshot(node), text });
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
  /** A tap on a box: it chooses its category, or opens the level that is only a level. */
  function tapBox(b: Option) {
    if (b.pick) pick(b.path);
    else openRow(b.path);
  }
  // ↑/↓ go through the boxes, then the rows (Vincent, 2026-12-07: by keyboard); Enter takes the marked one, → opens it.
  const options = $derived<Option[]>([
    ...boxes,
    ...rows.map((c) => ({ path: c, name: c, pick: true, open: canOpen(c) })),
    ...hints.map((c) => ({ path: c, name: c, pick: true, open: false })),
  ]);
  function activate(o: Option) {
    if (o.pick) pick(o.path);
    else open(o.path.split(CATEGORY_SEP));
  }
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
    const marked = options[active];
    if (e.key === 'ArrowRight' && marked?.open) {
      e.preventDefault();
      open(marked.path.split(CATEGORY_SEP));
      return;
    }
    if (e.key === 'Backspace' && !text && node.length) {
      e.preventDefault();
      open(node.slice(0, -1));
      return;
    }
    if (e.key === 'Enter' && marked) {
      e.preventDefault();
      activate(marked);
      return;
    }
    if (!((e.key === 'Tab' && text.trim()) || e.key === 'Enter')) return;
    // Nothing typed: Enter takes the first box, the first thing shown.
    if (blank) {
      if (!options.length) return;
      e.preventDefault();
      activate(options[0]!);
      return;
    }
    const first = exact ?? matches[0] ?? (allowNew && typed && !similar.length && !hidden && !lockedNode(typed) ? typed : null);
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
    aria-expanded={!blank}
    aria-controls={blank ? undefined : 'cs-options'}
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
    {#if nodeWhy}
      <span class="why muted" data-testid="node-why">{nodeWhy}</span>
    {/if}
  </div>
{/if}
{#if boxes.length || !blank}
  <div class="box list">
    {#if boxes.length}
      <div class="deeper" role="group" aria-label="Ebene">
        {#each boxes as b, i (b.path)}
          {@const nr = numbers.get(b.path)}
          {#if b.pick && b.open}
            <span class="lvl split" class:selected={current === b.path} class:active={active === i}>
              <button id="cs-opt-{i}" class="name" onmousedown={noSel} onclick={() => pick(b.path)}>{#if nr}<span class="nr">{nr}</span>{' '}{/if}<CategoryName {app} path={b.path} name={b.name} /></button>
              <button class="go" aria-label="Ebene öffnen: {b.name}" title="Ebene öffnen: {b.name}" data-testid="open-level" onmousedown={noSel} onclick={() => openRow(b.path)}>›</button>
            </span>
          {:else}
            <button id="cs-opt-{i}" class="lvl" class:selected={current === b.path} class:active={active === i} onmousedown={noSel} onclick={() => tapBox(b)}>{#if nr}<span class="nr">{nr}</span>{' '}{/if}<CategoryName {app} path={b.path} name={b.pick ? b.name : `${b.name} ›`} /></button>
          {/if}
        {/each}
      </div>
    {/if}
    {#if !blank}
      <ul id="cs-options" aria-label="Kategorien">
        {#each rows as c, k (c)}
          {@const i = boxes.length + k}
          <li class="row-item" class:selected={current === c}>
            <button id="cs-opt-{i}" class="item" data-testid="category-option" class:active={active === i} onmousedown={noSel} onclick={() => pick(c)}>{#if numbers.get(c)}<span class="nr">{numbers.get(c)}</span>{' '}{/if}<CategoryName {app} path={c} /></button>
            {#if canOpen(c)}
              {@const name = c.split(CATEGORY_SEP).at(-1)}
              <button class="icon-btn open" aria-label="Ebene öffnen: {name}" title="Ebene öffnen: {name}" data-testid="open-level" onmousedown={noSel} onclick={() => openRow(c)}><Icon name="right" /></button>
            {/if}
          </li>
        {/each}
        {#if hints.length}
          <li class="hint" data-testid="meintest-du">
            <span class="muted">Meintest du</span>
            {#each hints as c, j (c)}
              {@const i = boxes.length + rows.length + j}
              <button id="cs-opt-{i}" class="lvl" class:active={active === i} onmousedown={noSel} onclick={() => pick(c)}><CategoryName {app} path={c} /></button>
            {/each}
            <span class="muted">?</span>
          </li>
        {/if}
        {#if hidden}
          <li class="muted empty" data-testid="archived-hint">„{hidden.split(CATEGORY_SEP).at(-1)}“ ist abgeschlossen.{archived ? ' „Abgeschlossene“ zeigt es.' : ''}</li>
        {/if}
        {#if !hidden && !rows.length && !hints.length && !boxes.length}
          <li class="muted empty">{badNumber ? `Keine Kategorie hat die Nummer ${num?.nr}.` : 'Keine Kategorie passt.'}</li>
        {/if}
      </ul>
    {/if}
  </div>
{/if}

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
  /* The current category, as the list's row shows it. */
  .lvl.selected {
    background: var(--md-primary);
    color: var(--md-on-primary);
    border-color: transparent;
  }
  .lvl.selected .nr {
    color: inherit;
  }
  /* A box that chooses its category on a tap and opens it with its own "›" (Material's chip with a trailing action). */
  .split {
    display: inline-flex;
    align-items: stretch;
    padding: 0;
    cursor: default;
  }
  .split button {
    border: none;
    background: transparent;
    cursor: pointer;
  }
  .split .name {
    padding: 0 8px 0 12px;
  }
  .split .go {
    position: relative;
    min-width: 40px;
    padding: 0 12px;
    border-left: 1px solid var(--md-outline);
  }
  /* Its touch target is 48 px high, like a chip's (base.css). */
  .split .go::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: calc((var(--md-touch) - 100%) / -2);
    bottom: calc((var(--md-touch) - 100%) / -2);
  }
  .split.selected .go {
    border-left-color: currentColor;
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
