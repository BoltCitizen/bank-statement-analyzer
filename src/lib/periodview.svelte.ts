import type { App } from './app.svelte';
import { deflator, latestMonth } from './cpi';
import { choicePeriod, dataStart, lastFullDay, normalizeChoice, periodDates, type Bookings, type PeriodChoice } from './stats';

const KEY = 'bsa.stats';

/** What Auswertung and Diagramme remember per device; the browser may refuse storage, then it is just not remembered. */
export function loadStatsView(): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
/** Each part writes only its own fields; the others' stay. */
export function saveStatsView(part: Record<string, unknown>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadStatsView(), ...part }));
  } catch {
    // not remembered
  }
}

/**
 * The Zeitraum and Nominal/Real, one setting for Auswertung and Diagramme (Vincent, 2027-01-02: "Dieselben Zeitbereiche
 * wie unter Auswertung"). Made by the view while it is set up (it holds effects); PeriodPanes.svelte shows it.
 */
export class PeriodView {
  // The kind of period with the settings of "Letzte" and "Von–Bis" (Vincent, 2026-12-08); chosen on "Zeitraum".
  choice = $state<PeriodChoice>(normalizeChoice({}));
  real = $state(false);

  constructor(private app: App) {
    const saved = loadStatsView();
    this.choice = normalizeChoice(saved);
    this.real = !!saved.real;
    $effect(() => saveStatsView({ real: this.real, ...$state.snapshot(this.choice) }));
  }

  // Where ‹ › stand (app.periodStep): kept while the app is open, so coming back shows the same period (Vincent,
  // 2026-12-08: "Es soll bei der letzten Ansicht bleiben"). The kind of period and its settings are kept per device.
  readonly step = $derived.by(() => this.app.periodStep);

  // Periods count from the newest booking, so the first view is never empty because a month just began.
  readonly bookings = $derived.by<Bookings>(() => {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const newest = this.app.transactions[0]?.date ?? today;
    const first = this.app.transactions.at(-1)?.date ?? today;
    return { newest, first, start: dataStart(first, this.app.imported), full: lastFullDay(newest, this.app.imported, today) };
  });
  readonly p = $derived.by(() => choicePeriod(this.choice, this.bookings, this.step));
  readonly dates = $derived.by(() => periodDates(this.choice, this.p, this.bookings));
  // Only periods with bookings can be chosen (Vincent, 2026-12-08): ‹ › stop at the period holding the first or the
  // newest booking.
  readonly canBack = $derived.by(() => this.choice.kind !== 'all' && !!this.p.from && this.p.from > this.bookings.first);
  readonly canOn = $derived.by(() => this.choice.kind !== 'all' && !!this.p.to && this.p.to < this.bookings.newest);

  /** The index month of "Real". */
  readonly ref = $derived.by(() => latestMonth(this.app.cpi));
  readonly deflate = $derived.by(() => (this.real && this.ref ? deflator(this.app.cpi, this.ref) : undefined));

  apply(c: PeriodChoice): void {
    this.choice = c;
    this.app.periodStep = 0;
    this.app.periodOpen = false;
  }
  // ‹ ›: Von–Bis takes the moved dates as its own, so its fields show them; the others keep a step until the app closes.
  move(d: number): void {
    if (this.choice.kind !== 'range') return void (this.app.periodStep += d);
    const q = choicePeriod(this.choice, this.bookings, d);
    this.choice.from = q.from!;
    this.choice.to = q.to!;
  }
}
