<script lang="ts">
  import { untrack } from 'svelte';
  import CategoryName from './CategoryName.svelte';
  import ChartActions from './ChartActions.svelte';
  import ChartCategories from './ChartCategories.svelte';
  import Icon from './Icon.svelte';
  import TimeChart from './TimeChart.svelte';
  import PeriodPanes from './PeriodPanes.svelte';
  import PillSelect from './PillSelect.svelte';
  import { FORMS, STEPS, bookingsOf, bucketAt, buckets, ownParts, sums } from '../lib/chart';
  import { slotColor } from '../lib/chartcolors';
  import { formatCents, showDate } from '../lib/format';
  import { PeriodView } from '../lib/periodview.svelte';
  import { computeStats, period, type StatRow } from '../lib/stats';
  import { hiddenLevel } from '../lib/vorgang';
  import TotalsChart from './TotalsChart.svelte';
  import type { App } from '../lib/app.svelte';
  /**
   * "Diagramme" (Vincent, 2027-01-02: "eine umfassende visuelle Auswertung. Als neuen Bereich"): the chosen categories as
   * lines, stacked bars or sums over the Zeitraum, which is the one of Kategorien; as many categories as he likes.
   */
  let { app }: { app: App } = $props();
  const view = new PeriodView(untrack(() => app));
  const c = $derived(app.charts);
  $effect(() => c.save());

  const wideQuery = window.matchMedia('(min-width: 1000px)');
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const on = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });
  $effect(() => {
    if (wide && app.chartCategories) app.chartCategories = false; // the tree stands below the chart then
  });
  $effect(() => () => void (app.chartCategories = false));

  // No Vorgang has a line of its own (Vincent: "die sind nur enthalten"): all of them count into their Oberkategorie.
  const hide = { level: (path: string) => hiddenLevel(path, app.vorgaenge, 'none'), kind: 'both' as const };
  const keyOf = (r: StatRow) => (r.rest ? '\u0000' : '') + r.path;
  const all = $derived(computeStats(app.transactions, app.effective, period('all', ''), undefined, undefined, app.categoryNumbers, hide));
  const inPeriod = $derived(view.p.kind === 'all' && !view.deflate ? all : computeStats(app.transactions, app.effective, view.p, undefined, view.deflate, app.categoryNumbers, hide));
  function byKey(rows: StatRow[], out = new Map<string, StatRow>()): Map<string, StatRow> {
    for (const r of rows) {
      out.set(keyOf(r), r);
      byKey(r.children, out);
    }
    return out;
  }
  const allRows = $derived(byKey(all.rows));
  const periodRows = $derived(byKey(inPeriod.rows));
  const sum = (r: StatRow) => periodRows.get(keyOf(r))?.cents ?? 0;
  $effect(() => {
    const known = allRows;
    untrack(() => c.keep((key) => known.has(key)));
  });
  // The tree, like Kategorien's: categories with bookings in the Zeitraum; a chosen one always, so it can be taken out.
  const tree = $derived.by(() => {
    const walk = (rows: StatRow[]): StatRow[] =>
      rows.flatMap((r) => {
        if (r.hidden) return [];
        const children = walk(r.children);
        return children.length || periodRows.has(keyOf(r)) || c.picked.has(keyOf(r)) ? [{ ...r, children }] : [];
      });
    return walk(all.rows);
  });

  const nodes = $derived.by(() => {
    const out: string[] = [];
    const walk = (list: StatRow[]) => {
      for (const r of list) if (r.children.length) (out.push(r.path), walk(r.children));
    };
    walk(tree);
    return out;
  });

  const b = $derived(view.bookings);
  const from = $derived(view.p.from && view.p.from > b.first ? view.p.from : b.first);
  const to = $derived(view.p.to && view.p.to < b.newest ? view.p.to : b.newest);
  const list = $derived(buckets(c.step, from, to, { from: view.p.from && view.p.from > b.start ? view.p.from : b.start, to: b.full }));
  const shown = (v: number) => (c.absolute ? Math.abs(v) : v);
  const series = $derived(
    [...c.picked].flatMap(([key, slot]) => {
      const r = allRows.get(key);
      return r ? [{ key, path: r.path, ...slotColor(slot), values: sums(bookingsOf(r), list, from, to, view.deflate) }] : [];
    }),
  );
  const lines = $derived.by(() => {
    const own = c.form === 'bars' ? ownParts(series) : null;
    return series.map((s, i) => {
      const values = (own?.[i]!.values ?? s.values).map(shown);
      // As wide as its longest value, so pointing elsewhere moves nothing in the legend.
      return { ...s, rest: own?.[i]!.rest ?? false, values, chars: Math.max(0, ...values.map((v) => formatCents(v).length)) };
    });
  });
  const totals = $derived(c.form === 'totals' ? series.map((s) => ({ ...s, cents: shown(s.values.reduce((a, v) => a + v, 0)) })) : []);
  // The pointed day; the newest unit until one is pointed at, or when the day is no longer shown.
  let day = $state<string | null>(null);
  const at = $derived.by(() => {
    const i = day ? bucketAt(list, day) : -1;
    return i < 0 ? list.length - 1 : i;
  });
  // None when no day of the Zeitraum has bookings yet (e.g. all in the running month, which isn't complete).
  const unit = $derived(list[at]);
  const title = $derived(!unit ? '' : unit.label + (unit.part && c.step !== 'day' ? ` · nur ${showDate(unit.part.from)} – ${showDate(unit.part.to)}` : ''));
  const text = $derived([title, ...lines.map((l) => `${l.path}${l.rest ? ' (Rest)' : ''} ${formatCents(l.values[at] ?? 0)}`)].join(', '));
