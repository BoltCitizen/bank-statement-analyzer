<script lang="ts">
  import Icon from './Icon.svelte';
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { MEASURES, SHARE_LABELS, computeStats, measureValue, period, shares, type Measure, type HideVorgaenge, type StatRow } from '../lib/stats';
  import { VORGANG_SHOWS, hiddenLevel, type VorgangShow } from '../lib/vorgang';
  import { monthLabel } from '../lib/cpi';
  import { PeriodView, loadStatsView, saveStatsView } from '../lib/periodview.svelte';
  import { statsSheet } from '../lib/export';
  import ExportButtons from './ExportButtons.svelte';
  import SelectionBar from './SelectionBar.svelte';
  import StatCategory from './StatCategory.svelte';
  import PeriodPanes from './PeriodPanes.svelte';
  import PillSelect from './PillSelect.svelte';
  import SortToggle from './SortToggle.svelte';
  import CategoryName from './CategoryName.svelte';
  import { formatCents, formatPercent } from '../lib/format';
  import { TreeReorder, type TreeRow } from './reorder.svelte';
  import { levelOf } from '../lib/categorynumbers';
  import { byParentThenName } from '../lib/catsearch';
  import { CATEGORY_SEP, fromLegacy, joinCategory } from '../lib/names';
  let { app }: { app: App } = $props();

  const saved = loadStatsView() as { expanded?: string[]; sep?: string; measure?: Measure; vorgaenge?: string; onlyVorgaenge?: boolean; leaves?: boolean };
  // The Zeitraum and Nominal/Real, shared with Diagramme.
  const view = new PeriodView(untrack(() => app));
  const p = $derived(view.p);
  const bookings = $derived(view.bookings);
  const real = $derived(view.real);
  const ref = $derived(view.ref);
  const deflate = $derived(view.deflate);

  /** Categories whose sub-categories are shown. */
  // Stored before 2026-12-16 (no sep): paths with "·" between the levels.
  let expanded = $state<Set<string>>(new Set((saved.expanded ?? []).map((p) => (saved.sep ? p : fromLegacy(p)))));
  // What the list shows per category (Vincent, 2026-12-08): Gesamt, or per year, month, week or day.
  let measure = $state<Measure>(MEASURES.some(([m]) => m === saved.measure) ? saved.measure! : 'total');
  // "Vorgänge" (Vincent, 2026-12-08): which Vorgänge stand on their own in the tree; the others count into their
  // Oberkategorie (by default the closed ones). The export follows it. "Nur Vorgänge" lists just the shown ones, flat,
  // with their whole path: what is still open, at a glance.
  let vorgangShow = $state<VorgangShow>(VORGANG_SHOWS.find(([v]) => v === saved.vorgaenge)?.[0] ?? 'open');
  let onlyVorgaenge = $state(!!saved.onlyVorgaenge);
  // "Nur unterste Ebene" (Vincent, 2026-12-11): the export holds only the leaves, whatever is open; the view stays.
  let leaves = $state(!!saved.leaves);
  $effect(() => saveStatsView({ sep: '›', expanded: [...expanded], measure, vorgaenge: vorgangShow, onlyVorgaenge, leaves }));

  const hide = $derived<HideVorgaenge | undefined>(
    vorgangShow === 'all' ? undefined : { level: (c) => hiddenLevel(c, app.vorgaenge, vorgangShow), kind: vorgangShow === 'none' ? 'both' : vorgangShow === 'open' ? 'closed' : 'open' },
  );
  const stats = $derived(computeStats(app.transactions, app.effective, p, undefined, deflate, app.categoryNumbers, hide));
  // "Verschieben" (Vincent, 2026-12-08): the whole tree is open and every category has its grip on the left, where the
  // arrow to open it stands otherwise; the sums stay. Without the mode, no grips.
  const sorting = $derived(app.sorting === 'categories');
  const isOpen = (r: StatRow) => r.children.length > 0 && (sorting || expanded.has(r.path));
  // "Nur Vorgänge": the Vorgänge the tree shows, flat, sorted by Oberkategorie, then by Name (Vincent, 2026-12-29),
  // not while "Verschieben" shows the whole tree.
  const flat = $derived(onlyVorgaenge && vorgangShow !== 'none' && !sorting && app.vorgaenge.size > 0);
  // All bookings, whatever the Zeitraum (Vincent, 2026-12-12: refunds after the Zeitraum's end were missing from a
  // Vorgang): a category's screen lists them all and shows the Zeitraum beside them; "Nur Vorgänge" shows whole Vorgänge
  // (his choice A: what is still open). The tree keeps the Zeitraum, so its categories add up to the totals above.
  const whole = $derived(
    p.kind === 'all' || !(flat || app.statOpen) ? stats : computeStats(app.transactions, app.effective, period('all', ''), undefined, deflate, app.categoryNumbers, hide),
  );
  const vorgangRows = $derived.by(() => {
    const out: StatRow[] = [];
    const walk = (rows: StatRow[]) => {
      for (const r of rows) {
        if (!r.rest && app.vorgangState(r.path)) out.push(r);
        walk(r.children);
      }
    };
    if (flat) walk(whole.rows);
    return out.sort((a, b) => byParentThenName(a.path, b.path));
  });
  const visible = $derived.by(() => {
    const out: StatRow[] = [];
    const walk = (rows: StatRow[]) => {
      for (const r of rows) {
        out.push(r);
        if (isOpen(r)) walk(r.children);
      }
    };
    if (flat) return vorgangRows;
    walk(stats.rows);
    return out;
  });
  // The name column is as wide as the longest name on one line, so none wraps while the window has room (Vincent,
  // 2026-12-29: "kein Zeilenumbruch"). Measured over every row, open or not: opening a category moves no value.
  const sizing = $derived.by(() => {
    if (flat) return visible;
    const out: StatRow[] = [];
    const walk = (rows: StatRow[]) => {
      for (const r of rows) {
        out.push(r);
        walk(r.children);
      }
    };
    walk(stats.rows);
    return out;
  });
  let nameW = $state(0);
  let valueW = $state(0);
  let shareW = $state(0);
  let incomeW = $state(0);
  // "Alle aufklappen" and "Alle zuklappen" (Vincent, 2026-12-08): every category of the tree that has sub-categories.
  // Each is greyed out when it would change nothing: in "Verschieben", where the whole tree is open anyway, and with "Nur
  // Vorgänge", a flat list.
  const nodes = $derived.by(() => {
    const out: string[] = [];
    const walk = (rows: StatRow[]) => {
      for (const r of rows) {
        if (!r.children.length) continue;
        out.push(r.path);
        walk(r.children);
      }
    };
    walk(stats.rows);
    return out;
  });
  const canExpand = $derived(!sorting && !flat && nodes.some((n) => !expanded.has(n)));
  const canCollapse = $derived(!sorting && !flat && nodes.some((n) => expanded.has(n)));
  const expandAll = () => (expanded = new Set([...expanded, ...nodes]));
  const collapseAll = () => (expanded = new Set());
  const measureLabel = $derived(MEASURES.find(([m]) => m === measure)![1]);
  const valueLabel = $derived(measure === 'total' ? 'Summe' : measureLabel);
  const shown = (r: StatRow) => formatCents(measureValue(r, flat ? whole : stats, measure));
  // Both shares always beside the Euro value (Vincent, 2027-01-02); empty where there is none, as a dash reads as a minus.
  function percents(r: StatRow): { parent: string; income: string } {
    const v = shares(r, flat ? whole : stats);
    const text = (x: number | null) => (x === null ? '' : formatPercent(x));
    return { parent: text(v.parent), income: text(v.income) };
  }

  function toggle(set: Set<string>, path: string): Set<string> {
    const next = new Set(set);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    return next;
  }
  function sheet() {
    const mode = real && ref ? `Real, in Preisen von ${monthLabel(ref)}${(flat ? whole : stats).estimated ? ' (teils geschätzt)' : ''}` : 'Nominal';
    // What is shown is exported (Vincent, 2026-12-08): the Vorgänge "Vorgänge" shows, with "Nur Vorgänge" only those;
    // a closed category with its own total only, without its sub-categories. "Nur unterste Ebene" (Vincent,
    // 2026-12-11): only the leaves of that tree, whatever is open (with "Nur Vorgänge" the shown ones without any below).
    // "Nur Vorgänge" holds whole Vorgänge (Vincent, 2026-12-12), so its file reads "Alles", with the totals of all bookings.
    return statsSheet(flat ? { ...whole, rows: vorgangRows } : stats, mode, { open: isOpen, leaves, flat });
  }
  // The days in the file's name: the Zeitraum as shown, "Alles" and "Nur Vorgänge" (whole Vorgänge) from the first to the
  // newest booking.
  const range = () => ({ from: (flat ? null : p.from) ?? bookings.first, to: (flat ? null : p.to) ?? bookings.newest });
  // A category's bookings open on their own screen (app.statOpen holds the row's key, as in the list below).
  const rowKey = (r: StatRow) => (r.rest ? '\u0000' : '') + r.path;
  const find = (rows: StatRow[], key: string): StatRow | null => {
    for (const r of rows) {
      if (rowKey(r) === key) return r;
      const hit = find(r.children, key);
      if (hit) return hit;
    }
    return null;
  };
  // The opened category over all bookings, and in the Zeitraum (none with "Alles": the same).
  // One that "Vorgänge" hides, reached from another category's screen (what keeps that one from being a Vorgang), has no
  // row in the tree: its bookings come from the tree with every Vorgang shown.
  const openHidden = $derived(!!app.statOpen && !!hide?.level(app.statOpen));
  const unhidden = (q: typeof p) => computeStats(app.transactions, app.effective, q, undefined, deflate, app.categoryNumbers);
  const opened = $derived(app.statOpen ? find((openHidden ? unhidden(period('all', '')) : whole).rows, app.statOpen) : null);
  const openedShown = $derived(
    app.statOpen && p.kind !== 'all' && p.from && p.to ? { row: find((openHidden ? unhidden(p) : stats).rows, app.statOpen), from: p.from, to: p.to } : null,
  );
  // Leaving Kategorien closes them and ends "Verschieben".
  $effect(() => () => ((app.statOpen = null), (app.statBack = []), app.sorting === 'categories' && (app.sorting = null)));

  // Dragging a category by its grip (Vincent, 2026-12-08: "per Drag and Drop verschieben", on the phone too), in the
  // mode "Verschieben": into another branch (app.moveCategory); on its level the Name decides its place (Vincent,
  // 2026-12-29). The dashed slot shows where it goes.
  let treeEl = $state<HTMLElement>();
  const rowsByKey = $derived(new Map(visible.map((r) => [rowKey(r), r])));
  /** A row's category (null for "Ohne Kategorie" and "Ohne Unterkategorie", which can't be dragged). */
  const categoryOf = (r: StatRow) => (!r.rest && app.categoryNumbers.has(r.path) ? r.path : null);
  function treeRow(key: string): TreeRow {
    const r = rowsByKey.get(key);
    if (!r) return { path: null, at: key, depth: 0, node: false, expanded: false };
    const path = categoryOf(r);
    return { path, at: r.path, depth: r.depth, node: !!path && levelOf(app.categoryNumbers, path).length > 0, expanded: isOpen(r) };
  }
  async function place(path: string, parent: string) {
    const next = joinCategory(parent, path.split(CATEGORY_SEP).at(-1)!);
    await app.moveCategory(path, parent);
    // The open sub-categories go along, and the Oberkategorie it went into opens, so it stays in view after the mode.
    const moved = (e: string) => (e === path || e.startsWith(path + CATEGORY_SEP) ? next + e.slice(path.length) : e);
    const open = new Set([...expanded].map(moved));
    const parts = parent ? parent.split(CATEGORY_SEP) : [];
    parts.forEach((_, i) => open.add(parts.slice(0, i + 1).join(CATEGORY_SEP)));
    expanded = open;
  }
  const reorder = new TreeReorder({
    list: () => treeEl,
    info: treeRow,
    numbers: () => app.categoryNumbers,
    problem: (path, to) => app.dropProblem(path, to),
    onplace: place,
    onproblem: (problem) => (app.errors = [...app.errors.filter((e) => e !== problem), problem]),
  });
  // The dropped rows stay where they were let go until the tree has its new order; then the offsets go.
  $effect.pre(() => {
    void visible;
    reorder.settle();
  });
  function moveOf(key: string): string | null {
    const y = reorder.shift(key);
    const x = reorder.moving.has(key) ? (reorder.target?.indent ?? 0) : 0;
    return x || y ? `translate(${x}px, ${y}px)` : null;
  }

