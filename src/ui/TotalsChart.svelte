<script lang="ts">
  import CategoryName from './CategoryName.svelte';
  import { formatCents } from '../lib/format';
  import type { App } from '../lib/app.svelte';
  /** "Summen" in Diagramme: one bar per chosen category for the whole Zeitraum, the largest first, its sum right behind it. */
  let { app, rows }: { app: App; rows: { key: string; path: string; light: string; dark: string; cents: number }[] } = $props();
  const sorted = $derived([...rows].sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents)));
  // Room for the longest sum behind the longest bar, so all bars have one scale.
  const chars = $derived(Math.max(0, ...rows.map((r) => formatCents(r.cents).length)));
  const max = $derived(Math.max(1, ...rows.map((r) => Math.abs(r.cents))));
</script>

<ul data-testid="chart-totals">
  {#each sorted as r (r.key)}
    <li>
      <span class="name"><CategoryName {app} path={r.path} /></span>
      <span class="line"><span class="bar" style:--light={r.light} style:--dark={r.dark} style:width="calc((100% - {chars}ch - 8px) * {Math.abs(r.cents) / max})"></span><span class="num">{formatCents(r.cents)}</span></span>
    </li>
  {/each}
</ul>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 4px 0;
    display: grid;
    grid-template-columns: fit-content(40%) minmax(0, 1fr);
    gap: 8px 12px;
  }
  li {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
    min-height: 24px;
  }
  .name {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .line {
    font-family: var(--md-font-number); /* ch is the width of a digit of the sums */
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .num {
    flex: none;
    white-space: nowrap;
  }
  .bar {
    flex: none;
    min-width: 2px;
    height: 20px;
    border-radius: 0 4px 4px 0;
    background: var(--light);
  }
  @media (prefers-color-scheme: dark) {
    .bar {
      background: var(--dark);
    }
  }
</style>
