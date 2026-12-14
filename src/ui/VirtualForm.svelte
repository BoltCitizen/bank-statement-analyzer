<script lang="ts">
  import NoteField from './NoteField.svelte';
  import CategoryField from './CategoryField.svelte';
  import DateField from './DateField.svelte';
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import { untrack } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { parseAmountInput } from '../lib/rules/chips';
  let { app }: { app: App } = $props();

  /**
   * "+ Virtuell" (Start, a category's screen) and "Ändern" (the selection's list "Virtuell"). The field "Kategorie" sets
   * its manual category in the same step (Vincent, 2026-12-11): from a category's screen it holds that category, a level
   * that can't be chosen opens "Kategorie wählen" there; changing one shows its own. The date starts empty (Vincent,
   * 2026-12-11: "Gar nicht vorbelegt").
   */
  // The form works on a copy taken when it opens.
  const vid = untrack(() => app.editingVirtual ?? '');
  const cur = untrack(() => (vid ? app.transactions.find((t) => t.id === vid) : undefined));
  const entry = untrack(() => (vid ? app.folder?.state.virtual.get(vid) : undefined));
  const from = untrack(() => (vid ? null : app.virtualFrom));
  let category = $state<string | null | undefined>(untrack(() => (vid ? (app.folder?.state.tx.get(vid)?.category ?? undefined) : from?.category)));
  let newVorgang = $state(false);
  const level = from?.level ? { node: from.level, text: '' } : undefined;
  let date = $state(cur?.date ?? '');
  let income = $state((cur?.amountCents ?? -1) > 0);
  let amount = $state(cur ? (Math.abs(cur.amountCents) / 100).toFixed(2).replace('.', ',') : '');
  let party = $state(cur ? (cur.amountCents < 0 ? cur.payee : cur.payer) : '');
  let purpose = $state(cur?.purpose ?? '');
  let comment = $state(entry?.comment ?? '');

  const value = $derived(parseAmountInput(amount));
  const problem = $derived(
    !date ? 'Datum fehlt.' : value === null ? 'Betrag fehlt oder ist keine Zahl.' : value === 0 ? 'Betrag ist 0.' : !party.trim() && !purpose.trim() ? 'Partei oder Verwendungszweck fehlt.' : null,
  );

  async function save() {
    if (problem || value === null) return;
    const cents = Math.round(Math.abs(value) * 100) * (income ? 1 : -1);
    await app.saveVirtual({ vid, date, cents, party, purpose, comment, category, vorgang: newVorgang });
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="virtual-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => ((app.editingVirtual = null), (app.virtualFrom = null))}><Icon name="close" /></button>
    <h1 id="virtual-title">{vid ? 'Virtuellen Umsatz ändern' : 'Neuer virtueller Umsatz'}</h1>
  </header>
  <div class="content">
    <section class="box">
      <div class="btns" role="radiogroup" aria-label="Richtung">
        <button class="btn" class:filled={!income} role="radio" aria-checked={!income} onclick={() => (income = false)}>Ausgabe</button>
        <button class="btn" class:filled={income} role="radio" aria-checked={income} onclick={() => (income = true)}>Einnahme</button>
      </div>
      <label class="field"><span>Betrag in €</span><input class="num" inputmode="decimal" bind:value={amount} autocomplete="off" /></label>
      <DateField label="Datum" bind:value={date} />
      <label class="field"><span>{income ? 'Von' : 'An'}</span><input bind:value={party} autocomplete="off" /></label>
      <label class="field"><span>Verwendungszweck</span><input bind:value={purpose} autocomplete="off" /></label>
      <!-- Kategorie, then Kommentar: the order of "Manuell" and the rule editor (CategoryFields). -->
      <CategoryField {app} bind:category bind:newVorgang allowNone archived {level} />
      <NoteField label="Kommentar" bind:value={comment} />
    </section>
  </div>
  <DialogFooter status={problem ?? ''}>
    <button class="btn filled" aria-keyshortcuts={primary(KEY.save)} title="Strg+Enter" disabled={!!problem || app.busy} onclick={save}><Mn text="Speichern" k={KEY.save} /></button>
  </DialogFooter>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 13;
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
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
  }
</style>
