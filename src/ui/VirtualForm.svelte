<script lang="ts">
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { parseAmountInput } from '../lib/rules/chips';
  let { app }: { app: App } = $props();

  // The form works on a copy taken when it opens.
  const vid = untrack(() => app.editingVirtual ?? '');
  const cur = untrack(() => (vid ? app.transactions.find((t) => t.id === vid) : undefined));
  const entry = untrack(() => (vid ? app.folder?.state.virtual.get(vid) : undefined));
  let date = $state(cur?.date ?? new Date().toISOString().slice(0, 10));
  let income = $state((cur?.amountCents ?? -1) > 0);
  let amount = $state(cur ? (Math.abs(cur.amountCents) / 100).toFixed(2).replace('.', ',') : '');
  let party = $state(cur ? (cur.amountCents < 0 ? cur.payee : cur.payer) : '');
  let purpose = $state(cur?.purpose ?? '');
  let comment = $state(entry?.comment ?? '');
  let expected = $state(cur?.pending ?? false);

  const value = $derived(parseAmountInput(amount));
  const problem = $derived(
    !date ? 'Datum fehlt.' : value === null ? 'Betrag fehlt oder ist keine Zahl.' : value === 0 ? 'Betrag ist 0.' : !party.trim() && !purpose.trim() ? 'Partei oder Verwendungszweck fehlt.' : null,
  );

  async function save() {
    if (problem || value === null) return;
    const cents = Math.round(Math.abs(value) * 100) * (income ? 1 : -1);
    await app.saveVirtual({ vid, date, cents, party, purpose, comment, expected });
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="virtual-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.editingVirtual = null)}>✕</button>
    <h1 id="virtual-title">{vid ? 'Umsatz ändern' : 'Neuer Umsatz'}</h1>
  </header>
  <div class="content">
    <section class="box">
      <div class="btns" role="radiogroup" aria-label="Richtung">
        <button class="btn" class:filled={!income} role="radio" aria-checked={!income} onclick={() => (income = false)}>Ausgabe</button>
        <button class="btn" class:filled={income} role="radio" aria-checked={income} onclick={() => (income = true)}>Einnahme</button>
      </div>
      <label class="field"><span>Betrag in €</span><input class="num" inputmode="decimal" bind:value={amount} autocomplete="off" /></label>
      <label class="field"><span>Datum</span><input type="date" bind:value={date} /></label>
      <label class="field"><span>{income ? 'Von' : 'An'}</span><input bind:value={party} autocomplete="off" /></label>
      <label class="field"><span>Verwendungszweck</span><input bind:value={purpose} autocomplete="off" /></label>
      <label class="field"><span>Notiz</span><input bind:value={comment} autocomplete="off" /></label>
      <label class="check"><input type="checkbox" bind:checked={expected} /> Erwartet (noch nicht gebucht)</label>
    </section>
  </div>
  <footer>
    <p class="problem" role="status">{problem ?? ''}</p>
    <button class="btn filled" disabled={!!problem || app.busy} onclick={save}>Speichern</button>
  </footer>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 11;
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
  .check {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
  }
  .check input {
    width: 24px;
    height: 24px;
  }
  footer {
    padding: 8px 16px calc(8px + env(safe-area-inset-bottom));
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .problem {
    margin: 0;
    min-height: 1.5rem;
    color: var(--md-on-surface-variant);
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