</script>

{#if !app.statOpen}<SelectionBar {app} />{/if}
{#if app.statOpen}
  <StatCategory {app} row={opened} path={app.statOpen.replace('\u0000', '')} shown={openedShown} real={real && ref ? monthLabel(ref) : null} />
{/if}
<PeriodPanes {app} {view}>
  {#snippet totals()}
    <!-- No "≈" and no "Saldo" (Vincent, 2026-12-08). -->
    <div class="row pair"><span>Einnahmen</span><span class="num income" data-testid="income">{formatCents(stats.income)}</span></div>
    <div class="row pair"><span>Ausgaben</span><span class="num" data-testid="expense">{formatCents(stats.expense)}</span></div>
  {/snippet}
<section class="box list" class:fill={stats.rows.length > 0} aria-label="Kategorien">
  {#if !stats.rows.length}
    <p class="muted">Keine Umsätze in diesem Zeitraum.</p>
  {:else}
    <!-- One bar, every control as high and round as the next (Vincent, 2026-12-22): what the tree shows on the left, what
         is done with it on the right. A button that would change nothing is greyed out. Where only their names keep
         "Alle aufklappen" and "Alle zuklappen" from the one line, they show just their symbols. -->
    <div class="bar" class:vorgaenge={app.vorgaenge.size > 0}>
      <PillSelect label="Werte" options={MEASURES} bind:value={measure} testid="measure" />
      {#if app.vorgaenge.size}
        <PillSelect label="Vorgänge" options={VORGANG_SHOWS} bind:value={vorgangShow} testid="stats-vorgaenge" />
        <button class="btn" class:filled={flat} aria-pressed={flat} disabled={vorgangShow === 'none' || sorting} data-testid="stats-only-vorgaenge" onclick={() => (onlyVorgaenge = !onlyVorgaenge)}>Nur Vorgänge</button>
      {/if}
      <div class="btns tools">
        <button class="btn fold" title="Alle aufklappen" disabled={!canExpand} data-testid="expand-all" onclick={expandAll}><Icon name="expandAll" /><span>Alle aufklappen</span></button>
        <button class="btn fold" title="Alle zuklappen" disabled={!canCollapse} data-testid="collapse-all" onclick={collapseAll}><Icon name="collapseAll" /><span>Alle zuklappen</span></button>
        <SortToggle {app} list="categories" />
      </div>
    </div>
    <!-- On the PC the tree scrolls in its box under its column heads, which stay (Vincent, 2026-12-11). -->
    <div class="tree" class:flat style:--name-need="{nameW + 1}px" style:--value-need="{valueW + 1}px" style:--share-need="{shareW + 1}px" style:--income-need="{incomeW + 1}px">
    <!-- Only for measuring (texts as attributes: nothing to read or find). -->
    <div class="sizers" aria-hidden="true">
      <div class="sizer" bind:offsetWidth={nameW}>{#each sizing as r (rowKey(r))}<div data-text={flat ? r.path : r.name} style="--depth: {flat ? 0 : r.depth}"></div>{/each}</div>
      <div class="sizer" bind:offsetWidth={valueW}><div class="label" data-text={valueLabel}></div>{#each sizing as r (rowKey(r))}<div class="num amount" data-text={shown(r)}></div>{/each}</div>
      <div class="sizer" bind:offsetWidth={shareW}><div class="label" data-text={SHARE_LABELS.parent}></div>{#each sizing as r (rowKey(r))}<div class="num" data-text={percents(r).parent}></div>{/each}</div>
      <div class="sizer" bind:offsetWidth={incomeW}><div class="label" data-text={SHARE_LABELS.income}></div>{#each sizing as r (rowKey(r))}<div class="num" data-text={percents(r).income}></div>{/each}</div>
    </div>
    <div class="head"><span></span><span>Kategorie</span><span class="value">{valueLabel}</span><span class="shares"><span>{SHARE_LABELS.parent}</span><span>{SHARE_LABELS.income}</span></span></div>
    <ul bind:this={treeEl} class:dragging={!!reorder.dragging} class:dropping={reorder.dropping}>
      {#each visible as r (rowKey(r))}
        {@const key = rowKey(r)}
        {@const path = categoryOf(r)}
        {@const share = percents(r)}
        <li data-testid="stat-row" data-key={key} style="--depth: {flat ? 0 : r.depth}" class:parent={r.children.length > 0} class:lifted={reorder.moving.has(key)} class:first={reorder.dragging === key} style:transform={moveOf(key)}>
          <div class="cat">
            {#if sorting && path}
              <button
                class="icon-btn twist grip"
                data-grip
                aria-label="Verschieben: {r.name}"
                title="Ziehen, oder ←/→"
                disabled={app.busy}
                onpointerdown={(e) => reorder.grab(e, key)}
                onkeydown={(e) => reorder.treeKey(e, key)}
                oncontextmenu={(e) => e.preventDefault()}><Icon name="drag" /></button
              >
            {:else if r.children.length && !sorting}
              <button class="icon-btn twist" aria-label="{expanded.has(r.path) ? 'Zuklappen' : 'Aufklappen'}: {r.name}" aria-expanded={expanded.has(r.path)} onclick={() => (expanded = toggle(expanded, r.path))}>
                <Icon name={expanded.has(r.path) ? 'expand' : 'right'} />
              </button>
            {:else if !flat}
              <span class="twist"></span>
            {/if}
            <button class="open" aria-haspopup="dialog" onclick={() => ((app.statBack = []), (app.statOpen = rowKey(r)))}>
              <span class="name">{#if flat}<span><CategoryName {app} path={r.path} /></span>{:else}<span><CategoryName {app} path={r.path} name={r.name} mark={r.hidden} /></span>{/if}</span>
              <span class="num amount" class:income={r.cents > 0} data-testid="stat-value">{shown(r)}</span>
              <span class="num shares"><span data-testid="stat-parent">{share.parent}</span><span data-testid="stat-share">{share.income}</span></span>
            </button>
          </div>
        </li>
      {/each}
      {#if reorder.target}
        <li class="slot" class:bad={!!reorder.target.problem} aria-hidden="true" data-testid="drop-slot" style="--depth: {reorder.target.depth}; top: {reorder.target.top}px; height: {reorder.target.height}px"></li>
      {/if}
    </ul>
    </div>
  {/if}
  <div class="export-box">
    <ExportButtons {sheet} tab="Kategorien" name="Kategorien{leaves ? ' unterste Ebene' : ''}" {range} disabled={!stats.rows.length}>
      <!-- "Nur unterste Ebene" before the buttons: on the PC in their line, so the tree keeps its height (no wasted space,
           Vincent 2026-12-11); on the phone on its own line above them. -->
      <div class="row pair leaves">
        <span id="stats-leaves">Nur unterste Ebene</span>
        <button class="switch" role="switch" aria-checked={leaves} aria-labelledby="stats-leaves" data-testid="stats-leaves" onclick={() => (leaves = !leaves)}><span class="handle"></span></button>
      </div>
    </ExportButtons>
  </div>
</section>
</PeriodPanes>

<style>
  .open .name {
    overflow-wrap: break-word;
    hyphens: auto;
  }
  /* The PC: the view takes the window's rest (PeriodPanes); the categories' box fills it and only the tree scrolls
     (Vincent, 2026-12-11), under its column heads; the fields above it and "Exportieren" below stay. */
  @media (min-width: 600px) and (min-height: 480px) {
    .tree {
      flex: 1 1 auto;
      min-height: 0;
      overflow: auto;
      scrollbar-color: var(--md-outline) transparent;
    }
    .tree .head {
      position: sticky;
      top: 0;
      z-index: 3;
      background: var(--list-bg);
    }
    .list > :not(.tree) {
      flex: none;
    }
  }
  /* A PC window under 1000 px stacks the boxes: scrolled down to it, the categories fill the window. */
  @media (min-width: 600px) and (max-width: 999px) and (min-height: 480px) {
    .list.fill {
      min-height: calc(100dvh - 88px - var(--selbar, 0px));
    }
  }
  .export-box {
    padding: 8px 16px 0;
  }
  .leaves {
    flex: 1 0 100%;
  }
  @media (min-width: 600px) {
    .leaves {
      flex: none;
      margin-right: 16px;
    }
  }
  p {
    margin: 0;
  }
  .list {
    padding: 8px 0;
    gap: 0;
  }
  .list > p {
    padding: 8px 16px;
  }
  .list {
    container-type: inline-size;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
  }
  /* At the right end of the one line; where they don't fit, on the next line from the left. */
  .bar > .tools {
    flex: none;
    max-width: 100%;
  }
  /* The phone: "Verschieben" beside "Nur Vorgänge", the pair "aufklappen"/"zuklappen" on its own line below. */
  @container (max-width: 599px) {
    .bar > .tools {
      display: contents;
    }
    .fold {
      order: 1;
    }
  }
  @container (min-width: 810px) {
    .bar:not(.vorgaenge) > .tools {
      margin-left: auto;
    }
  }
  @container (min-width: 950px) {
    .bar > .tools {
      margin-left: auto;
    }
  }
  /* Only their symbols fit in the one line; the names stay for screen readers and as tooltips. */
  @container (min-width: 950px) and (max-width: 1235px) {
    .bar.vorgaenge .fold {
      width: var(--md-button-height);
      padding: 0;
      justify-content: center;
    }
    .bar.vorgaenge .fold span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
  ul {
    position: relative;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .tree {
    --twist: 40px;
    --tree-pad: 8px;
  }
  /* "Nur Vorgänge" has no arrows: their column goes to the paths, which start in line with the bar above. */
  .tree.flat {
    --twist: 0px;
    --tree-pad: 4px;
  }
  .sizers {
    position: relative;
    height: 0;
    overflow: hidden;
    visibility: hidden;
  }
  .sizer {
    position: absolute;
    width: max-content;
    font-weight: 700;
  }
  .sizer > :not(.num, .label) {
    padding: 0 8px 0 calc(var(--depth) * 16px + min(var(--depth), 1) * 2px);
  }
  .sizer > .label {
    font: var(--md-label-large);
  }
  .sizer > ::before {
    content: attr(data-text);
    white-space: nowrap;
  }
  .head {
    display: grid;
    grid-template-columns: var(--twist) minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    padding: 0 16px 0 var(--tree-pad);
  }
  /* The grip stands where the arrow does, so no name moves when the mode starts. It takes the finger at once (no
     scrolling), and no menu on a long press (as in Regeln). */
  .grip {
    touch-action: none;
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .dragging .grip {
    cursor: grabbing;
  }
  /* While dragging the others move aside; not while the tree takes its new order. */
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
  }
  li.lifted.first {
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.3);
  }
  /* Where it lands, at its level. */
  li.slot {
    position: absolute;
    left: calc(var(--depth) * 16px + 8px);
    right: 8px;
    padding: 0;
    border: 2px dashed var(--md-primary);
    border-radius: var(--md-shape-card);
    pointer-events: none;
  }
  li.slot.bad {
    border-color: var(--md-error);
  }
  .cat {
    display: flex;
    align-items: center;
    padding-left: var(--tree-pad);
    border-left: calc(min(var(--depth), 1) * 2px) solid var(--md-outline-variant);
  }
  .twist {
    flex: none;
    width: 40px;
    height: 40px;
  }
  .open {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    min-height: 56px;
    padding: 0 16px 0 12px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  /* The column heads look like the table's (TxTable): label type, a line under them. */
  .head {
    min-height: var(--md-touch);
    border-bottom: 1px solid var(--md-outline-variant);
    color: var(--md-on-surface-variant);
    font: var(--md-label-large);
  }
  /* A category with sub-categories is their heading (Vincent, 2026-12-08: "kaum von den Kategorien zu unterscheiden"). */
  li.parent > .cat .name,
  li.parent > .cat .amount {
    font-weight: 600;
  }
  .head .value,
  .shares {
    text-align: right;
  }
  li {
    padding-left: calc(var(--depth) * 16px);
  }
  .name {
    min-width: 0;
    overflow-wrap: anywhere;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    column-gap: 8px;
    align-items: baseline;
  }
  .amount {
    font-size: var(--text-amount);
    text-align: right;
  }
  /* The two shares (Vincent, 2027-01-02): small on a line of their own under the value, so the names keep their room
     (the phone). */
  .head,
  .open {
    grid-template-rows: auto auto;
    row-gap: 0;
  }
  .head {
    align-content: center;
  }
  .open {
    align-content: center;
  }
  .head > .shares {
    grid-column: 2 / 4;
  }
  .open > .shares {
    grid-column: 1 / 3;
  }
  /* Its own column, so an empty one beside it can't be mistaken. */
  .shares > :last-child {
    min-width: var(--income-need);
  }
  /* The arrow in line with the name. */
  .twist {
    align-self: flex-start;
  }
  .shares {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
    color: var(--md-on-surface-variant);
    white-space: nowrap;
  }
  .shares {
    font-size: 0.8125rem;
    line-height: 1.125rem;
  }
  /* Wide windows: the value stands right after the name column, not at the far edge (Vincent, 2026-12-08: "schwer
     zuzuordnen"). That column is 24rem, or as wide as the longest name needs on one line (Vincent, 2026-12-29). Each
     row's name column is shorter by its indent, so the values line up at every depth; when the window is too narrow
     for that, the values take only the width they need and stand at the right edge as on the phone. */
  @media (min-width: 600px) {
    .tree {
      --name-w: max(24rem, var(--name-need));
    }
    li {
      --indent: calc(var(--depth) * 16px + min(var(--depth), 1) * 2px);
    }
    .head {
      grid-template-columns: var(--twist) min(var(--name-w), 100% - 24px - var(--twist) - var(--value-need)) var(--value-need);
    }
    .open {
      grid-template-columns: min(var(--name-w) - var(--indent), 100% - 12px - var(--value-need)) var(--value-need);
    }
  }
  /* Where the box has room (the PC), each share is a column of its own beside the value (Vincent, 2027-01-02). */
  @container (min-width: 640px) {
    .tree {
      --rest: calc(var(--value-need) + var(--share-need) + var(--income-need) + 36px);
    }
    .head,
    .open {
      grid-template-rows: auto;
    }
    .head {
      grid-template-columns: var(--twist) min(var(--name-w), 100% - 12px - var(--twist) - var(--rest)) var(--value-need) var(--share-need) var(--income-need);
    }
    .open {
      grid-template-columns: min(var(--name-w) - var(--indent), 100% - var(--rest)) var(--value-need) var(--share-need) var(--income-need);
    }
    .head > .shares,
    .open > .shares {
      display: contents;
      font-size: inherit;
    }
    .twist {
      align-self: auto;
    }
  }
</style>
