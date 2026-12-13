<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { KEY } from '../lib/shortcuts';
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import TxTable from './TxTable.svelte';
  import { untrack } from 'svelte';
  import { parseCondition } from '../lib/rules/parse';
  /**
   * A rule's transactions on their own screen (Vincent, 2026-12-09: "pro Regel kann man schnell alle Umsätze im
   * bekannten Viewer ganzbildschirm sehen und wieder zurück zur Regelliste gehen"), from the count button at the end of
   * its row in the rule table. The shared table lists every transaction its condition matches; the column "Regel" says
   * which rule (or "Manuell") decides each. It marks like every list; "Details" shows one. The back arrow, the back
   * gesture and Escape return to the rule table.
   */
  let { app }: { app: App } = $props();

  // A proposal of "Regel möglich" (Vincent, 2026-12-10) shows what its condition matches, under the editor's title.
  const open = untrack(() => app.ruleTxOpen!);
  const proposal = typeof open === 'string' ? null : open;
  const id = typeof open === 'string' ? open : '';
  const rule = $derived(app.rules.find((r) => r.entry.rule === id));
  const proposed = proposal ? parseCondition(proposal.when) : null;
  const rows = $derived(proposed ? app.conditionMatches(proposed) : rule?.node ? app.conditionMatches(rule.node) : []);
  const nr = $derived(app.ruleNumbers.get(id));

  let chosen = $state<Set<string> | null>(null);
  function toggle(tx: string) {
    const next = new Set(chosen ?? []);
    if (next.has(tx)) next.delete(tx);
    else next.add(tx);
    chosen = next.size ? next : null;
  }
  // A rule deleted meanwhile (e.g. by "Rückgängig") closes its screen.
  $effect(() => {
    if (!rule && !proposal) app.ruleTxOpen = null;
  });
  const decides = $derived(app.ruleCounts.get(id) ?? 0);
  // A proposal: how many have no category yet, like the editor's head.
  const open_ = $derived(rows.filter((t) => !app.effective.get(t.id)).length);
  const status = $derived(
    proposal ? (open_ ? `${open_} davon ohne Kategorie.` : '') : rows.length === decides ? '' : `Die Regel entscheidet ${decides} davon; die Spalte „Regel“ zeigt, wer die anderen entscheidet.`,
  );
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="ruletx-title">
  <header>
    <button class="icon-btn" aria-label="Zurück" onclick={() => (app.ruleTxOpen = null)}><Icon name="back" /></button>
    <h1 id="ruletx-title">{proposal ? 'Neue Regel' : `Regel ${nr ?? ''}`} · <span class="num">{rows.length}</span> {rows.length === 1 ? 'Umsatz' : 'Umsätze'}</h1>
  </header>
  <div class="content">
    {#if rows.length}
      <div class="txs fill">
        <TxTable {app} {rows} ctx={app.rowContext} sel={chosen} {toggle} setSel={(next) => (chosen = next)} testid="ruletx" />
      </div>
    {:else}
      <p class="muted">Die Bedingung passt auf keinen Umsatz.</p>
    {/if}
  </div>
  <DialogFooter full {status} testid="ruletx-status">
    <button class="btn" aria-keyshortcuts={KEY.details} disabled={chosen?.size !== 1} onclick={() => chosen && (app.picking = [...chosen][0]!)}><Mn text="Details" k={KEY.details} /></button>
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
    width: 100%;
  }
  p {
    margin: 0;
    padding: 8px 0;
  }
  .txs {
    margin: 0 -16px;
  }
</style>
