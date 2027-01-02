<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import PeriodChoices from './PeriodChoices.svelte';
  import PeriodLayer from './PeriodLayer.svelte';
  import SplitHandle from './SplitHandle.svelte';
  import { CPI_SERIES, monthLabel } from '../lib/cpi';
  import type { App } from '../lib/app.svelte';
  import type { PeriodView } from '../lib/periodview.svelte';
  import { periodName } from '../lib/stats';
  /**
   * The frame Kategorien and Diagramme share (Vincent, 2027-01-02: the same Zeitraum): the boxes Zeitraum and
   * Nominal/Real, and beside them (from 1000 px) or below them the view's own box, a section with the class "list".
   */
  let {
    app,
    view,
    totals,
    inflationLast = false,
    picker,
    folded = $bindable(),
    children,
  }: {
    app: App;
    view: PeriodView;
    /** Below the Zeitraum, in its box. */
    totals?: Snippet;
    /** Where the boxes stand one under the other: Nominal/Real after the view's own box. */
    inflationLast?: boolean;
    /** From 1000 px a box of its own in the left column, under Nominal/Real; it gets the column's rest. */
    picker?: Snippet;
    /** Given: from 1000 px the choices of the Zeitraum fold away, so the picker has room. */
    folded?: boolean;
    children: Snippet;
  } = $props();

  const bookings = $derived(view.bookings);
  const ref = $derived(view.ref);
  let help = $state(false);
  let cpiInput = $state<HTMLInputElement>();
  async function importCpi() {
    const file = cpiInput?.files?.[0];
    if (cpiInput) cpiInput.value = '';
    if (file) await app.importCpi(file);
  }

  // From 1000 px the choices stay open in the left pane and apply at once (Vincent, 2026-12-08: "am Laptop braucht
  // Zeitraum nicht noch ein Untermenü"); narrower, the field opens the screen "Zeitraum".
  const wideQuery = window.matchMedia('(min-width: 1000px)');
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const on = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });
  let nText = $state(untrack(() => String(view.choice.last.n)));
  $effect(() => {
    // A count applied on the screen "Zeitraum" shows here too; one being typed (empty, not a number) stays.
    const n = view.choice.last.n;
    if (/^\d+$/.test(untrack(() => nText)) && Number(untrack(() => nText)) !== n) nText = String(n);
  });
  // Von–Bis starts from the period shown, as on the screen: while another kind is chosen, its dates follow it.
  const clamp = (d: string) => (d < bookings.first ? bookings.first : d > bookings.newest ? bookings.newest : d);
  $effect(() => {
    if (!wide || view.choice.kind === 'range') return;
    const from = clamp(view.p.from ?? bookings.first);
    const to = clamp(view.p.to ?? bookings.newest);
    if (view.choice.from !== from) view.choice.from = from;
    if (view.choice.to !== to) view.choice.to = to;
  });
  // Leaving the view closes its screen.
  $effect(() => () => void (app.periodOpen = false));

  // Wide windows: the period and Nominal/Real on the left, the view's own box beside them (Material: supporting pane);
  // the border is the one of Kategorisieren and the rule editor.
  let layoutEl = $state<HTMLElement | null>(null);
</script>

