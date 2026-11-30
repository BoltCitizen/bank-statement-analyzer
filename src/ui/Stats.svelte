<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { computeStats, period, type PeriodKind, type StatRow } from '../lib/stats';
  import { counterparty } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  let { app }: { app: App } = $props();

  let kind = $state<PeriodKind>('month');
  let step = $state(0);
  let open = $state<Set<string>>(new Set());
  // Periods count from the newest booking, so the first view is never empty because a month just began.
  const anchor = $derived(app.transactions[0]?.date ?? new Date().toISOString().slice(0, 10));
  const p = $derived(period(kind, anchor, step));
  const stats = $derived(computeStats(app.transactions, app.effective, p));
  const visible = $derived.by(() => {
    const out: StatRow[] = [];
    const walk = (rows: StatRow[]) => {
      for (const r of rows) {
        out.push(r);
        if (open.has(r.path)) walk(r.children);
      }
    };
    walk(stats.rows);
    return out;
  });

  function choose(k: PeriodKind) {
    kind = k;
    step = 0;
  }
  function toggle(path: string) {
    const next = new Set(open);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    open = next;
  }
  const kinds: [PeriodKind, string][] = [
    ['month', 'Monat'],
    ['year', 'Jahr'],
    ['all', 'Alles'],
  ];
</script>

<section class="box">
  <div class="btns" role="radiogroup" aria-label="Zeitraum">
    {#each kinds as [k, label] (k)}
      <button class="btn" class:filled={kind === k} role="radio" aria-checked={kind === k} data-testid={kind === k ? 'period' : undefined} onclick={() => choose(k)}>
        {kind === k && k !== 'all' ? `${label} · ${p.label}` : label}
      </button>
    {/each}
  </div>
  {#if kind !== 'all'}
    <div class="row">
      <button class="btn" aria-label="Zeitraum davor" onclick={() => step--}><Icon name="left" />Davor</button>
      <button class="btn" aria-label="Zeitraum danach" onclick={() => step++}>Danach<Icon name="right" /></button>
    </div>
  {/if}
  <div class="row"><span>Einnahmen</span><span class="num income" data-testid="income">{formatCents(stats.income)}</span></div>
  <div class="row"><span>Ausgaben</span><span class="num" data-testid="expense">{formatCents(stats.expense)}</span></div>
  <div class="row total"><span>Saldo</span><span class="num" class:income={stats.income + stats.expense > 0} data-testid="balance">{formatCents(stats.income + stats.expense)}</span></div>
</section>

<section class="box list" aria-label="Kategorien">
  {#if !stats.rows.length}
    <p class="muted">Keine Umsätze in diesem Zeitraum.</p>
  {:else}
    <div class="head muted"><span>Kategorie</span><span>Summe</span><span>{kind === 'month' ? '' : 'Ø/Monat'}</span></div>
    <ul>
      {#each visible as r (r.path)}
        <li data-testid="stat-row" style="--depth: {r.depth}">
          <button class="cat" aria-expanded={open.has(r.path)} onclick={() => toggle(r.path)}>
            <span class="name">{r.name}</span>
            <span class="num amount" class:income={r.cents > 0}>{formatCents(r.cents)}</span>
            <span class="num status muted">{kind === 'month' ? '' : formatCents(r.perMonth)}</span>
          </button>
          {#if open.has(r.path)}
            {#if app.categoryNotes.get(r.path)}
              <p class="detail note small" data-testid="category-note">{app.categoryNotes.get(r.path)}</p>
            {/if}
            {#if r.transactions.length}
              <div class="detail muted small">{r.transactions.length} {r.transactions.length === 1 ? 'Umsatz' : 'Umsätze'}</div>
              <ul class="txs">
                {#each r.transactions as t (t.id)}
                  <li>
                    <button class="tx" onclick={() => (app.picking = t.id)} aria-label="Kategorie für {counterparty(t)}">
                      <span class="name"><span>{counterparty(t)}</span><span class="muted small">{formatDate(t.date)}</span></span>
                      <span class="num" class:income={t.amountCents > 0}>{t.pending ? '≈ ' : ''}{formatCents(t.amountCents)}</span>
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .note {
    white-space: pre-line;
  }
  p {
    margin: 0;
  }
  .small {
    font-size: 0.875rem;
  }
  .total {
    font-weight: 600;
  }
  .list {
    padding: 8px 0;
    gap: 0;
  }
  .list > p {
    padding: 8px 16px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .head,
  .cat {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(5.5em, auto);
    gap: 12px;
    align-items: center;
    padding: 0 16px;
  }
  .head {
    font-size: 0.875rem;
    padding-bottom: 4px;
  }
  .head span:nth-child(2),
  .head span:nth-child(3) {
    text-align: right;
  }
  li {
    padding-left: calc(var(--depth) * 16px);
  }
  .cat {
    width: 100%;
    min-height: 56px;
    border: none;
    border-left: calc(min(var(--depth), 1) * 2px) solid var(--md-outline-variant);
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .name {
    min-width: 0;
    overflow-wrap: anywhere;
    display: flex;
    flex-direction: column;
  }
  .amount {
    font-size: 1.125rem;
    text-align: right;
  }
  .status {
    text-align: right;
  }
  .detail {
    padding: 0 16px 4px 32px;
  }
  .txs {
    padding-left: 32px;
  }
  .tx {
    width: 100%;
    display: flex;
    justify-content: space-between;
    gap: 16px;
    align-items: center;
    min-height: 48px;
    padding: 4px 16px 4px 0;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
</style>
