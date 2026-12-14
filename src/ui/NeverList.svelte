<script lang="ts">
  import { KEY } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import CondText from './CondText.svelte';
  import SelectAll from './SelectAll.svelte';
  import type { App } from '../lib/app.svelte';
  import { whenLabel } from '../lib/rules/chips';
  import { longpress } from '../lib/longpress';
  import { explorerSelect, listKey, markRange, modsOf, type Mods } from '../lib/range';
  import { NEVER_ROW, rememberRow } from '../lib/keys';
  import { neverGroupItems, neverMatches, neverSuggestItems } from '../lib/never';
  import { reserve } from '../lib/selbar';
  /**
   * "Nie gruppieren" and "Nie vorschlagen", each its own page under Einstellungen, built the same (Vincent, 2026-12-11:
   * "Ja, beide gleich gebaut"; "Wie Regeln"): a search, then one row per Kriterium with the trash icon on its right. A
   * tap marks, a long press marks a range (lib/range.ts); on the PC the mouse and the keys select like in every list, like
   * a file explorer (Vincent, 2026-12-13). "Löschen" in the bar deletes the marked ones; the trash icon its own row, also
   * while others are marked; every delete is one step for "Rückgängig". On wide windows the list stays narrow, so the trash
   * stands next to its Kriterium (Vincent, 2026-12-11: "Seite, Liste schmal").
   */
  let { app, kind }: { app: App; kind: 'group' | 'suggest' } = $props();

  const items = $derived(kind === 'group' ? neverGroupItems(app.groupIgnored) : neverSuggestItems(app.exclusions));
  let query = $state('');
  const shown = $derived(items.filter((it) => neverMatches(it, query)));
  const ids = $derived(shown.map((it) => it.key));
  const sel = $derived(app.selection);
  const setSel = (next: Set<string> | null) => (app.selection = next);
  const remove = (keys: Iterable<string>) => (kind === 'group' ? app.unignoreGroups(keys) : app.deleteExclusions(keys));

  // What the search hides leaves the selection, so "Löschen" never touches an entry that isn't shown (as in Regeln).
  $effect(() => {
    const on = new Set(ids);
    const cur = app.selection;
    if (cur && [...cur].some((id) => !on.has(id))) {
      const rest = [...cur].filter((id) => on.has(id));
      app.selection = rest.length ? new Set(rest) : null;
    }
  });

  // The anchor of a range, as in every list: the row tapped last; it goes with the selection.
  let anchor: string | null = null;
  $effect(() => {
    if (!sel?.size) anchor = null;
  });
  function toggle(id: string) {
    anchor = id;
    const next = new Set(sel ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSel(next.size ? next : null);
  }
  function range(id: string) {
    setSel(markRange(ids, sel, anchor, id));
    anchor = id;
  }
  // The PC: like a file explorer, the same as every list (lib/range.ts).
  function pick(id: string, mods: Mods, from: string | null = anchor) {
    const next = explorerSelect(ids, sel, from, id, mods);
    setSel(next.sel);
    anchor = next.sel ? next.anchor : null;
  }
  let pointer = '';
  const click = (e: MouseEvent, id: string) => (pointer === 'mouse' ? pick(id, modsOf(e)) : toggle(id));
  let listEl = $state<HTMLElement>();
  function rowKey(e: KeyboardEvent, id: string) {
    const rows = [...(listEl?.querySelectorAll<HTMLElement>(NEVER_ROW) ?? [])];
    const k = listKey(e, rows.indexOf(e.currentTarget as HTMLElement), rows.length);
    if (!k || k.kind === 'open') return; // an entry has nothing to open
    e.preventDefault();
    if (k.kind === 'select') {
      if (!e.repeat) pick(id, k.mods, anchor ?? id);
    } else {
      const to = rows[k.to]!;
      if (k.mods) pick(to.dataset.key!, k.mods, anchor ?? id);
      to.focus();
    }
  }
  /** The trash icon deletes its own entry, also while others are marked; it leaves the selection. */
  function drop(id: string) {
    if (sel?.has(id)) {
      const next = new Set(sel);
      next.delete(id);
      setSel(next.size ? next : null);
    }
    remove([id]);
  }
</script>

<section class="box">
  <label class="field search narrow">
    <span>Suche</span>
    <input type="search" data-search bind:value={query} autocomplete="off" placeholder="Text" />
  </label>
</section>

<section class="box list" class:fill={items.length > 0} aria-label={kind === 'group' ? 'Nie gruppieren' : 'Nie vorschlagen'} data-list>
  {#if !items.length}
    <p class="muted">Keine Einträge.</p>
  {:else}
    <div class="listhead narrow">
      <SelectAll {ids} {sel} {setSel} />
      <!-- On the right, so nothing moves when "Alle" turns into "3 ausgewählt" (Vincent, 2026-12-07). -->
      <span class="right">
        {#if shown.length !== items.length}<span class="muted num" data-testid="never-shown">{shown.length} von {items.length}</span>{/if}
      </span>
    </div>
    <div class="table narrow">
      <div class="row head" role="row">
        <div class="cells"><span class="th" role="columnheader">Kriterium</span></div>
        <span class="ends"></span>
      </div>
      <ul bind:this={listEl}>
        {#each shown as it (it.key)}
          <li data-testid="never" data-key={it.key}>
            <div class="row">
              <button
                class="cells entry"
                class:selected={sel?.has(it.key)}
                data-key={it.key}
                use:longpress={() => range(it.key)}
                onpointerdown={(e) => (pointer = e.pointerType)}
                onclick={(e) => click(e, it.key)}
                onkeydown={(e) => rowKey(e, it.key)}
                onkeyup={(e) => e.key === ' ' && e.preventDefault()}
                onfocus={(e) => rememberRow(e.currentTarget)}
                aria-pressed={!!sel?.has(it.key)}
                aria-label={whenLabel(it.when)}
              >
                <span class="td"><CondText when={it.when} /></span>
              </button>
              <span class="ends">
                <button class="icon-btn" aria-label="Löschen: {whenLabel(it.when)}" title="Löschen" disabled={app.busy} onclick={() => drop(it.key)}><Icon name="delete" /></button>
              </span>
            </div>
          </li>
        {/each}
      </ul>
    </div>
    {#if !shown.length}<p class="muted">Kein Eintrag passt.</p>{/if}
  {/if}
</section>

{#if sel}
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl" use:reserve>
    <button aria-keyshortcuts={KEY.delete} disabled={app.busy} onclick={() => remove([...sel])}><Icon name="delete" /><span><Mn text="Löschen" k={KEY.delete} /></span></button>
  </div>
{/if}

<style>
  p {
    margin: 0;
  }
  /* On wide windows the list stays narrow, so a Kriterium and its trash stay together (Vincent, 2026-12-11). */
  .narrow {
    max-width: var(--list-w);
  }
  .list {
    padding: 8px 0;
  }
  .list > p {
    padding: 8px 16px;
  }
  /* The head and rows as in the rule table (RuleTable.svelte). */
  .listhead {
    display: flex;
    align-items: center;
    gap: 4px 8px;
    min-height: 48px;
    padding: 0 8px 0 16px;
  }
  .listhead {
    flex: none;
  }
  /* The PC: the rest of the box, the rows scrolling under the head row, which stays (as in Regeln, Vincent, 2026-12-11). */
  @media (min-width: 600px) and (min-height: 480px) {
    .fill .table {
      flex: 1 1 auto;
      min-height: 0;
      overflow: auto;
      scrollbar-color: var(--md-outline) transparent;
    }
    .fill .row.head {
      position: sticky;
      top: 0;
      z-index: 3;
      background: var(--list-bg);
    }
  }
  .right {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    white-space: nowrap;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li + li {
    border-top: 1px solid var(--md-outline-variant);
  }
  /* No gap (the global .row has one): a marked row is coloured without a break up to its trash. */
  .row {
    display: flex;
    align-items: stretch;
    gap: 0;
  }
  .row.head {
    border-bottom: 1px solid var(--md-outline-variant);
    color: var(--md-on-surface-variant);
    font: var(--md-label-large);
  }
  .cells {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    padding: 0 8px 0 16px;
  }
  .head .cells {
    min-height: var(--md-touch);
  }
  .entry {
    min-height: 56px;
    padding-top: 8px;
    padding-bottom: 8px;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .entry:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: -2px;
  }
  /* Selected: colour only, like every list (Vincent, 2026-12-07); coloured to its end, the trash included. */
  .entry.selected {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    box-shadow: inset 4px 0 0 var(--md-primary);
  }
  .row:has(.entry.selected) .ends {
    background: var(--md-secondary-container);
  }
  .td {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .ends {
    flex: none;
    width: 56px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  /* The selection's bar, as in Regeln: over the content in its reserved place, nothing moves. */
  .actions {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 3;
    display: flex;
    justify-content: center;
    padding: 12px 0 calc(16px + env(safe-area-inset-bottom));
    background: var(--md-surface-container);
  }
  .actions button {
    flex: 0 1 120px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    border: none;
    background: transparent;
    font: var(--md-label-large);
    min-height: 56px;
    cursor: pointer;
  }
  .actions button:disabled {
    opacity: 0.38;
  }
  .actions :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
</style>
