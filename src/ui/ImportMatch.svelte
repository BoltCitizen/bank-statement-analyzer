<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { counterparty } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import { parseDate } from '../lib/dkb/statement';
  let { app }: { app: App } = $props();
  const open = $derived(app.pendingImport?.open ?? []);
  // undefined = not decided yet, null = new transaction, string = existing id
  let choices = $state<(string | null | undefined)[]>([]);
  $effect(() => {
    choices = open.map(() => undefined);
  });
  const taken = $derived(new Set(choices.filter((c): c is string => typeof c === 'string')));
  const done = $derived(choices.length === open.length && choices.every((c) => c !== undefined));
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="match-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => app.cancelImport()}><Icon name="close" /></button>
    <h1 id="match-title">Zuordnen</h1>
  </header>
  <div class="content">
    {#each open as o, i (o.row.key)}
      <section class="box">
        <div class="row pair">
          <span>{o.raw['Zahlungsempfänger*in'] || o.raw['Zahlungspflichtige*r']}</span>
          <span class="num">{o.raw['Betrag (€)']} €</span>
        </div>
        <span class="muted">{formatDate(parseDate(o.raw['Buchungsdatum'] ?? ''))} · {o.raw['Verwendungszweck']}</span>
        <div class="btns">
          {#each o.candidates as c (c.id)}
            <button
              class="btn choice"
              class:filled={choices[i] === c.id}
              disabled={taken.has(c.id) && choices[i] !== c.id}
              onclick={() => (choices[i] = c.id)}
            >
              Wie {counterparty(c)} · {formatDate(c.date)} · <span class="num" class:income={c.amountCents > 0}>{formatCents(c.amountCents)}</span>
            </button>
          {/each}
          <button class="btn choice" class:filled={choices[i] === null} onclick={() => (choices[i] = null)}>Neuer Umsatz</button>
        </div>
      </section>
    {/each}
  </div>
  <DialogFooter>
    <button class="btn filled" aria-keyshortcuts={primary(KEY.importCsv)} title="Strg+Enter" disabled={!done || app.busy} onclick={() => app.finishImport(choices as (string | null)[])}><Mn text="Importieren" k={KEY.importCsv} /></button>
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
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  .choice {
    text-align: left;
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
