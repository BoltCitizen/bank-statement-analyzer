<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import type { CompiledRule } from '../lib/rules/apply';
  import type { Aspect } from '../lib/rules/cleanup';
  import { whenLabel } from '../lib/rules/chips';
  import { formatDate } from '../lib/format';
  import { WIDE_QUERY } from '../lib/table';
  import { ruleGrid, ruleRow, shownRuleColumns, viewSections, type RuleKey, type RuleRow, type RuleGroup, type RuleSection } from '../lib/ruletable';
  import CondText from './CondText.svelte';
  import CategoryName from './CategoryName.svelte';
  import SelectAll from './SelectAll.svelte';
  import HeadButton from './HeadButton.svelte';
  import FilterChips from './FilterChips.svelte';
  import { longpress } from '../lib/longpress';
  import { explorerSelect, listKey, markRange, modsOf, type Mods } from '../lib/range';
  import { RULE_ROW, rememberRow } from '../lib/keys';
  import { lockedNodes } from '../lib/catsearch';
  import { categoryKey } from '../lib/names';
  import type { Snippet } from 'svelte';
  import { Reorder } from './reorder.svelte';
  /**
   * The one table of rules (Vincent, 2026-12-09: "Überall dieselbe Regeltabelle"): in Regeln, in the selection's list
   * "Regel" and in "Bereinigen". A column for every part of a rule (Nr., Name, Bedingung, Kategorie, Kommentar,
   * Nachverfolgen, Angelegt), chosen and ordered under "Tabelle"; at the end of each row a button with the number of
   * transactions the rule decides opens them on their own screen (Vincent, 2026-12-09), and the trash icon; both stay
   * usable while rules are selected and act on their own row. Every head, "Umsätze" over those buttons too, sorts and
   * filters like in the transaction lists (Vincent, 2026-12-29: HeadButton, FilterChips), only the view. A tap opens the rule in the editor; a long press or "Alle"
   * selects (Material), then a tap toggles and a long press marks every rule from the one tapped last to the pressed one
   * (lib/range.ts). On the PC the mouse and the keys select like in every transaction list (Vincent, 2026-12-13: "Ganz
   * wie die Umsatzlisten"): a click selects only that rule, Ctrl+click takes one in or out, Shift+click the range; a
   * double click or Enter opens it in the editor. In Regeln, in the mode
   * "Reihenfolge", a grip on the left sorts (reorder.svelte.ts). "Bereinigen" shows sections of groups: the rules of a
   * group stand under each other, what differs on a filled background; where only the first one is the found rule, a line over the others says
   * what they do to it (`RuleSection.by`).
   */
  let {
    app,
    rules = [],
    sections,
    sel,
    setSel,
    ondelete,
    sortable = false,
    total,
    tools,
    testid = 'rule',
    list = testid,
    scroll = true,
  }: {
    app: App;
    /** A plain list of rules (Regeln, the list "Regel"). */
    rules?: CompiledRule[];
    /** Or sections of groups ("Bereinigen"). */
    sections?: RuleSection[];
    sel: Set<string> | null;
    setSel: (next: Set<string> | null) => void;
    /** The trash icon of one rule. */
    ondelete: (rule: string) => void;
    /** The mode "Reihenfolge": the grip to drag a rule to another place (Regeln only: the whole order is there). */
    sortable?: boolean;
    /** Rules before the list's search and filter: "x von y" when fewer are shown. */
    total?: number;
    /** The list's chips in the head row, after "Alle". */
    tools?: Snippet;
    testid?: string;
    /** Names the list: the key of its filters (app.ruleFilters). */
    list?: string;
    /**
     * On the PC the rows scroll inside the table, under its head row, which stays (Vincent, 2026-12-11; the box has
     * `fill`). false: as long as its rows, for a box that holds more (Bereinigen).
     */
    scroll?: boolean;
  } = $props();

  // The number at the end of a row: what the rule decides; a proposal decides nothing yet, so what its condition matches.
  const countOf = (id: string, s: RuleSection) => s.suggestions?.get(id)?.matches.length ?? app.ruleCounts.get(id) ?? 0;
  const all = $derived<RuleSection[]>(sections ?? [{ key: '', title: '', groups: rules.map((r) => ({ rules: [r] })) }]);
  // A rule as sorting and filters see it. Only the view: the rules keep the order they apply in (Vincent, 2026-12-29).
  const rowOf = (r: CompiledRule, s: RuleSection): RuleRow => ruleRow(r, app.ruleNumbers.get(r.entry.rule), app.ruleCreated.get(r.entry.rule), countOf(r.entry.rule, s));
  // Each rule once, also when "Bereinigen" shows it in several findings: the filters' value lists count rules.
  const rows = $derived([...new Map(all.flatMap((s) => s.groups.flatMap((g) => g.rules.map((r) => [r.entry.rule, rowOf(r, s)] as const)))).values()]);
  const source = $derived({ list, rows: [], rules: rows });
  // "Reihenfolge" needs the rules' order, so it ends the sorting.
  $effect(() => {
    if (sortable) app.ruleSort = [];
  });
  const shown = $derived(viewSections(all, sortable ? [] : app.ruleSort, app.ruleFilters[list] ?? {}, rowOf));
  const ids = $derived([...new Set(shown.flatMap((s) => s.groups.flatMap((g) => g.rules.map((r) => r.entry.rule))))]);
  // What the search or a filter hides leaves the selection, so an action never touches a rule that isn't shown.
  $effect(() => {
    if (!sel?.size) return;
    const rest = ids.filter((id) => sel.has(id));
    if (rest.length < sel.size) setSel(rest.length ? new Set(rest) : null);
  });
  // A cell's menu "Filtern nach …" on a right-click, as in the transaction lists (Vincent, 2026-12-17; mouse only).
  function cellMenu(e: MouseEvent, id: string) {
    const kind = (e as PointerEvent).pointerType || pointer;
    e.preventDefault();
    if (kind && kind !== 'mouse') return;
    const el = e.target instanceof Element ? e.target : null;
    const key = (el?.closest('[data-testid="rule-count"]') ? 'count' : el?.closest<HTMLElement>('[data-col]')?.dataset.col) as RuleKey | undefined;
    if (key) app.openFieldMenu({ x: e.clientX, y: e.clientY, key, tx: id, list: source });
  }
  const count = $derived(ids.length);

  // Columns are kept per window size, like the transactions' (Vincent, 2026-12-07).
  const wideQuery = window.matchMedia(WIDE_QUERY);
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const on = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });
  const cols = $derived(shownRuleColumns(app.tableView, !wide));
  const grid = $derived(ruleGrid(cols));

  let listEl = $state<HTMLElement>();
  const reorder = new Reorder(
    () => listEl,
    (ids, target, where) => app.moveRulesTo(ids, target, where),
  );
  // The dropped row stays where it was let go until the rules come in their new order; then the offsets go.
  $effect.pre(() => {
    void shown;
    reorder.settle();
  });
  /** The rows that go along when one is moved: the selection, if the row is in it. */
  const moving = (id: string) => (sel?.has(id) ? new Set(sel) : new Set([id]));

  // The anchor of a range, as in every list: the rule tapped or clicked last (without Shift); it goes with the selection.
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
  const open = (id: string) => {
    const proposal = shown.find((s) => s.suggestions?.has(id))?.suggestions?.get(id);
    if (proposal) app.openSuggestion(proposal);
    else app.editingRule = id;
  };
  function tap(id: string) {
    if (sel) toggle(id);
    else open(id);
  }
  // The PC: like a file explorer, the same as the transaction lists (lib/range.ts).
  function pick(id: string, mods: Mods, from: string | null = anchor) {
    const next = explorerSelect(ids, sel, from, id, mods);
    setSel(next.sel);
    anchor = next.sel ? next.anchor : null;
  }
  /** The trash icon deletes its own rule, also while others are selected; it leaves the selection. */
  function drop(id: string) {
    if (sel?.has(id)) {
      const next = new Set(sel);
      next.delete(id);
      setSel(next.size ? next : null);
    }
    ondelete(id);
  }
  let pointer = '';
  const click = (e: MouseEvent, id: string) => (pointer === 'mouse' ? pick(id, modsOf(e)) : tap(id));
  const rowsOf = () => [...(listEl?.querySelectorAll<HTMLElement>(RULE_ROW) ?? [])];
  // The keys go by the rows as shown ("Bereinigen" may show a rule in more than one group).
  function rowKey(e: KeyboardEvent, id: string) {
    const rows = rowsOf();
    const k = listKey(e, rows.indexOf(e.currentTarget as HTMLElement), rows.length);
    if (!k) return;
    e.preventDefault();
    if (k.kind === 'open') {
      if (!e.repeat) open(id);
    } else if (k.kind === 'select') {
      if (!e.repeat) pick(id, k.mods, anchor ?? id);
    } else {
      const to = rows[k.to]!;
      if (k.mods) pick(to.dataset.rule!, k.mods, anchor ?? id);
      to.focus();
    }
  }
  // Wider than the window (the phone): the table scrolls sideways under the count and trash, which a line sets apart.
  let scrollW = $state(0);
  let tableW = $state(0);
  // A rule leading to a category with sub-categories (other than Vorgänge) is marked, as no rule may choose one now; it
  // stays as it is (Vincent, 2026-12-10: "Regel mit Knoten wird in der Regelliste hervorgehoben, auch beim Bereinigen").
  const locked = $derived(lockedNodes(app.categoryNumbers.keys(), (p) => !!app.vorgangState(p)));
  const ariaSort = (key: RuleKey) => (app.ruleSort[0]?.key === key ? (app.ruleSort[0].desc ? 'descending' : 'ascending') : undefined);
  const marked = (g: RuleGroup, id: string, a: Aspect | undefined) => !!a && !!g.marks?.get(id)?.has(a) && a !== 'when';
