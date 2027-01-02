<script lang="ts">
  import { untrack } from 'svelte';
  import CategoryName from './CategoryName.svelte';
  import ChartActions from './ChartActions.svelte';
  import ChartCategories from './ChartCategories.svelte';
  import Icon from './Icon.svelte';
  import TimeChart from './TimeChart.svelte';
  import PeriodPanes from './PeriodPanes.svelte';
  import PillSelect from './PillSelect.svelte';
  import { FORMS, STEPS, STEP_MEAN, bookingsOf, bucketAt, buckets, mean, ownParts, sums } from '../lib/chart';
  import { slotColor } from '../lib/chartcolors';
  import { formatCents, formatPercent, showDate } from '../lib/format';
  import { PeriodView } from '../lib/periodview.svelte';
  import { computeStats, period, shares, type StatRow } from '../lib/stats';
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

  const narrowQuery = window.matchMedia('(max-width: 599px)');
  let narrow = $state(narrowQuery.matches);
  $effect(() => {
    const on = () => (narrow = narrowQuery.matches);
    narrowQuery.addEventListener('change', on);
    return () => narrowQuery.removeEventListener('change', on);
  });
  const wideQuery = window.matchMedia('(min-width: 1000px)');
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const on = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });
  $effect(() => {
    if (wide && app.chartCategories) app.chartCategories = false; // the tree stands in the left column then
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
  // The two shares of Kategorien behind every sum (Vincent, 2027-01-02); empty where there is none.
  function percents(key: string, sign = true): { parent: string; income: string } {
    const r = periodRows.get(key);
    const v = r ? shares(r, inPeriod) : { parent: null, income: null };
    const text = (x: number | null) => (x === null ? '' : formatPercent(sign ? x : Math.abs(x)));
    return { parent: text(v.parent), income: text(v.income) };
  }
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
  // What the tree shows per category (Vincent, 2027-01-02: "entsprechend dem, was die Einteilung ist, nicht als absolute
  // Summe"): the mean per unit, the same as "Ø" in the legend; the whole sum only with the form "Summen".
  const amounts = $derived.by(() => {
    const out = new Map<string, number>();
    const walk = (rows: StatRow[]) => {
      for (const r of rows) {
        const k = keyOf(r);
        out.set(k, c.form === 'totals' ? (periodRows.get(k)?.cents ?? 0) : (mean(sums(bookingsOf(allRows.get(k)!), list, from, to, view.deflate), list) ?? 0));
        walk(r.children);
      }
    };
    walk(tree);
    return out;
  });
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
      const raw = own?.[i]!.values ?? s.values;
      const values = raw.map(shown);
      const avg = c.mean ? mean(raw, list) : null;
      // As wide as its longest value, so pointing elsewhere moves nothing in the legend.
      return { ...s, rest: own?.[i]!.rest ?? false, values, mean: avg === null ? null : shown(avg), chars: Math.max(0, ...values.map((v) => formatCents(v).length)) };
    });
  });
  // With "Mittelwert" the bars as a whole get a mean too, and their own entry in the legend.
  const whole = $derived.by(() => {
    if (!c.mean || c.form !== 'bars' || !lines.length) return null;
    const values = list.map((_, i) => lines.reduce((a, l) => a + l.values[i]!, 0));
    return { values, mean: mean(values, list), chars: Math.max(0, ...values.map((v) => formatCents(v).length)) };
  });
  const totals = $derived(c.form === 'totals' ? series.map((s) => ({ ...s, cents: shown(s.values.reduce((a, v) => a + v, 0)), share: percents(s.key, !c.absolute) })) : []);
  // The pointed day; none until one is pointed at, and when the mouse leaves the chart (Vincent, 2027-01-02). The legend
  // keeps the room of the values.
  let day = $state<string | null>(null);
  const at = $derived(day ? bucketAt(list, day) : -1);
  const unit = $derived(list[at]);
  const title = $derived(!unit ? '' : unit.label + (unit.part && c.step !== 'day' ? ` · nur ${showDate(unit.part.from)} – ${showDate(unit.part.to)}` : ''));
  const valueAt = (values: number[]) => (at < 0 ? '' : formatCents(values[at] ?? 0));
  const text = $derived(!unit ? 'Kein Zeitpunkt gewählt' : [title, ...lines.map((l) => `${l.path}${l.rest ? ' (Rest)' : ''} ${formatCents(l.values[at] ?? 0)}${l.mean === null ? '' : `, Mittelwert ${formatCents(l.mean)}`}`)].join(', '));
</script>

