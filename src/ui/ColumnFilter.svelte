<script lang="ts">
  import DateField from './DateField.svelte';
  import DialogFooter from './DialogFooter.svelte';
  import { onMount, untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { COLUMN, choiceValues, emptyFilter, isActive, type Filter } from '../lib/table';
  import { parseAmountInput } from '../lib/rules/chips';
  import Icon from './Icon.svelte';
  let { app }: { app: App } = $props();

  // Changes apply at once, like sorting and columns.
  // Each list filters its own rows (see App.listFilters).
  const { key, list, rows } = untrack(() => app.filtering!);
  const def = COLUMN.get(key)!;
  const start = untrack(() => app.filtersOf(list)[key]);
  let f = $state<Filter>(start ? structuredClone(start) : emptyFilter(def.kind));
  function apply() {
    app.setListFilter(list, key, $state.snapshot(f) as Filter);
  }
  // The text field has the cursor at once, like Nachverfolgen's Notiz (autofocus does nothing when a button had the focus).
  let textInput = $state<HTMLInputElement>();
  onMount(() => textInput?.focus());
  function close() {
    app.filtering = null;
  }

  // Amount: fields in euros, the filter in cents of the absolute value.
  const euros = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));
  let minText = $state(f.kind === 'amount' ? euros(f.min) : '');
  let maxText = $state(f.kind === 'amount' ? euros(f.max) : '');
  const badMin = $derived(minText.trim() !== '' && parseAmountInput(minText) === null);
  const badMax = $derived(maxText.trim() !== '' && parseAmountInput(maxText) === null);
  function setAmount() {
    if (f.kind !== 'amount') return;
    const cents = (s: string) => {
      const v = parseAmountInput(s);
      return v === null ? null : Math.round(Math.abs(v) * 100);
    };
    // What isn't a number stays in the field and is not applied.
    if (!badMin) f.min = cents(minText);
    if (!badMax) f.max = cents(maxText);
    apply();
  }

  // Choice: search with suggestions, chosen values as chips.
  let query = $state('');
  // The first and the newest date of the list, for "Erster/Letzter verfügbarer Tag" in the calendar.
  const dates = rows.map((t) => t.date).sort();
  const first = dates[0];
  const last = dates.at(-1);
  const values = $derived(def.kind === 'choice' ? choiceValues(def, rows, app.rowContext) : []);
  const offered = $derived.by(() => {
    if (f.kind !== 'choice') return [];
    const chosen = f.values;
    const words = query.toLocaleLowerCase('de-DE').split(/[\s·]+/).filter(Boolean);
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

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="filter-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={close}><Icon name="close" /></button>
    <h1 id="filter-title">Filter · {def.label}</h1>
  </header>
  <div class="content">
    <section class="box">
      {#if f.kind === 'text'}
        <label class="field">
          <span>Enthält</span>
          <input bind:this={textInput} bind:value={f.text} oninput={apply} autocomplete="off" placeholder="alle" onkeydown={(e) => e.key === 'Enter' && close()} />
        </label>
      {:else if f.kind === 'amount'}
        <div class="btns" role="radiogroup" aria-label="Vorzeichen">
          {#each [['all', 'Alle'], ['pos', 'Positiv'], ['neg', 'Negativ']] as [v, label] (v)}
            <button
              class="btn"
              class:filled={f.sign === v}
              role="radio"
              aria-checked={f.sign === v}
              onclick={() => {
                if (f.kind === 'amount') f.sign = v as 'all' | 'pos' | 'neg';
                apply();
              }}>{label}</button
            >
          {/each}
        </div>
        <div class="pair">
          <label class="field"><span>Betrag ab in €</span><input class="num" inputmode="decimal" bind:value={minText} oninput={setAmount} aria-invalid={badMin} placeholder="0,00" autocomplete="off" /></label>
          <label class="field"><span>Betrag bis in €</span><input class="num" inputmode="decimal" bind:value={maxText} oninput={setAmount} aria-invalid={badMax} placeholder="unbegrenzt" autocomplete="off" /></label>
        </div>
        <p class="problem" role="status">{badMin || badMax ? 'Kein Betrag, wird nicht angewendet.' : ''}</p>
      {:else if f.kind === 'date'}
        <div class="pair">
          <DateField label="Ab" value={f.from ?? ''} {first} {last} onchange={(v) => { if (f.kind === 'date') f.from = v || null; apply(); }} />
          <DateField label="Bis" value={f.to ?? ''} {first} {last} onchange={(v) => { if (f.kind === 'date') f.to = v || null; apply(); }} />
        </div>
      {:else}
        {#each f.values as v (v)}
          <div class="vchip" data-testid="value-chip">
            <span class="grow">{v}</span>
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
          <button
            class="chip"
            class:selected={f.kind === 'choice' && f.none}
            aria-pressed={f.kind === 'choice' && f.none}
            onclick={() => {
              if (f.kind === 'choice') f.none = !f.none;
              apply();
            }}>Ohne</button
          >
        </div>
        <ul class="list" aria-label="Werte">
          {#each offered as v (v)}
            <li><button class="item" onclick={() => add(v)}>{v}</button></li>
          {:else}
            <li class="muted empty">Nichts passt.</li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
  <DialogFooter>
    <button class="btn" disabled={!isActive(app.filtersOf(list)[key])} onclick={() => (app.setListFilter(list, key, null), close())}><Icon name="delete" />Filter entfernen</button>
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
    padding: 0 16px 16px;
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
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
  .chip.selected {
    background: var(--md-primary);
    color: var(--md-on-primary);
    border-color: transparent;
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