</script>

{#snippet howmany()}
  {#if count !== (total ?? rows.length)}<span class="muted num count-of" data-testid="rules-shown">{count} von {total ?? rows.length}</span>{/if}
{/snippet}

<div class="listhead" class:phone={!wide}>
  <!-- The phone: the count small under "Alle", which keeps the width of "999 ausgewählt", as in the transaction lists. -->
  <span class="lead">
    <SelectAll {ids} {sel} {setSel} />
    {#if !wide}{@render howmany()}{/if}
  </span>
  <!-- On the right, so nothing moves when "Alle" turns into "3 ausgewählt" (Vincent, 2026-12-07). -->
  <span class="right">
    {#if wide}
      <span class="filters"><FilterChips {app} {source} {wide} /></span>
      {@render howmany()}
    {/if}
    {#if tools || !wide}<span class="chips">{#if !wide}<FilterChips {app} {source} {wide} />{/if}{@render tools?.()}</span>{/if}
    <button class="icon-btn" aria-label="Tabelle" title="Spalten und Sortierung" onclick={() => (app.tableOpen = source)}><Icon name="columns" /></button>
  </span>
</div>
<div class="scroll" class:fixed={wide && scroll} class:overflow={tableW > scrollW + 1} bind:clientWidth={scrollW}>
  <div class="table" bind:clientWidth={tableW} style:min-width="calc({grid.minRem}rem + {sortable ? 48 : 0}px + 152px)" style:--cols={grid.template}>
    <div class="row head" role="row">
      {#if sortable}<span class="gripcell"></span>{/if}
      <div class="cells">
        {#each cols as c (c.key)}<span class="th" role="columnheader" aria-sort={ariaSort(c.key)} data-testid="rth-{c.key}"><HeadButton {app} {source} key={c.key} {wide} disabled={sortable} /></span>{/each}
      </div>
      <!-- The head of the count buttons (Vincent, 2026-12-29). -->
      <span class="ends" role="columnheader" aria-sort={ariaSort('count')} data-testid="rth-count"><span class="counthead"><HeadButton {app} {source} key="count" {wide} disabled={sortable} /></span></span>
    </div>
    <ul bind:this={listEl} class:dragging={!!reorder.dragging} class:dropping={reorder.dropping}>
      {#each shown as s (s.key)}
        {#if s.title}
          <li class="section" data-testid="cleanup-section" data-check={s.key}>
            <h3>{s.title} · <span class="num">{s.groups.length}</span></h3>
          </li>
        {/if}
        {#each s.groups as g, gi (gi)}
          {#each g.rules as r, ri (r.entry.rule)}
            {@const id = r.entry.rule}
            {@const proposal = s.suggestions?.get(id)}
            {@const txs = countOf(id, s)}
            {#if s.by && ri === 1}
              <!-- Only the rule above is the found one (Vincent, 2026-12-29); those below stay. -->
              <li class="by" data-testid="cleanup-by"><span>{s.by}</span></li>
            {/if}
            <li
              data-testid={testid}
              data-key={id}
              class:group-start={!!s.title && ri === 0}
              class:in-group={!!s.title && g.rules.length > 1}
              class:lifted={reorder.dragging === id}
              style:transform={reorder.shift(id) ? `translateY(${reorder.shift(id)}px)` : null}
            >
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div class="row" onpointerdown={(e) => (pointer = e.pointerType)} oncontextmenu={(e) => cellMenu(e, id)}>
                {#if sortable}
                  <button
                    class="icon-btn grip"
                    data-grip
                    aria-label="Verschieben: {app.ruleNames.get(id) ?? whenLabel(r.entry.when)}"
                    title="Ziehen, oder ↑/↓"
                    disabled={app.busy}
                    onpointerdown={(e) => reorder.start(e, id, moving(id))}
                    onkeydown={(e) => reorder.key(e, id, moving(id))}
                    oncontextmenu={(e) => e.preventDefault()}><Icon name="drag" /></button
                  >
                {/if}
                <button
                  class="cells rule"
                  class:selected={sel?.has(id)}
                  data-rule={id}
                  use:longpress={() => range(id)}
                  onclick={(e) => click(e, id)}
                  ondblclick={() => pointer === 'mouse' && open(id)}
                  onkeydown={(e) => rowKey(e, id)}
                  onkeyup={(e) => e.key === ' ' && e.preventDefault()}
                  onfocus={(e) => rememberRow(e.currentTarget)}
                  aria-pressed={sel ? sel.has(id) : undefined}
                  aria-label={proposal ? `Neue Regel: ${r.entry.comment || whenLabel(r.entry.when)}` : `Regel ${app.ruleNumbers.get(id) ?? ''}: ${app.ruleNames.get(id) ?? whenLabel(r.entry.when)}`}
                >
                  {#each cols as c (c.key)}
                    <span class="td" class:diff={marked(g, id, c.aspect)} data-col={c.key}>
                      {#if c.key === 'nr'}
                        <span class="num nr" data-testid="rule-nr">{app.ruleNumbers.get(id) ?? ''}</span>
                        <!-- Seen without scrolling sideways to the Kategorie (the phone). -->
                        {#if locked.has(categoryKey(r.entry.category))}<span class="error" role="img" aria-label="Kategorie hat Unterkategorien" title="Kategorie hat Unterkategorien" data-testid="rule-node-mark">⚠</span>{/if}
                      {:else if c.key === 'name'}
                        {r.entry.comment}
                      {:else if c.key === 'when'}
                        {#if r.error}<span class="error">⚠ {whenLabel(r.entry.when)}</span><span class="small error">{r.error}</span>{:else}<CondText when={r.entry.when} marks={g.parts?.get(id)} />{/if}
                      {:else if c.key === 'category'}
                        {#if locked.has(categoryKey(r.entry.category))}<span class="error" data-testid="rule-node">⚠ <CategoryName {app} path={r.entry.category} /></span><span class="small error">hat Unterkategorien</span>{:else if r.entry.category}<CategoryName {app} path={r.entry.category} />{:else}<span class="muted">Ohne Kategorie</span>{/if}
                      {:else if c.key === 'note'}
                        {r.entry.note ?? ''}
                      {:else if c.key === 'followUp'}
                        {r.entry.followUp ?? ''}
                      {:else if c.key === 'created'}
                        <span class="num">{app.ruleCreated.get(id) ? formatDate(app.ruleCreated.get(id)!.slice(0, 10)) : ''}</span>
                      {/if}
                    </span>
                  {/each}
                </button>
                <span class="ends">
                  <!-- Its transactions on their own screen (Vincent, 2026-12-09: "Knopf mit Anzahl in jeder Zeile"); the back arrow returns here. -->
                  {#if proposal}
                    <!-- A proposal decides nothing yet: the count is what its condition matches (Vincent, 2026-12-10). -->
                    <button class="btn count" data-testid="rule-count" aria-label="Umsätze der neuen Regel: {txs}" title="Umsätze ansehen" onclick={() => (app.ruleTxOpen = proposal)}
                      ><Icon name="list" /><span class="num">{txs}</span></button
                    >
                  {:else}
                    <button class="btn count" data-testid="rule-count" aria-label="Umsätze von Regel {app.ruleNumbers.get(id) ?? ''}: {txs}" title="Umsätze ansehen" onclick={() => (app.ruleTxOpen = id)}
                      ><Icon name="list" /><span class="num">{txs}</span></button
                    >
                  {/if}
                  <!-- While sorting the grip takes the trash icon's room, so the rows keep their width and their text its lines.
                       A proposal has nothing to delete. -->
                  {#if !sortable && !proposal}
                    <button class="icon-btn" aria-label="Regel löschen: {whenLabel(r.entry.when)}" title="Regel löschen" disabled={app.busy} onclick={() => drop(id)}><Icon name="delete" /></button>
                  {:else}
                    <span class="spacer"></span>
                  {/if}
                </span>
              </div>
            </li>
          {/each}
        {/each}
      {/each}
      {#if !count && rows.length}<li class="muted none">Keine Regel passt zu den Filtern.</li>{/if}
    </ul>
  </div>
</div>

<style>
  .small {
    font-size: var(--text-secondary);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li + li {
    border-top: 1px solid var(--md-outline-variant);
  }
  /* "Bereinigen": a section's head, and a gap of colour between groups; the rules of a group stand close together. */
  li.section {
    border-top: none;
    padding: 24px 16px 8px;
  }
  li.section h3 {
    margin: 0;
    font: var(--md-title-medium);
  }
  li.group-start {
    border-top: 2px solid var(--md-outline);
  }
  li.section + li.group-start {
    border-top: 1px solid var(--md-outline);
  }
  li.in-group:not(.group-start) {
    border-top-style: dashed;
  }
  /* What the rules below do to the found one above; in view also when the table is swiped sideways. */
  li.by {
    border-top-style: dashed;
    padding: 8px 16px 0;
    font: var(--md-label-large);
    color: var(--md-on-surface-variant);
  }
  li.by > span {
    position: sticky;
    left: 16px;
  }
  li.by + li {
    border-top-width: 0;
  }
  .scroll {
    overflow-x: auto;
  }
  /* The PC: the rest of the box, the rows scrolling under the head row (as TxTable). */
  .scroll.fixed {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    scrollbar-color: var(--md-outline) transparent;
  }
  .scroll.fixed .row.head {
    position: sticky;
    top: 0;
    z-index: 3;
    background: var(--list-bg);
  }
  .listhead {
    flex: none;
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
    display: grid;
    grid-template-columns: var(--cols);
    gap: 0 1rem;
    align-items: start;
    padding: 0 8px 0 16px;
  }
  .head .cells {
    align-items: center;
    min-height: var(--md-touch);
  }
  .th {
    min-width: 0;
  }
  .rule {
    min-height: 56px;
    padding-top: 8px;
    padding-bottom: 8px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .rule:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: -2px;
  }
  /* Selected: colour only, like every list (Vincent, 2026-12-07). */
  .rule.selected {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    box-shadow: inset 4px 0 0 var(--md-primary);
  }
  .td {
    min-width: 0;
    overflow-wrap: anywhere;
    display: flex;
    flex-direction: column;
    align-self: stretch;
    justify-content: center;
  }
  /* What differs within a group of "Bereinigen" (Vincent, 2026-12-09: "mit den Unterschieden kenntlich"). */
  .td.diff {
    background: var(--diff-bg);
    color: var(--md-on-surface);
    box-shadow: var(--diff-ring);
    border-radius: var(--md-shape-field);
    padding: 2px 6px;
    margin: -2px -6px;
  }
  .nr {
    color: var(--md-on-surface-variant);
  }
  .error {
    color: var(--md-error);
  }
  /* The count button and the trash stay at the right edge while the table scrolls sideways on the phone. */
  .ends {
    flex: none;
    width: 136px;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    padding-right: 8px;
    position: sticky;
    right: 0;
    background: var(--md-surface-container-low);
  }
  /* A selected row is coloured to its end, the sticky buttons included. */
  .row:has(.rule.selected) .ends {
    background: var(--md-secondary-container);
  }
  .overflow .ends {
    border-left: 1px solid var(--md-outline-variant);
  }
  /* "Umsätze" stands over the count buttons' left edge. */
  .counthead {
    margin-right: auto;
    padding-left: 12px;
  }
  .none {
    padding: 16px;
  }
  .spacer {
    width: 40px;
    flex: none;
  }
  .count {
    align-self: center;
    min-width: 72px;
    padding: 0 12px;
    gap: 6px;
  }
  .count :global(svg) {
    width: 18px;
    height: 18px;
    fill: currentColor;
    flex: none;
  }
  .ends > .icon-btn {
    flex: none;
  }
  /* While dragging the others move aside (App-Präferenzen); not while the list takes its new order. */
  .dragging li:not(.lifted) {
    transition: transform 150ms ease;
  }
  .dropping li {
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .dragging li:not(.lifted) {
      transition: none;
    }
  }
  li.lifted {
    position: relative;
    z-index: 2;
    background: var(--md-surface-container-high);
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.3);
  }
  /* The grip takes the finger at once (no scrolling), and no menu on a long press; left of the number. */
  .grip,
  .gripcell {
    flex: none;
    width: 40px;
    margin-left: 8px;
  }
  .grip {
    align-self: center;
    touch-action: none;
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .dragging .grip {
    cursor: grabbing;
  }
  .right {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    min-width: 0;
    white-space: nowrap;
  }
  /* The active filters stay in one row: what doesn't fit scrolls sideways, as in the transaction lists. */
  .filters {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 8px;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .filters > :global(.chip) {
    flex: none;
    white-space: nowrap;
  }
  /* "Alle" and the count at the head of the list (Vincent, 2026-12-07: no bar on top, nothing moves). */
  /* One row like every list's head (nothing stacks); the chips wrap among themselves on a narrow window. */
  .chips {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 4px 8px;
    min-width: 0;
    white-space: normal;
  }
  .listhead {
    display: flex;
    align-items: center;
    gap: 4px 8px;
    min-height: 48px;
    padding: 0 8px 0 16px;
  }
  .lead {
    display: contents;
  }
  .phone {
    padding-left: 12px;
  }
  .phone .lead {
    display: grid;
    grid-template-rows: 22px 16px;
    align-content: center;
    flex: none;
    width: 8.25rem;
    min-height: var(--md-touch);
  }
  .phone .lead > :global(.all) {
    min-height: 22px;
  }
  .phone .count-of {
    grid-row: 2;
    margin-left: 28px;
    font: var(--md-label-medium);
  }
</style>
