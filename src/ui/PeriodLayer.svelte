<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import PeriodChoices from './PeriodChoices.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import type { App } from '../lib/app.svelte';
  import { untrack } from 'svelte';
  import type { Bookings, PeriodChoice } from '../lib/stats';
  /**
   * "Zeitraum" (Vincent, 2026-12-08: the period is chosen on its own screen, the phone's full screen, a dialog on
   * narrower PC windows; from 1000 px the same list stays open in Auswertung's left pane). Only "Übernehmen" applies;
   * ✕ and the back gesture discard.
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
  const nOk = $derived(/^\d+$/.test(nText.trim()) && Number(nText) >= 1);
  const status = $derived(draft.kind === 'last' && !nOk ? 'Anzahl fehlt.' : draft.kind === 'range' && (!draft.from || !draft.to) ? 'Von und Bis fehlen.' : '');

  function apply() {
    if (status) return;
    // Von–Bis keeps its own dates only when chosen; otherwise it starts again from the period shown next time.
    const c = $state.snapshot(draft) as PeriodChoice;
    onapply(c.kind === 'range' ? c : { ...c, from: choice.from, to: choice.to });
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="period-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.periodOpen = false)}><Icon name="close" /></button>
    <h1 id="period-title">Zeitraum</h1>
  </header>
  <div class="content">
    <PeriodChoices bind:c={draft} bind:nText {bookings} />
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
