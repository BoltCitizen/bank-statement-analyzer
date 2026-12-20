<script lang="ts">
  import { formatCents } from '../lib/format';
  import type { Transaction } from '../lib/transactions';
  /**
   * The sum of the marked transactions (Vincent, 2026-12-20: "Markiert man mehrere TAs, soll die Summe unten irgendwo
   * stehen"), at the bottom of every list with a selection: the selection bar and the footer of a dialog holding a list.
   * Label and value together; "≈" when a marked one is still pending (vorgemerkt). Empty without a selection, so its
   * place stays and nothing moves when it comes or goes.
   */
  let { rows, sel }: { rows: readonly Transaction[]; sel: ReadonlySet<string> | null | undefined } = $props();

  const total = $derived.by(() => {
    if (!sel?.size) return null;
    let cents = 0;
    let pending = false;
    for (const t of rows) {
      if (!sel.has(t.id)) continue;
      cents += t.amountCents;
      pending ||= t.pending;
    }
    return { cents, pending };
  });
</script>

<p class="sum" data-testid="selection-sum">
  {#if total}Summe <span class="num" class:income={total.cents > 0} data-testid="selection-sum-value">{total.pending ? '≈ ' : ''}{formatCents(total.cents)}</span>{/if}
</p>

<style>
  .sum {
    margin: 0;
    min-height: 1.25em;
    line-height: 1.25;
    white-space: nowrap;
    font-size: var(--text-secondary);
    color: var(--md-on-surface-variant);
  }
  .num {
    color: var(--md-on-surface);
  }
  .num.income {
    color: var(--amount-income);
  }
</style>
