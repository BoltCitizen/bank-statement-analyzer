<script lang="ts">
  /** The figures of a set of transactions, the same under "Info" and "Gruppe" (Vincent, 2026-12-01). */
  import type { Transaction } from '../lib/transactions';
  import { formatCents } from '../lib/format';
  let { txs, testid }: { txs: Transaction[]; testid?: string } = $props();
  const amounts = $derived(txs.map((t) => t.amountCents));
  const sum = $derived(amounts.reduce((a, b) => a + b, 0));
  const abs = $derived(amounts.reduce((a, b) => a + Math.abs(b), 0));
  const pos = $derived(amounts.filter((a) => a > 0).reduce((a, b) => a + b, 0));
  const neg = $derived(amounts.filter((a) => a < 0).reduce((a, b) => a + b, 0));
  const max = $derived(amounts.length ? Math.max(...amounts) : 0);
  const min = $derived(amounts.length ? Math.min(...amounts) : 0);
</script>

<dl class="facts" data-testid={testid}>
  <div class="fact"><dt>Umsätze</dt><dd class="num">{txs.length}</dd></div>
  <div class="fact">
    <dt>Summe</dt>
    <dd class="num" class:income={sum > 0}>{formatCents(sum)}</dd>
  </div>
  <div class="fact">
    <dt>Summe ohne Vorzeichen</dt>
    <dd class="num">{formatCents(abs)}</dd>
  </div>
  <div class="fact"><dt>Summe Einnahmen</dt><dd class="num" class:income={pos > 0}>{formatCents(pos)}</dd></div>
  <div class="fact"><dt>Summe Ausgaben</dt><dd class="num">{formatCents(neg)}</dd></div>
  <div class="fact"><dt>Größter Betrag</dt><dd class="num" class:income={max > 0}>{formatCents(max)}</dd></div>
  <div class="fact"><dt>Kleinster Betrag</dt><dd class="num" class:income={min > 0}>{formatCents(min)}</dd></div>
</dl>

<style>
  .facts {
    margin: 0;
    display: flex;
    flex-direction: column;
    font-size: var(--text-amount);
  }
  /* A label and its value stay together on wide windows (--pair-w, like every .row.pair). */
  .fact {
    max-width: var(--pair-w);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    min-height: 44px;
  }
  .fact dt {
    display: contents;
    color: var(--md-on-surface-variant);
  }
  .fact dd {
    margin: 0 0 0 auto;
    font-weight: 500;
    text-align: right;
  }
</style>