</script>

{#if app.chartCategories && !wide}
  <div class="layer" role="dialog" aria-modal="true" aria-labelledby="chart-categories-title">
    <header>
      <button class="icon-btn" aria-label="Zurück" onclick={() => (app.chartCategories = false)}><Icon name="back" /></button>
      <h1 id="chart-categories-title">Kategorien wählen</h1>
    </header>
    <div class="content">
      <div class="bar"><ChartActions {app} {nodes} /></div>
      <ChartCategories {app} rows={tree} {sum} {keyOf} />
    </div>
  </div>
{/if}

<PeriodPanes {app} {view} inflationLast>
  <section class="box list" class:fill={wide} aria-label="Diagramm">
    {#if !app.transactions.length}
      <p class="muted">Keine Umsätze vorhanden.</p>
    {:else}
      <div class="bar">
        <PillSelect label="Form" options={FORMS} bind:value={c.form} testid="chart-form" />
        <PillSelect label="Einteilung" options={STEPS} bind:value={c.step} testid="chart-step" disabled={c.form === 'totals'} />
        <div class="btns" role="radiogroup" aria-label="Vorzeichen">
          <button class="btn" class:filled={!c.absolute} role="radio" aria-checked={!c.absolute} onclick={() => (c.absolute = false)}>Normal</button>
          <button class="btn" class:filled={c.absolute} role="radio" aria-checked={c.absolute} onclick={() => (c.absolute = true)}>Absolut</button>
        </div>
        {#if !wide}
          <button class="btn" aria-haspopup="dialog" data-testid="chart-categories" onclick={() => (app.chartCategories = true)}>Kategorien · {lines.length}</button>
        {/if}
      </div>
      <div class="plot" class:totals={c.form === 'totals'}>
        {#if list.length && c.form === 'totals'}<TotalsChart {app} rows={totals} />
        {:else if list.length}<TimeChart bars={c.form === 'bars'} step={c.step} {list} {lines} {at} {text} onat={(i) => (day = list[i]!.from)} />{/if}
        {#if !list.length || !lines.length}<p class="none muted" class:alone={!list.length}>{list.length ? 'Keine Kategorie gewählt.' : 'Keine Umsätze in diesem Zeitraum.'}</p>{/if}
      </div>
      {#if c.form !== 'totals'}
      <!-- Below the chart, so the chart stays where it is however many categories there are; on the PC of fixed height,
           so choosing one in the tree below moves nothing. -->
      <div class="legend" data-testid="chart-legend">
        <p class="when" data-testid="chart-at">{title}</p>
        <ul>
          {#each lines as l (l.key)}
            <li><span class="key" style:--light={l.light} style:--dark={l.dark}></span><span class="name"><CategoryName {app} path={l.path} />{#if l.rest}&nbsp;(Rest){/if}</span><span class="num" style:min-width="{l.chars}ch">{formatCents(l.values[at] ?? 0)}</span></li>
          {/each}
        </ul>
      </div>
      {/if}
      {#if wide}<ChartCategories {app} rows={tree} {sum} {keyOf} {nodes} />{/if}
    {/if}
  </section>
</PeriodPanes>

<style>
  .list {
    padding: 8px 0;
    gap: 0;
  }
  .list > p {
    padding: 8px 16px;
  }
  p {
    margin: 0;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    flex: none;
  }
  .plot {
    position: relative;
    padding: 0 16px;
    flex: none;
  }
  .plot.totals {
    min-height: clamp(200px, 34dvh, 560px);
  }
  .none {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .none.alone {
    position: static;
    height: clamp(200px, 34dvh, 560px);
  }
  .legend {
    padding: 4px 16px 8px;
    flex: none;
  }
  .when {
    font: var(--md-label-large);
    min-height: 1.5rem;
  }
  .legend ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 24px;
  }
  .legend li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }
  .legend .name {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .legend .num {
    text-align: right;
    white-space: nowrap;
  }
  .key {
    flex: none;
    align-self: center;
    width: 12px;
    height: 12px;
    border-radius: 3px;
    background: var(--light);
  }
  @media (prefers-color-scheme: dark) {
    .key {
      background: var(--dark);
    }
  }
  /* The phone: one category per line, the values under each other. */
  @media (max-width: 599px) {
    .legend ul {
      display: grid;
      grid-template-columns: auto minmax(0, max-content) auto;
      gap: 4px 8px;
      justify-content: start;
    }
    .legend li {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
    }
  }
  @media (min-width: 1000px) {
    /* As high as the chart and its legend, so another form moves nothing. */
    .plot.totals {
      box-sizing: border-box;
      height: calc(clamp(200px, 34dvh, 560px) + 5.75rem + 13px);
      overflow: auto;
      scrollbar-color: var(--md-outline) transparent;
      border-bottom: 1px solid var(--md-outline-variant);
    }
    .legend {
      border-bottom: 1px solid var(--md-outline-variant);
    }
    .legend ul {
      height: 4.25rem; /* two lines; the third shows its top, so one sees that there is more */
      overflow: auto;
      align-content: start;
      scrollbar-color: var(--md-outline) transparent;
    }
  }
  .layer {
    position: fixed;
    inset: 0;
    z-index: 10;
    background: var(--md-surface);
    --list-bg: var(--md-surface);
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
    padding-bottom: 16px;
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(720px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      --list-bg: var(--md-surface-container-high);
    }
  }
</style>
