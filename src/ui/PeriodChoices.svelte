<script lang="ts">
  import DateField from './DateField.svelte';
  import Icon from './Icon.svelte';
  import { info } from '../lib/info.svelte';
  import { showDate } from '../lib/format';
  import { LAST_ENDS, LAST_UNITS, choicePeriod, endHelp, endLabel, fitEnd, periodDates, type Bookings, type LastUnit, type PeriodChoice } from '../lib/stats';
  /**
   * The choices of "Zeitraum" (Vincent, 2026-12-08): Alles, "Letzte x" with "Endet", Von–Bis, each with the value it
   * gives. The fields always stand there, so nothing moves, and using one chooses its row. One list for the screen
   * "Zeitraum" (phone, narrow windows) and the open left pane of Auswertung on wide windows (Vincent, 2026-12-08:
   * "am Laptop braucht Zeitraum nicht noch ein Untermenü"). It changes c in place and calls onchange after each change.
   */
  let {
    c = $bindable(),
    nText = $bindable(),
    bookings,
    onchange,
  }: {
    c: PeriodChoice;
    /** The count as typed; c.last.n takes it only while it is a number from 1. */
    nText: string;
    bookings: Bookings;
    onchange?: () => void;
  } = $props();

  const uid = $props.id();
  const n = $derived(/^\d+$/.test(nText.trim()) && Number(nText) >= 1 ? Number(nText) : null);
  // What "Letzte" gives, shown like the dates of "Alles" (Vincent, 2026-12-08: normal size, coherent).
  const lastShown = $derived.by(() => {
    const l = { ...c, kind: 'last' as const, last: { ...c.last, n: n ?? 1 } };
    const p = choicePeriod(l, bookings);
    return periodDates(l, p, bookings);
  });
  function explain() {
    info.req = {
      title: 'Endet',
      intro: '„Letzte“ zählt von diesem Tag an zurück. Es endet immer bei deinen Daten, nie beim heutigen Datum. Vollständig heißt: deine Daten reichen bis einschließlich zum letzten Tag (Sonntag, Monatsende, 31. Dezember).',
      items: endHelp(bookings),
    };
  }
  const changed = () => onchange?.();

  function setUnit(u: LastUnit) {
    c.last.unit = u;
    // No end coarser than the unit (Vincent, 2026-12-08): a coarser one becomes the unit's own; it shows in its field.
    c.last.end = fitEnd(u, c.last.end);
    c.kind = 'last';
    changed();
  }
  function setN() {
    if (n !== null) c.last.n = n;
    c.kind = 'last';
    changed();
  }
</script>

<div class="box opts" role="radiogroup" aria-label="Zeitraum">
  <!-- Each row is named by its choice; the value it gives describes it. -->
  <label class="opt">
    <input type="radio" name="period-{uid}" value="all" aria-label="Alles" aria-describedby="{uid}-all" bind:group={c.kind} onchange={changed} />
    <span>Alles</span>
    <span class="val num" id="{uid}-all">{showDate(bookings.first)} – {showDate(bookings.newest)}</span>
  </label>
  <div class="opt sub-head">
    <input id="{uid}-last" type="radio" name="period-{uid}" value="last" bind:group={c.kind} onchange={changed} />
    <label for="{uid}-last">Letzte</label>
    <span class="inline">
      <input class="count num" type="text" inputmode="numeric" autocomplete="off" aria-label="Anzahl" aria-invalid={n === null} bind:value={nText} oninput={setN} onfocus={() => c.kind !== 'last' && ((c.kind = 'last'), changed())} data-testid="last-n" />
      <select aria-label="Einheit" value={c.last.unit} onfocus={() => c.kind !== 'last' && ((c.kind = 'last'), changed())} onchange={(e) => setUnit(e.currentTarget.value as LastUnit)} data-testid="last-unit">
        {#each LAST_UNITS as [u, , many] (u)}<option value={u}>{many}</option>{/each}
      </select>
    </span>
  </div>
  <div class="sub">
    <div class="field">
      <span class="end-head">
        <label for="{uid}-end">Endet</label>
        <!-- Vincent asked for this ⓘ (2026-12-08): what "vollständig" means, on his data. -->
        <button class="icon-btn info" type="button" aria-label="Erklärung zu Endet" aria-haspopup="dialog" onclick={explain}><Icon name="info" /></button>
      </span>
      <select id="{uid}-end" bind:value={c.last.end} onfocus={() => c.kind !== 'last' && ((c.kind = 'last'), changed())} onchange={changed} data-testid="last-end">
        {#each LAST_ENDS[c.last.unit] as e (e)}<option value={e}>{endLabel(e, bookings)}</option>{/each}
      </select>
    </div>
    <!-- The hint stands on its own line under the dates, without brackets (Vincent, 2026-12-08). -->
    <p class="val result"><span class="num" data-testid="last-dates">{lastShown.range}</span>{#if lastShown.note}<span data-testid="last-note">{lastShown.note}</span>{/if}</p>
  </div>
  <label class="opt sub-head">
    <input type="radio" name="period-{uid}" value="range" bind:group={c.kind} onchange={changed} />
    <span>Von–Bis</span>
    <span></span>
  </label>
  <div class="sub last">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="dates" onfocusin={() => c.kind !== 'range' && ((c.kind = 'range'), changed())}>
      <DateField label="Von" value={c.from} min={bookings.first} max={bookings.newest} first={bookings.first} last={bookings.newest} onchange={(v) => ((c.from = v), (c.kind = 'range'), changed())} />
      <DateField label="Bis" value={c.to} min={bookings.first} max={bookings.newest} first={bookings.first} last={bookings.newest} onchange={(v) => ((c.to = v), (c.kind = 'range'), changed())} />
    </div>
  </div>
</div>

<style>
  /* Each choice and the dates it gives stay together (Vincent, 2026-12-08): as wide as a label/value pair
     (--pair-w), plus the radio's column and the padding; narrower windows (the phone) are unchanged. */
  .opts {
    gap: 0;
    padding: 4px 12px;
    max-width: calc(var(--pair-w) + 72px);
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
  .end-head {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  /* The ⓘ sits on the label's line without making it taller. */
  .info {
    margin: -12px 0;
    color: var(--md-on-surface-variant);
  }
  /* Room for two lines, so a longer hint moves nothing. */
  .result {
    margin: 8px 0 0;
    min-height: 3rem;
  }
  .result span {
    display: block;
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
</style>