{#if app.periodOpen}
  <PeriodLayer {app} choice={view.choice} shown={view.p} {bookings} onapply={(c) => view.apply(c)} />
{/if}

<div class="layout" bind:this={layoutEl} style:--cols={app.tableView.split ? `${app.tableView.split}rem minmax(0, 1fr)` : undefined}>
<SplitHandle {app} container={layoutEl} />
<!-- Wide windows: the left column scrolls on its own when it doesn't fit, the categories beside it stay. -->
<div class="side">
<section class="box period" aria-label="Zeitraum">
  <!-- One field that opens "Zeitraum", ‹ › beside it (Material: what belongs together stands together). Its text never
       changes the width of anything (Vincent, 2026-12-08: buttons must not move); the exact dates are always under it. -->
  <div class="pick" class:wide>
    {#if wide}
      <!-- Wide: the choices are open below; here what they give, to move with ‹ ›. -->
      <div class="shown"><span class="muted">Zeitraum</span><span class="value" data-testid="period">{periodName(view.choice, view.p, view.step)}</span></div>
    {:else}
      <div class="field">
        <span id="period-label">Zeitraum</span>
        <button class="select" aria-haspopup="dialog" data-testid="period-field" aria-labelledby="period-label period-value" onclick={() => (app.periodOpen = true)}>
          <span class="value" id="period-value" data-testid="period">{periodName(view.choice, view.p, view.step)}</span><Icon name="expand" />
        </button>
      </div>
    {/if}
    <button class="icon-btn" aria-label="Zeitraum davor" disabled={!view.canBack} onclick={() => view.move(-1)}><Icon name="left" /></button>
    <button class="icon-btn" aria-label="Zeitraum danach" disabled={!view.canOn} onclick={() => view.move(1)}><Icon name="right" /></button>
    {#if wide && folded !== undefined}
      <button class="icon-btn fold" aria-label={folded ? 'Zeitraum aufklappen' : 'Zeitraum zuklappen'} aria-expanded={!folded} data-testid="period-fold" onclick={() => (folded = !folded)}><Icon name="expand" /></button>
    {/if}
  </div>
  <!-- The hint of "Letzte" on its own line under the dates, without brackets (Vincent, 2026-12-08). -->
  <small class="dates" class:flush={wide}><span data-testid="period-dates">{view.dates.range}</span>{#if view.dates.note}<span data-testid="period-note">{view.dates.note}</span>{/if}</small>
  {#if wide && !folded}
    <PeriodChoices bind:c={view.choice} bind:nText {bookings} onchange={() => (app.periodStep = 0)} />
  {/if}
  {@render totals?.()}
</section>

<section class="box inflation" class:after={inflationLast} aria-label="Inflation">
  <div class="row">
    <div class="btns" role="radiogroup" aria-label="Beträge">
      <button class="btn" class:filled={!view.real} role="radio" aria-checked={!view.real} onclick={() => (view.real = false)}>Nominal</button>
      <button class="btn" class:filled={view.real} role="radio" aria-checked={view.real} disabled={!ref} data-testid="real" onclick={() => (view.real = true)}>
        {ref ? `Real · Preise ${monthLabel(ref)}` : 'Real'}
      </button>
    </div>
    <button class="icon-btn" aria-label="Hilfe zu Inflation" aria-expanded={help} onclick={() => (help = !help)}><Icon name="help" /></button>
  </div>
  {#if help}
    <div class="help small" data-testid="cpi-help">
      <p>Real: Beträge in Preisen von {ref ? monthLabel(ref) : '–'}, umgerechnet mit dem Verbraucherpreisindex (Destatis, 2020 = 100). Der Index reicht bis {ref ? monthLabel(ref) : '–'}; spätere Monate rechnen mit dem letzten Wert.</p>
      <p>Neuere Werte: bei der Bundesbank die Zeitreihe {CPI_SERIES} als CSV laden und hier importieren.</p>
      <button class="btn" disabled={app.busy} onclick={() => cpiInput?.click()}><Icon name="upload" />Index importieren</button>
      <input bind:this={cpiInput} type="file" accept=".csv,text/csv" hidden data-testid="cpi-input" onchange={importCpi} />
    </div>
  {/if}
</section>
{#if wide}{@render picker?.()}{/if}
</div>
{@render children()}
</div>

<style>
  .layout {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .side {
    display: contents;
  }
  /* Diagramme on the phone: the chart right under the Zeitraum, Nominal/Real below it. */
  .after {
    order: 1;
  }
  /* The PC: the view takes the window's rest; the categories' box fills it and only the tree scrolls (Vincent,
     2026-12-11), under its column heads; the fields above it and "Exportieren" below stay. */
  @media (min-width: 600px) and (min-height: 480px) {
    .layout {
      flex: 1 1 0;
      min-height: 0;
    }
  }
  /* Wide windows (like Kategorisieren): the period and Nominal/Real on the left, the categories beside them. */
  @media (min-width: 1000px) {
    .layout {
      display: grid;
      grid-template-columns: var(--cols, minmax(0, 2fr) minmax(0, 3fr));
      grid-template-rows: minmax(0, 1fr);
      grid-template-areas: 'side list';
      align-items: start;
      position: relative;
    }
    .side {
      grid-area: side;
      align-self: stretch;
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-height: 0;
      overflow: auto;
      scrollbar-color: var(--md-outline) transparent;
    }
    .after {
      order: 0;
    }
    /* On a low window with the Zeitraum open the column scrolls; the picker never gets lower than some rows. */
    .layout :global(.picker) {
      flex: 1 0 18rem;
      min-height: 0;
    }
    .side > :global(.box:not(.picker)) {
      flex: none;
    }
    .layout > :global(.list) {
      grid-area: list;
      align-self: stretch;
    }
  }
  @media (min-width: 1400px) {
    .layout {
      grid-template-columns: var(--cols, minmax(0, 1fr) minmax(0, 2fr));
    }
  }
  @media (max-width: 599px) {
    .layout {
      gap: 8px;
    }
  }
  .pick {
    display: flex;
    align-items: flex-end;
    gap: 4px;
  }
  .pick .field {
    flex: 1;
    min-width: 0;
  }
  .pick > .icon-btn {
    flex: none;
    margin-bottom: 4px;
  }
  .pick.wide {
    align-items: center;
  }
  .pick.wide > .icon-btn {
    margin-bottom: 0;
  }
  .fold[aria-expanded='true'] :global(svg) {
    transform: rotate(180deg);
  }
  .shown {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .shown .value {
    font: var(--md-title-medium);
  }
  /* Under the name, not under a field: no inset. */
  .dates.flush {
    padding: 0;
  }
  /* The list of choices sits inside the box, without a second box around it. */
  .period :global(.opts) {
    padding: 0;
    background: transparent;
  }
  /* Looks like the "Werte" field: outlined, the value and the arrow of a drop-down. */
  .select {
    min-height: var(--md-field-height);
    padding: 0 8px 0 16px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
    background: transparent;
    display: flex;
    align-items: center;
    gap: 8px;
    font: inherit;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .select .value {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .select :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
    flex: none;
  }
  .select:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: -1px;
  }
  /* Material supporting text; room for two lines, so a longer hint moves nothing (Vincent, 2026-12-07). */
  .dates {
    margin-top: -8px;
    padding: 0 16px;
    min-height: 2rem;
    font-size: 0.75rem;
    line-height: 1rem;
    color: var(--md-on-surface-variant);
  }
  .dates span {
    display: block;
  }
  .help {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
  }
  p {
    margin: 0;
  }
  .small {
    font-size: var(--text-secondary);
  }
</style>
