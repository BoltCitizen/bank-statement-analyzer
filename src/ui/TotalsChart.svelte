<script lang="ts">
  import CategoryName from './CategoryName.svelte';
  import { formatCents } from '../lib/format';
  import { SHARE_LABELS } from '../lib/stats';
  import type { App } from '../lib/app.svelte';
  /**
   * "Summen" in Diagramme: one bar per chosen category for the whole Zeitraum, the largest first, with its sum and the two
   * shares of Kategorien (Vincent, 2027-01-02) behind it. Narrow: the bar under the name, the shares under the sum.
   */
  let { app, rows }: { app: App; rows: { key: string; path: string; light: string; dark: string; cents: number; share: { parent: string; income: string } }[] } = $props();
  const sorted = $derived([...rows].sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents)));
  const max = $derived(Math.max(1, ...rows.map((r) => Math.abs(r.cents))));
</script>

{#if rows.length}
<div class="totals">
  <div class="row head"><span class="name">Kategorie</span><span class="sum">Summe</span><span class="shares"><span>{SHARE_LABELS.parent}</span><span>{SHARE_LABELS.income}</span></span></div>
  <ul data-testid="chart-totals">
    {#each sorted as r (r.key)}
      <li class="row">
        <span class="name"><CategoryName {app} path={r.path} /></span>
        <span class="track"><span class="bar" style:--light={r.light} style:--dark={r.dark} style:width="{(Math.abs(r.cents) / max) * 100}%"></span></span>
        <span class="num sum">{formatCents(r.cents)}</span>
        <span class="num shares"><span>{r.share.parent}</span><span>{r.share.income}</span></span>
      </li>
    {/each}
  </ul>
</div>
{/if}

<style>
  .totals {
    container-type: inline-size;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px 12px;
    align-items: center;
    padding: 6px 0;
  }
  .head {
    color: var(--md-on-surface-variant);
    font: var(--md-label-large);
    border-bottom: 1px solid var(--md-outline-variant);
  }
  .name {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .sum {
    text-align: right;
    white-space: nowrap;
  }
  .shares {
    grid-column: 2;
    display: flex;
    justify-content: flex-end;
    gap: 12px;
    text-align: right;
    white-space: nowrap;
    color: var(--md-on-surface-variant);
    font-size: 0.8125rem;
    line-height: 1.125rem;
  }
  .shares > :last-child {
    min-width: 5.5rem;
  }
  .track {
    grid-area: 2 / 1;
  }
  .bar {
    display: block;
    min-width: 2px;
    height: 16px;
    border-radius: 0 4px 4px 0;
    background: var(--light);
  }
  @media (prefers-color-scheme: dark) {
    .bar {
      background: var(--dark);
    }
  }
  @container (min-width: 600px) {
    .row {
      grid-template-columns: minmax(0, 11rem) minmax(0, 1fr) 7.5rem 7.5rem 6rem;
    }
    .head .name {
      grid-column: 1 / 3;
    }
    .track {
      grid-area: auto;
    }
    .bar {
      height: 20px;
    }
    .shares {
      display: contents;
      font-size: inherit;
    }
  }
</style>
