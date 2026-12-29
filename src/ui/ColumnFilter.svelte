<script lang="ts">
  import DateField from './DateField.svelte';
  import DialogFooter from './DialogFooter.svelte';
  import { onMount, untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { NOTE_SOURCE, WIDE_QUERY, NOTE_SOURCES, emptyFilter, isActive, sortChoices, sortsBy, type Filter, type NoteSource } from '../lib/table';
  import { only } from '../lib/listtable';
  import { parseAmountInput } from '../lib/rules/chips';
  import { KEY } from '../lib/shortcuts';
  import Icon from './Icon.svelte';
  import CategoryName from './CategoryName.svelte';
  let { app }: { app: App } = $props();

  // Changes apply at once, like sorting and columns.
  // Each list filters its own rows (see App.listFilters).
  const { key, sort, ...source } = untrack(() => app.filtering!);
  // The list's own columns, sorting and filters: transactions or rules (lib/listtable.ts).
  const table = untrack(() => app.listTable(source));
  const def = table.head(key);
  // A column header tapped on the phone opens this screen with the column's sorting above its filter (Vincent,
  // 2026-12-11: a sub-menu is a screen of its own there); on the PC a double click on the header or Alt+↓ opens it (Vincent, 2026-12-16), a click there sorts.
  const choices = sort ? sortChoices(def) : [];
  const start = untrack(() => table.filters()[key]);
  // Value lists and counts show only what the other filters leave (Vincent, 2026-12-18: "wie in Excel").
  const pool = untrack(() => table.values(key));
  let f = $state<Filter>(start ? structuredClone(start) : emptyFilter(def.kind));
  function apply() {
    table.setFilter(key, $state.snapshot(f) as Filter);
  }
  // The text field has the cursor at once, like Nachverfolgen's Notiz (autofocus does nothing when a button had the focus).
  let textInput = $state<HTMLInputElement>();
  // Kommentar is mostly ticked from its list, so the keyboard stays closed there (App-Präferenzen).
  const isNote = def.isNote;
  // From a header on the phone the keyboard stays closed too: it is opened to sort as often as to filter. On the PC a
  // click sorts, so its screen is opened mostly to filter.
  onMount(() => {
    if (!isNote && (!sort || window.matchMedia(WIDE_QUERY).matches)) textInput?.focus();
  });
  function close() {
    app.filtering = null;
  }
  // Enter in any of its fields applies and closes it (Vincent, 2026-12-16: "Enter im Filter soll ihn schließen und
  // anwenden"); the fields apply as one types, a date as Enter commits it, a search its first offer. Buttons keep
  // their own Enter; with nothing focused Enter (and Ctrl+Enter) presses "Schließen" (App.svelte).
  function enter(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && e.target instanceof HTMLInputElement) close();
  }

  // Amount: fields in euros, the filter in cents, with its sign ("Normal") or without ("Absolut").
  const euros = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));
  let minText = $state(f.kind === 'amount' ? euros(f.min) : '');
  let maxText = $state(f.kind === 'amount' ? euros(f.max) : '');
  const badMin = $derived(minText.trim() !== '' && parseAmountInput(minText) === null);
  const badMax = $derived(maxText.trim() !== '' && parseAmountInput(maxText) === null);
  function setAmount() {
    if (f.kind !== 'amount') return;
    const cents = (s: string) => {
      const v = parseAmountInput(s);
      return v === null || f.kind !== 'amount' ? null : Math.round((f.abs ? Math.abs(v) : v) * 100);
    };
    // What isn't a number stays in the field and is not applied.
    if (!badMin) f.min = cents(minText);
    if (!badMax) f.max = cents(maxText);
    apply();
  }

  // Number (a rule's number, its Umsätze): whole numbers; what isn't one stays in the field and is not applied.
  let fromText = $state(f.kind === 'number' ? String(f.min ?? '') : '');
  let toText = $state(f.kind === 'number' ? String(f.max ?? '') : '');
  const noNumber = (s: string) => s.trim() !== '' && !/^\d+$/.test(s.trim());
  function setNumber() {
    if (f.kind !== 'number') return;
    const read = (s: string) => (s.trim() ? Number(s) : null);
    if (!noNumber(fromText)) f.min = read(fromText);
    if (!noNumber(toText)) f.max = read(toText);
    apply();
  }

  // Kommentar (Vincent, 2026-12-08: only the follow-ups noted "Nuts"): its sources as chips (none = all), then the notes
  // of those sources to tick, most used first, each with its sources' symbols (Vincent, 2026-12-18), narrowed by
  // "Enthält"; a ticked note stays listed to untick it. Every text column lists its values the same way, with their
  // count (Vincent, 2026-12-18: "Name" like Kommentar).
  const low = (v: string) => v.toLocaleLowerCase('de-DE');
  const isTicked = (text: string) => f.kind === 'text' && !!f.values?.some((v) => low(v) === low(text));
  const plain = untrack(() => (def.kind === 'text' && !isNote ? pool.texts() : []));
  type Entry = { text: string; n: number; sources?: NoteSource[] };
  const noteList = $derived.by((): Entry[] => {
    if (f.kind !== 'text') return [];
    const all: Entry[] = isNote ? pool.notes(f.sources?.length ? f.sources : NOTE_SOURCES.filter((x) => !f.without?.includes(x))) : plain;
    const words = low(f.text).split(/\s+/).filter(Boolean);
    const shown = all.filter((n) => isTicked(n.text) || words.every((w) => low(n.text).includes(w)));
    const gone = (f.values ?? []).filter((v) => !all.some((n) => low(n.text) === low(v))).map((text) => ({ text, n: 0 }));
    return [...gone, ...shown];
  });
  // Thousands of values (Verwendungszweck): only the first are built; "Enthält" narrows the rest.
  const LIST_MAX = 200;
  // The symbols take the room of the most any note has, so every note's text starts at the same place.
  const srcWidth = $derived(Math.max(0, ...noteList.map((n) => n.sources?.length ?? 0)) * 20 - 2);
  // Each source has three states (Vincent, 2026-12-17): egal, mit, ohne; a tap goes on to the next.
  type SourceState = 'any' | 'with' | 'without';
  const sourceState = (src: NoteSource): SourceState => (f.kind !== 'text' ? 'any' : f.sources?.includes(src) ? 'with' : f.without?.includes(src) ? 'without' : 'any');
  const SOURCE_NEXT: Record<SourceState, SourceState> = { any: 'with', with: 'without', without: 'any' };
  function toggleSource(src: NoteSource) {
    if (f.kind !== 'text') return;
    const next = SOURCE_NEXT[sourceState(src)];
    const put = (list: NoteSource[] | undefined, on: boolean) => {
      const out = NOTE_SOURCES.filter((x) => (x === src ? on : !!list?.includes(x)));
      return out.length ? out : undefined;
    };
    f.sources = put(f.sources, next === 'with');
    f.without = put(f.without, next === 'without');
    apply();
  }
  function toggleNote(text: string) {
    if (f.kind !== 'text') return;
    const cur = f.values ?? [];
    f.values = isTicked(text) ? cur.filter((v) => low(v) !== low(text)) : [...cur, text];
    apply();
  }

  // Choice: search with suggestions, chosen values as chips.
  let query = $state('');
  // The first and the newest date of the list, for "Erster/Letzter verfügbarer Tag" in the calendar.
  const { first, last } = untrack(() => (def.kind === 'date' ? pool.dates() : {}));
  const values = untrack(() => (def.kind === 'choice' ? pool.choices() : []));
  // How many rows each value keeps (Vincent, 2026-12-18).
  const counts = untrack(() => (def.kind === 'choice' ? pool.counts() : new Map<string, number>()));
  const offered = $derived.by(() => {
    if (f.kind !== 'choice') return [];
    const chosen = f.values;
    const words = query.toLocaleLowerCase('de-DE').split(/[\s›]+/).filter(Boolean);
    return values.filter((v) => !chosen.includes(v) && words.every((w) => v.toLocaleLowerCase('de-DE').includes(w)));
  });
  function add(v: string) {
    if (f.kind !== 'choice' || f.values.includes(v)) return;
    f.values = [...f.values, v];
    query = '';
    apply();
  }
  function remove(v: string) {
    if (f.kind !== 'choice') return;
    f.values = f.values.filter((x) => x !== v);
    apply();
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="layer" role="dialog" aria-modal="true" aria-labelledby="filter-title" onkeydown={enter}>
  <header>
    <button class="icon-btn" aria-label="Schließen" aria-keyshortcuts={KEY.primary} onclick={close}><Icon name="close" /></button>
    <h1 id="filter-title">{sort ? def.label : `Filter · ${def.label}`}</h1>
  </header>
  <div class="content">
    {#if sort}
      <!-- Applies at once, like the filter below; the sort set here is the only one (more levels: "Tabelle"). -->
      <section class="box" aria-labelledby="sort-head">
        <h2 id="sort-head">Sortieren</h2>
        <div class="btns" role="radiogroup" aria-labelledby="sort-head">
          {#each choices as c (c.label)}
            {@const on = sortsBy({ sort: table.sort() }, key, c)}
            <button class="btn" class:filled={on} role="radio" aria-checked={on} onclick={() => table.setSort(only(key, c))}><Icon name={c.desc ? 'down' : 'up'} />{c.short}</button>
          {/each}
          {#if table.natural}
            {@const on = !table.sort().length}
            <button class="btn" class:filled={on} role="radio" aria-checked={on} onclick={() => table.setSort([])}>{table.natural}</button>
          {/if}
        </div>
      </section>
    {/if}
    <section class="box" aria-labelledby={sort ? 'filter-head' : undefined}>
      {#if sort}<h2 id="filter-head">Filter</h2>{/if}
      {#if f.kind === 'text'}
        {#if isNote}
          <!-- "Quelle" (Vincent, 2026-12-17): every source egal / mit / ohne; "ohne" stands in the chip's text, not only its
               colour, and the chip keeps the width of its longest text, so nothing moves. -->
          <div class="field">
            <span id="source-head">Quelle</span>
            <div class="sources" role="group" aria-labelledby="source-head">
              {#each NOTE_SOURCES as src (src)}
                {@const st = sourceState(src)}
                <button
                  class="chip src"
                  class:selected={st === 'with'}
                  class:without={st === 'without'}
                  aria-label={st === 'without' ? `ohne ${NOTE_SOURCE[src].label}` : NOTE_SOURCE[src].label}
                  aria-pressed={st === 'any' ? 'false' : 'true'}
                  data-state={st}
                  onclick={() => toggleSource(src)}
                  ><Icon name={NOTE_SOURCE[src].icon} /><span class="stack"><span class:hide={st === 'without'}>{NOTE_SOURCE[src].label}</span><span class:hide={st !== 'without'} aria-hidden="true">ohne {NOTE_SOURCE[src].label}</span></span></button
                >
              {/each}
            </div>
          </div>
        {/if}
        <label class="field">
          <span>Enthält</span>
          <input bind:this={textInput} bind:value={f.text} oninput={apply} autocomplete="off" placeholder="alle" />
        </label>
        <ul class="list" aria-label={isNote ? 'Notizen' : 'Werte'}>
          {#each noteList.slice(0, LIST_MAX) as n, i (i)}
            {@const on = isTicked(n.text)}
            <li>
              <button class="item note" class:selected={on} aria-pressed={on} onclick={() => toggleNote(n.text)}
                >{#if n.sources?.length}<span class="srcs" style:width="{srcWidth}px">{#each n.sources as src (src)}<span class="src" role="img" aria-label={NOTE_SOURCE[src].label} title={NOTE_SOURCE[src].label}><Icon name={NOTE_SOURCE[src].icon} /></span>{/each}</span>{/if}<span class="grow">{n.text}</span><span class="num muted">{n.n}</span></button
              >
            </li>
          {:else}
            <li class="muted empty">{isNote ? 'Keine Notizen.' : 'Nichts passt.'}</li>
          {/each}
          {#if noteList.length > LIST_MAX}<li class="muted empty">{noteList.length - LIST_MAX} weitere</li>{/if}
        </ul>
      {:else if f.kind === 'amount'}
        <!-- How Ab/Bis read the amount (Vincent, 2026-12-16): "Normal" with its sign (expenses below 0), "Absolut" without. -->
        <div class="btns" role="radiogroup" aria-label="Betrag vergleichen">
          {#each [[false, 'Normal'], [true, 'Absolut']] as const as [v, label] (label)}
            <button
              class="btn"
              class:filled={f.abs === v}
              role="radio"
              aria-checked={f.abs === v}
              onclick={() => {
                if (f.kind === 'amount') f.abs = v;
                setAmount();
              }}>{label}</button
            >
          {/each}
        </div>
        <div class="pair">
          <label class="field"><span>Betrag ab in €</span><input class="num" inputmode="decimal" bind:value={minText} oninput={setAmount} aria-invalid={badMin} placeholder={f.abs ? '0,00' : 'unbegrenzt'} autocomplete="off" /></label>
          <label class="field"><span>Betrag bis in €</span><input class="num" inputmode="decimal" bind:value={maxText} oninput={setAmount} aria-invalid={badMax} placeholder="unbegrenzt" autocomplete="off" /></label>
        </div>
        <p class="problem" role="status">{badMin || badMax ? 'Kein Betrag, wird nicht angewendet.' : ''}</p>
      {:else if f.kind === 'number'}
        <div class="pair">
          <label class="field"><span>Ab</span><input bind:this={textInput} class="num" inputmode="numeric" bind:value={fromText} oninput={setNumber} aria-invalid={noNumber(fromText)} placeholder="unbegrenzt" autocomplete="off" /></label>
          <label class="field"><span>Bis</span><input class="num" inputmode="numeric" bind:value={toText} oninput={setNumber} aria-invalid={noNumber(toText)} placeholder="unbegrenzt" autocomplete="off" /></label>
        </div>
        <p class="problem" role="status">{noNumber(fromText) || noNumber(toText) ? 'Keine ganze Zahl, wird nicht angewendet.' : ''}</p>
      {:else if f.kind === 'date'}
        <div class="pair">
          <DateField label="Ab" value={f.from ?? ''} {first} {last} onchange={(v) => { if (f.kind === 'date') f.from = v || null; apply(); }} />
          <DateField label="Bis" value={f.to ?? ''} {first} {last} onchange={(v) => { if (f.kind === 'date') f.to = v || null; apply(); }} />
        </div>
      {:else}
        {#each f.values as v (v)}
          <div class="vchip" data-testid="value-chip">
            <span class="grow">{#if def.key === 'category'}<CategoryName {app} path={v} />{:else}{v}{/if}</span>
            <span class="num muted">{counts.get(v) ?? 0}</span>
            <button class="icon-btn" aria-label="Entfernen: {v}" onclick={() => remove(v)}><Icon name="delete" /></button>
          </div>
        {/each}
        <div class="search">
          <label class="field grow">
            <span>Suche</span>
            <input
              bind:value={query}
              autocomplete="off"
              onkeydown={(e) => {
                if ((e.key === 'Tab' && query.trim()) || e.key === 'Enter') {
                  if (offered[0]) {
                    e.preventDefault();
                    add(offered[0]);
                  }
                }
              }}
            />
          </label>
          <!-- A column that is never empty ("Geprüft", "Virtuell") has no "Ohne". -->
          {#if !def.always}
            <button
              class="chip"
              class:selected={f.kind === 'choice' && f.none}
              aria-pressed={f.kind === 'choice' && f.none}
              onclick={() => {
                if (f.kind === 'choice') f.none = !f.none;
                apply();
              }}>Ohne</button
            >
          {/if}
        </div>
        <ul class="list" aria-label="Werte">
          {#each offered as v (v)}
            <li><button class="item note" onclick={() => add(v)}><span class="grow">{#if def.key === 'category'}<CategoryName {app} path={v} />{:else}{v}{/if}</span><span class="num muted">{counts.get(v) ?? 0}</span></button></li>
          {:else}
            <li class="muted empty">Nichts passt.</li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
  <DialogFooter>
    <button class="btn" disabled={!isActive(table.filters()[key])} onclick={() => (table.setFilter(key, null), close())}><Icon name="delete" />Filter entfernen</button>
  </DialogFooter>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 12;
    background: var(--md-surface);
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 64px;
    padding: 0 16px 0 4px;
  }
  h1 {
    margin: 0;
    font: var(--md-title-large);
  }
  .content {
    flex: 1;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 0 16px 16px;
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }
  .field input[aria-invalid='true'] {
    border-color: var(--md-error);
  }
  .problem {
    margin: 0;
    min-height: 1.5rem;
    color: var(--md-error);
  }
  .search {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .chip {
    min-height: var(--md-field-height);
    padding: 0 16px;
    border-radius: var(--md-shape-chip);
    border: 1px solid var(--md-outline);
    background: transparent;
    font: var(--md-label-large);
    cursor: pointer;
  }
  /* Its own chip above sets the background again: chosen, it still looks like every chosen chip. */
  .chip.selected {
    background: var(--md-primary);
    color: var(--md-on-primary);
    border-color: transparent;
  }
  /* The Kommentar sources: Material filter chips, 32 px like every chip. */
  .sources {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }
  .chip.src {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 32px;
    padding: 0 12px 0 8px;
  }
  /* "ohne": the secondary container, and the word in the chip. */
  .chip.src.without {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    border-color: transparent;
  }
  .chip.src .stack {
    display: grid;
    text-align: left;
  }
  .chip.src .stack > span {
    grid-area: 1 / 1;
  }
  .chip.src .hide {
    visibility: hidden;
  }
  .chip.src :global(svg) {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }
  /* A note's sources: the column's symbols, 18 px, in its order. */
  .srcs {
    display: inline-flex;
    flex: none;
    gap: 2px;
    color: var(--md-on-surface-variant);
  }
  .srcs .src {
    display: inline-flex;
  }
  .srcs :global(svg) {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }
  /* A ticked note shows by colour, like a selected row. */
  .item.note {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .item.note.selected {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    box-shadow: inset 4px 0 0 var(--md-primary);
  }
  .vchip {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-left: 12px;
    border-radius: var(--md-shape-chip);
    border: 1px solid var(--md-outline-variant);
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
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
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 10vh 50%;
      transform: translateX(-50%);
      width: min(560px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
  }
</style>
