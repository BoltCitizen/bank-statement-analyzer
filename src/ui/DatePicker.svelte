<script lang="ts">
  import Icon from './Icon.svelte';
  import { datePick, type DateRequest } from '../lib/datepick.svelte';
  import { onMount, tick, untrack } from 'svelte';
  /**
   * "Datum wählen": the app's own calendar for every date field (Material's modal date picker; the phone's full screen
   * and on the PC the box of the dialogs, like "Kategorie wählen"). A tap on a day takes it at once and closes, like a
   * category in "Kategorie wählen" (Vincent, 2026-12-07: no second tap). A field that knows the dates with bookings
   * (Von and Bis alike) offers "Erster verfügbarer Tag" and "Letzter verfügbarer Tag" (Vincent, 2026-12-08: "Heute"
   * was mostly greyed out there), any other one "Heute", greyed out outside the dates it allows. Weeks start on
   * Monday. No "Löschen" (Vincent, 2026-12-08): the field itself is emptied by deleting its text.
   */
  let { req }: { req: DateRequest } = $props();

  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const now = new Date();
  const today = iso(now.getFullYear(), now.getMonth(), now.getDate());
  const dmy = (d: string) => (d ? d.split('-').reverse().join('.') : '–');
  const inRange = (d: string) => (!req.min || d >= req.min) && (!req.max || d <= req.max);
  const clamp = (d: string) => (req.min && d < req.min ? req.min : req.max && d > req.max ? req.max : d);
  const parts = (d: string) => [Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))] as const;
  const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  /** The same day n days or months later, kept inside the allowed dates. */
  function move(d: string, days: number, months = 0): string {
    const [y, m, day] = parts(d);
    const t = new Date(Date.UTC(y, m + months, 1));
    const ny = t.getUTCFullYear();
    const nm = t.getUTCMonth();
    const base = Date.UTC(ny, nm, Math.min(day, daysIn(ny, nm))) + days * 86_400_000;
    return clamp(new Date(base).toISOString().slice(0, 10));
  }

  // The day with the focus; its month is the one shown.
  let cursor = $state(untrack(() => clamp(req.value || today)));
  const year = $derived(parts(cursor)[0]);
  const month = $derived(parts(cursor)[1]);
  const lead = $derived((new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7);
  const days = $derived(Array.from({ length: daysIn(year, month) }, (_, i) => iso(year, month, i + 1)));
  const minY = $derived(req.min ? parts(req.min)[0] : Math.min(parts(today)[0], year) - 10);
  const maxY = $derived(req.max ? parts(req.max)[0] : Math.max(parts(today)[0], year) + 5);
  const years = $derived(Array.from({ length: maxY - minY + 1 }, (_, i) => minY + i));
  const canBack = $derived(!req.min || iso(year, month, 1) > req.min);
  const canOn = $derived(!req.max || iso(year, month, daysIn(year, month)) < req.max);
  const label = (d: string) => {
    const [y, m, day] = parts(d);
    return `${DAYS[(new Date(Date.UTC(y, m, day)).getUTCDay() + 6) % 7]}, ${day}. ${MONTHS[m]} ${y}`;
  };
  let grid = $state<HTMLElement>();

  function choose(d: string) {
    if (!inRange(d)) return;
    req.pick(d);
    datePick.req = null;
  }
  async function focusCursor() {
    await tick();
    grid?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }
  function onKey(e: KeyboardEvent) {
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [-7, 0], ArrowDown: [7, 0], PageUp: [0, -1], PageDown: [0, 1] };
    const wd = (new Date(Date.UTC(...parts(cursor))).getUTCDay() + 6) % 7;
    const s = e.key === 'Home' ? [-wd, 0] : e.key === 'End' ? [6 - wd, 0] : step[e.key];
    if (!s || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    cursor = move(cursor, s[0]!, s[1]!);
    void focusCursor();
  }
  onMount(() => void focusCursor());
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="date-title" data-testid="date-picker">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (datePick.req = null)}><Icon name="close" /></button>
    <h1 id="date-title">Datum wählen</h1>
  </header>
  <div class="content">
    <p class="now">{req.label}: <span class="num">{dmy(req.value)}</span></p>
    <div class="btns">
      {#if req.first && req.last}
        <button class="btn" type="button" disabled={!inRange(req.first)} onclick={() => choose(req.first!)}>Erster verfügbarer Tag</button>
        <button class="btn" type="button" disabled={!inRange(req.last)} onclick={() => choose(req.last!)}>Letzter verfügbarer Tag</button>
      {:else}
        <button class="btn" type="button" disabled={!inRange(today)} onclick={() => choose(today)}>Heute</button>
      {/if}
    </div>
    <div class="month">
      <select aria-label="Monat" value={month} onchange={(e) => (cursor = move(iso(year, Number(e.currentTarget.value), 1), parts(cursor)[2] - 1))}>
        {#each MONTHS as name, i (i)}<option value={i}>{name}</option>{/each}
      </select>
      <select aria-label="Jahr" value={year} onchange={(e) => (cursor = move(iso(Number(e.currentTarget.value), month, 1), parts(cursor)[2] - 1))}>
        {#each years as y (y)}<option value={y}>{y}</option>{/each}
      </select>
      <span class="spacer"></span>
      <button class="icon-btn" type="button" aria-label="Monat davor" disabled={!canBack} onclick={() => (cursor = move(cursor, 0, -1))}><Icon name="left" /></button>
      <button class="icon-btn" type="button" aria-label="Monat danach" disabled={!canOn} onclick={() => (cursor = move(cursor, 0, 1))}><Icon name="right" /></button>
    </div>
    <div class="week" aria-hidden="true">
      {#each DAYS as d (d)}<span>{d.slice(0, 2)}</span>{/each}
    </div>
    <div class="days" role="group" aria-label="{MONTHS[month]} {year}" bind:this={grid}>
      {#each days as d, i (d)}
        <button
          type="button"
          class="day num"
          class:sel={d === req.value}
          style:grid-column-start={i === 0 ? lead + 1 : undefined}
          data-day={d}
          tabindex={d === cursor ? 0 : -1}
          aria-label={label(d)}
          aria-pressed={d === req.value}
          aria-current={d === today ? 'date' : undefined}
          disabled={!inRange(d)}
          onkeydown={onKey}
          onclick={() => choose(d)}>{Number(d.slice(8))}</button
        >
      {/each}
    </div>
  </div>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 20;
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
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 480px;
    width: 100%;
    margin: 0 auto;
  }
  .now {
    margin: 0;
    color: var(--md-on-surface-variant);
  }
  .month {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .month select {
    min-height: 40px;
    padding: 0 8px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
    background: transparent;
    font: var(--md-label-large);
    color: inherit;
  }
  .spacer {
    flex: 1;
  }
  .week,
  .days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    justify-items: center;
  }
  .week span {
    font: var(--md-body-small);
    color: var(--md-on-surface-variant);
    line-height: 32px;
  }
  .day {
    width: 40px;
    height: 40px;
    margin: 4px 0;
    border-radius: var(--md-shape-full);
    border: 1px solid transparent;
    background: transparent;
    color: inherit;
    font: var(--md-body-large);
    cursor: pointer;
  }
  .day[aria-current='date'] {
    border-color: var(--md-primary);
    color: var(--md-primary);
  }
  .day.sel {
    background: var(--md-primary);
    color: var(--md-on-primary);
  }
  .day:disabled {
    opacity: 0.38;
    cursor: default;
  }
  .day:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: 2px;
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(720px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
  }
</style>
