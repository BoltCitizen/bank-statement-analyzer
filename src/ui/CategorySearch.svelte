<script lang="ts">
  import type { App, SearchState } from '../lib/app.svelte';
  import { CATEGORY_SEP, categoryKey } from '../lib/names';
  import { deeperOptions, exactCategory, lockedNodes, pathParts, searchCategories, similarCategories, startLevel, typedPath } from '../lib/catsearch';
  import Icon from './Icon.svelte';
  import CategoryName from './CategoryName.svelte';
  import { WIDE_QUERY } from '../lib/table';
  import { onMount, untrack } from 'svelte';
  /**
   * Search or create a category, in one field (Vincent, 2026-12-07). Levels are typed with ">" or opened
   * with the "Ebene" chips; a leaf is chosen at once, a node opens its level. The path above the field
   * goes back to any level; the back arrow and the back gesture go up one level (app.categoryUp).
   * Matching is tolerant of typos; "Neue Kategorie" creates what is typed under the open level, shown
   * with its new levels marked, and a near miss is offered first as "Meintest du …?".
   * Always its own screen (Material search view): the field has the keyboard when it opens; a tap on a
   * level or a category puts the keyboard away until the field is tapped again (Vincent, 2026-12-07).
   * No numbers (Vincent, 2026-12-11: "Die Zahlen bei den Kategorien sollen wieder ganz raus"): the boxes follow the
   * categories' order (app.categoryNumbers, set by dragging in Auswertung), and a name may start with a digit.
   * Closed Vorgänge are not offered (Vincent, 2026-12-08); with archived (only "Manuell") the chip "Abgeschlossene"
   * adds them. Typed, a hidden closed one is named instead of being made new, so it never comes twice.
   * With levels ("Verschieben", "Zusammenführen") a level without bookings of its own (one with sub-categories) can be
   * chosen too (Vincent, 2026-12-08: "Medien" was not offered as an Oberkategorie): the search lists
   * the levels like categories, and an open level is the first row of its list. Without allowNew ("Zusammenführen":
   * only into a category that is there) it never makes one.
   * Every row has "›" at its end, which opens that category as the level, also one without sub-categories, so a new one
   * can be made below what the search found (Vincent, 2026-12-09: "falsch" found "Falsches Konto › Nats", a tap chose it,
   * and "Neue Kategorie" made "Falsch" on the top level); a tap on the row still chooses it. On the PC → does it for the
   * row marked with ↑/↓. With vorgang ("Manuell", the rule editor) "Neuer Vorgang" beside "Neue Kategorie" makes the new
   * sub-category an open Vorgang when the form saves.
   * The box of levels and the list (Vincent, 2026-12-10): with nothing typed only the box shows, the list comes with the
   * first character, and it never repeats what the box shows ("Nicht dass es zweimal exakt das gleiche steht"). A box
   * whose category can be chosen chooses it on a tap and has its own "›" like a row (Vincent, 2026-12-10: a leaf was
   * chosen at once, so nothing could be made below it); a level that is only a level opens on a tap. The open level shows
   * only in the path above the field, never again below it (Vincent, 2026-12-10); it is chosen by its name one level up.
   * ↑/↓ go through the boxes, then the rows.
   * Typed, the list also shows the levels that can't be chosen, with "›" at the end: a tap (or Enter) opens them (Vincent,
   * 2026-12-22: "Urlaub" found only what lies below it, so a new Vorgang there meant going through "Ausgaben" first).
   * resume brings back the level and the text it was left with (the back gesture from "Manuell" after choosing).
   * On the PC (wide windows) the levels stand side by side as columns, one list per level (Vincent, 2026-12-16, "B":
   * finding a category in the chips was hard): the levels of the open path, each with its open category tinted, and
   * the open level's own list last; that last one is the box "Ebene", with the same buttons and keys. A tap in an
   * earlier column opens or chooses there, like in the last one; a column's head goes to its level, as the path does. The path above the field then doesn't show, nothing
   * twice; once something is typed the list of matches takes the columns' place, as on the phone.
   * It opens at the category now set, not at the top (Vincent, 2026-12-26: "nicht vorne im Baum anfangen, sondern bei
   * der aktuellen kategorie"), and that category is the open level, so a sub-category or a Vorgang can be made below it
   * at once (Vincent, 2026-12-26: "auch die Ebene direkt geöffnet um gleich unterkategorie oder vorgang zu machen").
   * Until another level is opened (start), the search still finds every category, not only those below, a new one goes
   * below the open level (a path typed with ">" counts from the top), Enter with nothing typed keeps the category, and
   * back closes at once instead of climbing the levels nobody opened.
   * Knoten (sub-categories other than Vorgänge) read bold with the number of their sub-categories, on the phone as a
   * filled chip (Vincent, 2026-12-16, Frage 2 "B": violet with the tree symbol was hard to tell from grey).
   */
  let {
    app,
    current = undefined,
    at = undefined,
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
    /** With current undefined: the category that applies now (from a rule), to open at and to mark. */
    at?: string;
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
  let text = $state(untrack(() => resume?.text ?? ''));
  // The category now set, marked wherever it shows.
  const now = $derived(current === undefined ? at : current);
  // Closed Vorgänge only after the chip; it starts on when the current category is in one, so it can be seen.
  let showArchived = $state(untrack(() => archived && !!app.archivedLevel(now)));
  const known = $derived(showArchived ? app.knownCategories : app.knownCategories.filter((c) => !app.archivedLevel(c)));
  let node = $state<string[]>(untrack(() => [...(resume?.node ?? startLevel(now, known, !allowNew))]));
  // Still on the level of the category now set: the search finds everywhere.
  let start = $state(untrack(() => (resume ? !!resume.start : node.length > 0)));
  // The level a new one goes below: the open one; at the start a path typed with ">" counts from the top.
  const level = $derived(start && /[>›]/.test(text) ? [] : node);
  // Every category and level, in their order (the boxes follow it).
  const order = $derived(app.categoryNumbers);
  const query = $derived(level.length ? `${level.join(' > ')} > ${text}` : text);
  // What the search looks for: below the open level, at the start everywhere.
  const wanted = $derived(start ? text : query);
  let input = $state<HTMLInputElement>();
  onMount(() => {
    input?.focus();
    app.categoryUp = () => {
      // Opened at the category now set and no level opened since: back leaves at once, as from the top.
      if (start || !node.length) return false;
      open(node.slice(0, -1));
      return true;
    };
    // In a long list the category now set may stand below the visible part.
    for (const el of colsEl?.querySelectorAll('.on, .selected') ?? []) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (colsEl) colsEl.scrollLeft = colsEl.scrollWidth;
    return () => (app.categoryUp = null);
  });

  const typed = $derived(typedPath(query));
  // What is typed is a hidden closed Vorgang, lies below one, or has the Name of one or of a level below it: it is
  // named, and never made new (a second "Teneriffa 2026" at the top would be a near-duplicate).
  const hidden = $derived.by(() => {
    if (showArchived) return null;
    const direct = app.archivedLevel(typed);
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
  // What can be chosen: the known categories, with levels also every level above one.
  // Without levels ("Manuell", the rule editor) a category with sub-categories can't be chosen, unless only Vorgänge lie
  // below it (Vincent, 2026-12-10: "Ein Knoten soll nicht als Kategorie gewählt werden dürfen … Außer es sind nur
  // Vorgänge unter dem Knoten"); typed, such a level is no "Neue Kategorie" either. Its box opens it.
  const locked = $derived(lockedNodes(order.keys(), (p) => !!app.vorgangState(p)));
  const lockedNode = (c: string) => !levels && locked.has(categoryKey(c));
  const pickable = $derived(levels ? [...new Set([...known, ...[...order.keys()].filter((c) => showArchived || !app.archivedLevel(c))])] : known.filter((c) => !lockedNode(c)));
  // What the search finds: also the levels that can't be chosen, to open them.
  const found = $derived(levels ? pickable : [...pickable, ...[...order.keys()].filter((c) => lockedNode(c) && (showArchived || !app.archivedLevel(c)))]);
  // Named exactly, below the open level or (at the start) from the top: it is chosen, not made again.
  const exact = $derived(exactCategory(query, pickable) ?? exactCategory(wanted, pickable));
  const matches = $derived(
    !text.trim()
      ? [] // nothing typed: no list, only the box
      : searchCategories(wanted, found).slice(0, 60).map((m) => m.category),
  );
  // With levels a level that is named exactly heads the list, so a tap can choose it.
  const offers = $derived(levels && exact && !matches.includes(exact) ? [exact, ...matches] : matches);
  const similar = $derived(typed && !exact && text.trim() ? similarCategories(wanted, found).slice(0, 2) : []);
  const deeper = $derived(deeperOptions(query, known, order));
  // "Neue Kategorie": what is typed, under the open level, unless it exists.
  const fresh = $derived(allowNew && text.trim() && typed && !exact && !hidden && !lockedNode(typed) ? typed : null);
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
  const here = $derived(level.join(CATEGORY_SEP));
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
  // The number of sub-categories of each level (by key), for the Knoten.
  const childCount = $derived.by(() => {
    const kids = new Map<string, Set<string>>();
    for (const c of known) {
      const parts = c.split(CATEGORY_SEP);
      for (let i = 1; i < parts.length; i++) {
        const k = categoryKey(parts.slice(0, i).join(CATEGORY_SEP));
        let set = kids.get(k);
        if (!set) kids.set(k, (set = new Set()));
        set.add(categoryKey(parts[i]!));
      }
    }
    return kids;
  });
  const isNode = (path: string) => app.categoryNodes.has(categoryKey(path));
  const countOf = (path: string) => childCount.get(categoryKey(path))?.size ?? 0;
  // Wide windows (the PC): the levels as columns while nothing is typed.
  const wideQuery = window.matchMedia(WIDE_QUERY);
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const on = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });
  const toOption = (d: { path: string; name: string }): Option => {
    const can = pickable.includes(d.path);
    return { path: d.path, name: d.name, pick: can, open: !can || canOpen(d.path) };
  };
  // The columns before the open level's own: one per level of the open path, with what lies open in it.
  const columns = $derived(
    wide && !text.trim()
      ? node.map((_, d) => ({
          head: d ? node[d - 1]! : 'Alle',
          open: node.slice(0, d + 1).join(CATEGORY_SEP),
          options: deeperOptions(d ? `${node.slice(0, d).join(' > ')} > ` : '', known, order).map(toOption),
        }))
      : null,
  );
  let colsEl = $state<HTMLElement>();
  // A newly opened level comes into view at the right.
  $effect(() => {
    void node.length;
    if (colsEl) colsEl.scrollLeft = colsEl.scrollWidth;
  });
  // The list below never repeats a box, nor the open level the path above shows (Vincent, 2026-12-10: "Nicht dass es
  // zweimal exakt das gleiche steht"; "eine geöffnete Kategorie ganz oben gezeigt und nochmal da drunter").
  // At the start the category now set is found like any other.
  const inBox = $derived(new Set([...boxes.map((b) => b.path), ...(start ? [] : [here])]));
  const rows = $derived(blank ? [] : offers.filter((c) => !inBox.has(c)));
  const hints = $derived(similar.filter((c) => !inBox.has(c) && !rows.includes(c)));
  function pick(c: string | null, asVorgang = false) {
    input?.blur();
    onpick(c, asVorgang, { node: $state.snapshot(node), text, start });
  }
  function open(levels: string[]) {
    node = levels;
    text = '';
    start = false;
  }
  /** "›" on a row: its category becomes the open level (the keyboard goes away, as with a level chip). */
  function openRow(c: string) {
    input?.blur();
    open(c.split(CATEGORY_SEP));
  }
  /** A tap on a row or on "Meintest du": it chooses the category, or opens the level that can't be chosen. */
  function tapRow(c: string) {
    if (lockedNode(c)) openRow(c);
    else pick(c);
  }
  /** A tap on a box: it chooses its category, or opens the level that is only a level. */
  function tapBox(b: Option) {
    if (b.pick) pick(b.path);
    else openRow(b.path);
  }
  // ↑/↓ go through the boxes, then the rows (Vincent, 2026-12-07: by keyboard); Enter takes the marked one, → opens it.
  const options = $derived<Option[]>([
    ...boxes,
    ...rows.map((c) => ({ path: c, name: c, pick: !lockedNode(c), open: lockedNode(c) || canOpen(c) })),
    ...hints.map((c) => ({ path: c, name: c, pick: !lockedNode(c), open: lockedNode(c) })),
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
    if (e.key === 'Backspace' && !text && level.length) {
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
    // Nothing typed: Enter keeps the category now set, else takes the first box, the first thing shown.
    if (blank) {
      if (start && now && pickable.includes(now)) {
        e.preventDefault();
        pick(now);
        return;
      }
      if (!options.length) return;
      e.preventDefault();
      activate(options[0]!);
      return;
    }
    const first = exact ?? matches[0] ?? (allowNew && typed && !similar.length && !hidden && !lockedNode(typed) ? typed : null);
    if (!first) return;
    e.preventDefault();
    if (lockedNode(first)) open(first.split(CATEGORY_SEP));
    else pick(first);
  }
  const noSel = (e: Event) => e.preventDefault();
</script>

<!-- On the phone the path stays while a path typed from the top leaves the open level, so nothing moves. -->
{#if (level.length || (node.length && !wide)) && !columns}
  <nav class="path" aria-label="Pfad" data-testid="category-path">
    {#if level.length}
      <button class="crumb" onmousedown={noSel} onclick={() => open([])}>Alle</button>
    {:else}
      <span class="crumb here" aria-current="location">Alle</span>
    {/if}
    {#each level as name, i (i)}
      <span class="sep" aria-hidden="true">›</span>
      {#if i < level.length - 1}
        <button class="crumb" onmousedown={noSel} onclick={() => open(level.slice(0, i + 1))}>{name}</button>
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
    placeholder={node.length ? (start && allowNew ? `Überall suchen oder neu in ${node.at(-1)}` : start ? 'Überall suchen' : `In ${node.at(-1)} suchen oder neu`) : 'Suche oder neu, Ebenen mit >'}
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
        <button class="btn new-vorgang" disabled={!fresh || !!vorgangWhy} data-testid="new-vorgang" onmousedown={noSel} onclick={() => fresh && !vorgangWhy && pick(fresh, true)}><Icon name="add" />Neuer Vorgang</button>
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
{#snippet row(b: Option, on: boolean, id: string | undefined, act: boolean)}
  {@const nd = isNode(b.path)}
  {#if b.pick && b.open}
    <span class="crow split" class:on class:selected={now === b.path} class:active={act}>
      <button {id} class="name" onmousedown={noSel} onclick={() => pick(b.path)}><span class="label"><CategoryName {app} path={b.path} name={b.name} bare />{#if nd}<span class="count" aria-hidden="true">{countOf(b.path)}</span>{/if}</span></button>
      <button class="go" aria-label="Ebene öffnen: {b.name}" title="Ebene öffnen: {b.name}" data-testid="open-level" onmousedown={noSel} onclick={() => openRow(b.path)}>›</button>
    </span>
  {:else}
    <button {id} class="crow" class:on class:selected={now === b.path} class:active={act} onmousedown={noSel} onclick={() => tapBox(b)}><span class="label"><CategoryName {app} path={b.path} name={b.name} bare />{#if nd}<span class="count" aria-hidden="true">{countOf(b.path)}</span>{/if}</span>{#if !b.pick}{' '}<span class="chev">›</span>{/if}</button>
  {/if}
{/snippet}
{#if columns}
  <div class="box cols" bind:this={colsEl} data-testid="category-columns">
    {#each columns as col, d (col.open)}
      <div class="col" role="group" aria-label={col.head}>
        <!-- Its head goes to that level, like the path on the phone. -->
        <h2><button class="colhead" data-testid="level-head" onmousedown={noSel} onclick={() => open(node.slice(0, d))}>{col.head}</button></h2>
        {#each col.options as b (b.path)}
          {@render row(b, b.path === col.open, undefined, false)}
        {/each}
      </div>
    {/each}
    <div class="col" role="group" aria-label="Ebene">
      <h2><span class="colhead" data-testid="level-head">{node.at(-1) ?? 'Alle'}</span></h2>
      {#each boxes as b, i (b.path)}
        {@render row(b, false, `cs-opt-${i}`, active === i)}
      {:else}
        <p class="muted empty">Keine Unterkategorien.</p>
      {/each}
    </div>
  </div>
{:else if boxes.length || !blank}
  <div class="box list">
    {#if boxes.length}
      <div class="deeper" role="group" aria-label="Ebene">
        {#each boxes as b, i (b.path)}
          {@const nd = isNode(b.path)}
          {#if b.pick && b.open}
            <span class="lvl split" class:node={nd} class:selected={now === b.path} class:active={active === i}>
              <button id="cs-opt-{i}" class="name" onmousedown={noSel} onclick={() => pick(b.path)}><CategoryName {app} path={b.path} name={b.name} bare />{#if nd}<span class="count" aria-hidden="true">{countOf(b.path)}</span>{/if}</button>
              <button class="go" aria-label="Ebene öffnen: {b.name}" title="Ebene öffnen: {b.name}" data-testid="open-level" onmousedown={noSel} onclick={() => openRow(b.path)}>›</button>
            </span>
          {:else}
            <button id="cs-opt-{i}" class="lvl" class:node={nd} class:selected={now === b.path} class:active={active === i} onmousedown={noSel} onclick={() => tapBox(b)}><CategoryName {app} path={b.path} name={b.name} bare />{#if nd}<span class="count" aria-hidden="true">{countOf(b.path)}</span>{/if}{#if !b.pick}{' ›'}{/if}</button>
          {/if}
        {/each}
      </div>
    {/if}
    {#if !blank}
      <ul id="cs-options" aria-label="Kategorien">
        {#each rows as c, k (c)}
          {@const i = boxes.length + k}
          <li class="row-item" class:selected={now === c}>
            <button id="cs-opt-{i}" class="item" class:level={lockedNode(c)} data-testid="category-option" class:active={active === i} onmousedown={noSel} onclick={() => tapRow(c)}><span><CategoryName {app} path={c} /></span>{#if lockedNode(c)}<span class="chev"><Icon name="right" /></span>{/if}</button>
            {#if !lockedNode(c) && canOpen(c)}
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
              <button id="cs-opt-{i}" class="lvl" class:active={active === i} onmousedown={noSel} onclick={() => tapRow(c)}><CategoryName {app} path={c} />{#if lockedNode(c)}{' ›'}{/if}</button>
            {/each}
            <span class="muted">?</span>
          </li>
        {/if}
        {#if hidden}
          <li class="muted empty" data-testid="archived-hint">„{hidden.split(CATEGORY_SEP).at(-1)}“ ist abgeschlossen.{archived ? ' „Abgeschlossene“ zeigt es.' : ''}</li>
        {/if}
        {#if !hidden && !rows.length && !hints.length && !boxes.length}
          <li class="muted empty">Keine Kategorie passt.</li>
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
  .row-item.selected .open {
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
  /* A Knoten: filled, bold, with the number of its sub-categories (Vincent, 2026-12-16, Frage 2 "B"). */
  .lvl.node {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    border-color: transparent;
  }
  .count {
    margin-left: 6px;
    font: var(--md-label-medium);
    font-weight: 400;
    opacity: 0.8;
  }
  /* The PC: one list per level side by side (Vincent, 2026-12-16, "B"). */
  .cols {
    flex: 1 0 280px;
    display: flex;
    flex-direction: row;
    gap: 0;
    padding: 0;
    overflow: auto hidden;
  }
  .col {
    flex: 1 0 170px;
    max-width: 260px;
    display: flex;
    flex-direction: column;
    padding: 4px 0 8px;
    overflow: hidden auto;
    border-right: 1px solid var(--md-outline-variant);
  }
  .col:last-child {
    border-right: none;
  }
  .col h2 {
    margin: 0;
    padding: 8px 16px 4px;
    font: var(--md-label-large);
    color: var(--md-on-surface-variant);
  }
  .colhead {
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
  }
  button.colhead {
    color: var(--md-primary);
    cursor: pointer;
  }
  .crow {
    display: flex;
    align-items: center;
    min-height: 40px;
    padding: 0 0 0 16px;
    border: none;
    background: transparent;
    color: inherit;
    font: var(--md-body-large);
    text-align: left;
    cursor: pointer;
  }
  .crow.split {
    padding: 0;
  }
  .crow.split .name {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    align-self: stretch;
    padding: 0 4px 0 16px;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .crow.split .go {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    align-self: stretch;
    border: none;
    background: transparent;
    color: var(--md-on-surface-variant);
    cursor: pointer;
  }
  .crow .label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* The "›" of a level and of a row's own button stand in the same place. */
  .crow .chev {
    flex: none;
    width: 40px;
    margin-left: auto;
    text-align: center;
    color: var(--md-on-surface-variant);
  }

  .crow:not(.split, .on, .selected):hover,
  .crow.split:not(.on, .selected) .name:hover,
  .crow.split:not(.on, .selected) .go:hover {
    background: var(--md-surface-container-highest);
  }
  /* The open path and the category now set: in the primary colour. */
  .crow.on,
  .crow.selected {
    background: var(--md-primary);
    color: var(--md-on-primary);
  }
  .crow.on .chev,
  .crow.on .go,
  .crow.selected .chev,
  .crow.selected .go {
    color: inherit;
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
  /* A level that can't be chosen: the whole row opens it; its "›" stands where the other rows have theirs. */
  .item.level {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-right: 0;
  }
  .item .chev {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--md-touch);
    color: var(--md-on-surface-variant);
  }
  .item .chev :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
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