{#snippet chooser()}
  <div class="bar"><ChartActions {app} {nodes} /></div>
  <ChartCategories {app} rows={tree} amount={(r) => amounts.get(keyOf(r)) ?? 0} label={c.form === 'totals' ? 'Summe' : STEP_MEAN[c.step]} {percents} {keyOf} />
{/snippet}
{#snippet picker()}
  {#if app.transactions.length}<section class="box picker" aria-label="Kategorien wählen">{@render chooser()}</section>{/if}
{/snippet}

{#if app.chartCategories && !wide}
  <div class="layer" role="dialog" aria-modal="true" aria-labelledby="chart-categories-title">
    <header>
      <button class="icon-btn" aria-label="Zurück" onclick={() => (app.chartCategories = false)}><Icon name="back" /></button>
      <h1 id="chart-categories-title">Kategorien wählen</h1>
    </header>
    <div class="content">
      {@render chooser()}
    </div>
  </div>
{/if}

<PeriodPanes {app} {view} inflationLast {picker} bind:folded={c.periodFolded}>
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
        <button class="btn mean" class:filled={c.mean} aria-pressed={c.mean} aria-label="Mittelwert" title="Mittelwert" disabled={c.form === 'totals'} onclick={() => (c.mean = !c.mean)}>{narrow ? 'Ø' : 'Mittelwert'}</button>
        {#if !wide}
          <button class="btn" aria-haspopup="dialog" data-testid="chart-categories" onclick={() => (app.chartCategories = true)}>Kategorien · {lines.length}</button>
        {/if}
      </div>
      <div class="stage" class:alone={c.form === 'totals'}>
      <div class="plot" class:totals={c.form === 'totals'}>
        {#if list.length && c.form === 'totals'}<TotalsChart {app} rows={totals} />
        {:else if list.length}<TimeChart {app} bars={c.form === 'bars'} total={whole?.mean ?? null} step={c.step} {list} {lines} {at} {text} onat={(i) => (day = list[i]?.from ?? null)} />{/if}
        {#if !list.length || !lines.length}<p class="none muted" class:alone={!list.length}>{list.length ? 'Keine Kategorie gewählt.' : 'Keine Umsätze in diesem Zeitraum.'}</p>{/if}
      </div>
      {#if c.form !== 'totals'}
      <!-- Right of the chart where there is room (Vincent, 2027-01-02: "rechts einen festen Platz … alles schön aligned"), else
           below it. Its size is fixed from 1000 px, so choosing and pointing move nothing. -->
      <div class="legend" data-testid="chart-legend">
        <p class="when" data-testid="chart-at">{title}</p>
        <ul>
          {#each lines as l (l.key)}
            <li><span class="key" style:--light={l.light} style:--dark={l.dark}></span><span class="name"><CategoryName {app} path={l.path} />{#if l.rest}&nbsp;(Rest){/if}</span><span class="num" style:min-width="{l.chars}ch">{valueAt(l.values)}</span>{#if l.mean !== null}<span class="num avg">Ø {formatCents(l.mean)}</span>{/if}</li>
          {/each}
          {#if whole}
            <li><span class="key none-key"></span><span class="name">Gesamt</span><span class="num" style:min-width="{whole.chars}ch">{valueAt(whole.values)}</span><span class="num avg">Ø {formatCents(whole.mean ?? 0)}</span></li>
          {/if}
        </ul>
      </div>
      {/if}
      </div>
    {/if}
  </section>
</PeriodPanes>

<style>
  .list {
    padding: 8px 0;
    gap: 0;
  }
  .picker {
    padding: 8px 0 0;
    gap: 0;
    display: flex;
    flex-direction: column;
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
  /* One category per line, the values under each other. */
  .legend ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: auto minmax(0, max-content) auto auto;
    gap: 4px 8px;
    justify-content: start;
  }
  .legend li {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: baseline;
    row-gap: 0;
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
  .legend .avg {
    color: var(--md-on-surface-variant);
  }
  .key {
    flex: none;
    align-self: center;
    width: 12px;
    height: 12px;
    border-radius: 3px;
    background: var(--light);
  }
  .none-key {
    visibility: hidden;
  }
  @media (prefers-color-scheme: dark) {
    .key:not(.none-key) {
      background: var(--dark);
    }
  }
  @media (max-width: 599px) {
    /* Normal, Absolut, Ø and Kategorien in one row. */
    .bar .btn {
      padding: 0 12px;
    }
    .bar .mean {
      width: var(--md-button-height);
      padding: 0;
      justify-content: center;
    }
  }
  /* The chart takes the window's rest; the legend keeps its place, so choosing one moves nothing. */
  @media (min-width: 1000px) {
    .list {
      container-type: size;
    }
    .legend ul {
      height: 6rem; /* three lines; the fourth shows its top, so one sees that there is more */
      overflow: auto;
      align-content: start;
      scrollbar-color: var(--md-outline) transparent;
    }
  }
  @media (min-width: 1000px) and (min-height: 480px) {
    .stage {
      flex: 1 1 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }
    .plot {
      --chart-h: 100%;
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
    }
    .plot.totals {
      min-height: 0;
      overflow: auto;
      scrollbar-color: var(--md-outline) transparent;
    }
    /* The legend on the right: names on the left, every number in one column, the means under the values. */
    @container (min-width: 660px) {
      .stage {
        flex-direction: row;
      }
      .legend {
        flex: none;
        box-sizing: border-box;
        width: 16rem;
        padding: 4px 16px 8px 0;
        display: flex;
        flex-direction: column;
      }
      .when {
        min-height: 3rem; /* two lines, for a unit that is only partly there */
      }
      .legend ul {
        flex: 1 1 0;
        min-height: 0;
        height: auto;
        grid-template-columns: auto minmax(0, 1fr) auto;
        row-gap: 10px;
        justify-content: stretch;
      }
      .legend .avg {
        grid-column: 2 / 4;
      }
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
