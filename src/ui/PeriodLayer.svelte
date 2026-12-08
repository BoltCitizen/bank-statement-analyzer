<script lang="ts">
  import DateField from './DateField.svelte';
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import type { App } from '../lib/app.svelte';
  import { untrack } from 'svelte';
  import { END_LABELS, KIND_NAMES, LAST_ENDS, LAST_UNITS, choicePeriod, fitEnd, dmy, periodDates, type Bookings, type CalendarKind, type LastUnit, type PeriodChoice } from '../lib/stats';
  /**
   * "Zeitraum" (Vincent, 2026-12-08: the period is chosen on its own screen, the phone's full screen, a dialog on the
   * PC). One list of choices, each with the value it gives; the fields of "Letzte" and "Von–Bis" always stand there,
   * so nothing moves, and using one chooses its row. Only "Übernehmen" applies; ✕ and the back gesture discard.
   */
  let {
    app,
    choice,
    shown,
    bookings,
    onapply,
  }: {
    app: App;
    choice: PeriodChoice;
    /** The period shown now: Von–Bis starts from it while its dates are not set. */
    shown: { from: string | null; to: string | null };
    bookings: Bookings;
    onapply: (c: PeriodChoice) => void;
  } = $props();

  const uid = $props.id();
  const clamp = (d: string) => (d < bookings.first ? bookings.first : d > bookings.newest ? bookings.newest : d);
  // A copy to change; the view below changes only on "Übernehmen".
  let draft = $state<PeriodChoice>(
    untrack(() => ({
      ...$state.snapshot(choice),
      from: choice.from || clamp(shown.from ?? bookings.first),
      to: choice.to || clamp(shown.to ?? bookings.newest),
    })),
  );
  let nText = $state(untrack(() => String(choice.last.n)));
  const n = $derived(/^\d+$/.test(nText.trim()) && Number(nText) >= 1 ? Number(nText) : null);
  const ready = $derived<PeriodChoice>({ ...draft, last: { ...draft.last, n: n ?? 1 } });
  const lastDates = $derived(periodDates({ ...ready, kind: 'last' }, choicePeriod({ ...ready, kind: 'last' }, bookings), bookings));
  const status = $derived(draft.kind === 'last' && n === null ? 'Anzahl fehlt.' : draft.kind === 'range' && (!draft.from || !draft.to) ? 'Von und Bis fehlen.' : '');
  const calendar: CalendarKind[] = ['week', 'month', 'quarter', 'year'];
  const value = (k: CalendarKind) => choicePeriod({ ...draft, kind: k }, bookings).label;

  function setUnit(u: LastUnit) {
    draft.last.unit = u;
    // No end coarser than the unit (Vincent, 2026-12-08): a coarser one becomes the unit's own; it shows in its field.
    draft.last.end = fitEnd(u, draft.last.end);
    draft.kind = 'last';
  }
  function apply() {
    if (status) return;
    // Von–Bis keeps its own dates only when chosen; otherwise it starts again from the period shown next time.
    const c = $state.snapshot(ready);
    onapply(c.kind === 'range' ? c : { ...c, from: choice.from, to: choice.to });
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="period-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.periodOpen = false)}><Icon name="close" /></button>
    <h1 id="period-title">Zeitraum</h1>
  </header>
  <div class="content">
    <div class="box opts" role="radiogroup" aria-label="Zeitraum">
      <!-- Each row is named by its choice; the value it gives describes it. -->
      <label class="opt">
        <input type="radio" name="period" value="all" aria-label="Alles" aria-describedby="{uid}-all" bind:group={draft.kind} />
        <span>Alles</span>
        <span class="val num" id="{uid}-all">{dmy(bookings.first)} – {dmy(bookings.newest)}</span>
      </label>
      {#each calendar as k (k)}
        <label class="opt">
          <input type="radio" name="period" value={k} aria-label={KIND_NAMES[k]} aria-describedby="{uid}-{k}" bind:group={draft.kind} />
          <span>{KIND_NAMES[k]}</span>
          <span class="val num" id="{uid}-{k}">{value(k)}</span>
        </label>
      {/each}
      <div class="opt sub-head">
        <input id="{uid}-last" type="radio" name="period" value="last" bind:group={draft.kind} />
        <label for="{uid}-last">Letzte</label>
        <span class="inline">
          <input class="count num" type="text" inputmode="numeric" autocomplete="off" aria-label="Anzahl" aria-invalid={n === null} bind:value={nText} onfocus={() => (draft.kind = 'last')} data-testid="last-n" />
          <select aria-label="Einheit" value={draft.last.unit} onfocus={() => (draft.kind = 'last')} onchange={(e) => setUnit(e.currentTarget.value as LastUnit)} data-testid="last-unit">
            {#each LAST_UNITS as [u, , many] (u)}<option value={u}>{many}</option>{/each}
          </select>
        </span>
      </div>
      <div class="sub">
        <div class="field">
          <label for="{uid}-end">Endet</label>
          <select id="{uid}-end" bind:value={draft.last.end} onfocus={() => (draft.kind = 'last')} data-testid="last-end">
            {#each LAST_ENDS[draft.last.unit] as e (e)}<option value={e}>{END_LABELS[e]}</option>{/each}
          </select>
          <small data-testid="last-dates">{lastDates}</small>
        </div>
      </div>
      <label class="opt sub-head">
        <input type="radio" name="period" value="range" bind:group={draft.kind} />
        <span>Von–Bis</span>
        <span></span>
      </label>
      <div class="sub last">
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="dates" onfocusin={() => (draft.kind = 'range')}>
          <DateField label="Von" value={draft.from} min={bookings.first} max={bookings.newest} onchange={(v) => ((draft.from = v), (draft.kind = 'range'))} />
          <DateField label="Bis" value={draft.to} min={bookings.first} max={bookings.newest} onchange={(v) => ((draft.to = v), (draft.kind = 'range'))} />
        </div>
      </div>
    </div>
  </div>
  <DialogFooter {status}>
    <button class="btn filled" aria-keyshortcuts={primary(KEY.adopt)} title="Strg+Enter" disabled={!!status} onclick={apply}><Mn text="Übernehmen" k={KEY.adopt} /></button>
  </DialogFooter>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 10;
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
  .opts {
    gap: 0;
    padding: 4px 12px;
  }
  /* A row of the list: the choice left, the value it gives at the right edge (App-Präferenzen). */
  .opt {
    display: grid;
    grid-template-columns: 32px auto minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    min-height: 56px;
    padding: 0 4px;
    border-bottom: 1px solid var(--md-outline-variant);
    cursor: pointer;
  }
  .opt.sub-head {
    border-bottom: none;
  }
  .opt input[type='radio'] {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--md-primary);
  }
  .val {
    text-align: right;
    color: var(--md-on-surface-variant);
    overflow-wrap: anywhere;
  }
  .inline {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .count,
  .inline select {
    min-height: 48px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
    background: transparent;
    font: inherit;
    color: inherit;
  }
  .count {
    width: 4.5rem;
    padding: 0 12px;
  }
  .count[aria-invalid='true'] {
    border-color: var(--md-error);
  }
  .inline select {
    padding: 0 12px;
  }
  .count:focus,
  .inline select:focus {
    outline: 2px solid var(--md-primary);
    outline-offset: -1px;
  }
  .sub {
    padding: 0 4px 12px 44px;
    border-bottom: 1px solid var(--md-outline-variant);
  }
  .sub.last {
    border-bottom: none;
  }
  .sub .field small {
    padding: 0;
    min-height: 2rem;
  }
  .dates {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .dates :global(.field) {
    flex: 1 1 9.5rem;
    min-width: 0;
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(720px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
    }
  }
</style>
