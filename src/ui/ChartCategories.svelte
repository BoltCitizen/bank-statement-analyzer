<script lang="ts">
  import Icon from './Icon.svelte';
  import CategoryName from './CategoryName.svelte';
  import { slotColor } from '../lib/chartcolors';
  import { formatCents } from '../lib/format';
  import { SHARE_LABELS } from '../lib/stats';
  import type { App } from '../lib/app.svelte';
  import type { StatRow } from '../lib/stats';
  /**
   * The category tree of Diagramme: a box per category puts its line into the chart or takes it out, in the line's
   * colour (Vincent, 2027-01-02). In the left column from 1000 px, else on the screen "Kategorien wählen". Any
   * number can be on, a category and its sub-categories too. No Vorgänge: they only count into their category.
   */
  let {
    app,
    rows,
    amount,
    label,
    percents,
    keyOf,
  }: {
    app: App;
    rows: StatRow[];
    /** A row's amount in cents: per unit of "Einteilung", or the sum of the Zeitraum; label names it. */
    amount: (r: StatRow) => number;
    label: string;
    /** A row's shares of its Oberkategorie and of all income, by its key. */
    percents: (key: string) => { parent: string; income: string };
    keyOf: (r: StatRow) => string;
  } = $props();

  const c = $derived(app.charts);
  const visible = $derived.by(() => {
    const out: StatRow[] = [];
    const walk = (list: StatRow[]) => {
      for (const r of list) {
        out.push(r);
        if (c.expanded.has(r.path)) walk(r.children);
      }
    };
    walk(rows);
    return out;
  });
  function fold(path: string) {
    const next = new Set(c.expanded);
    if (!next.delete(path)) next.add(path);
    c.expanded = next;
  }
</script>

<div class="tree">
  <div class="head"><span></span><span>Kategorie</span><span class="value" data-testid="chart-amount-label">{label}</span><span class="shares"><span>{SHARE_LABELS.parent}</span><span>{SHARE_LABELS.income}</span></span></div>
  <ul>
    {#each visible as r (keyOf(r))}
      {@const key = keyOf(r)}
      {@const share = percents(key)}
      {@const slot = c.picked.get(key)}
      {@const color = slot === undefined ? null : slotColor(slot)}
      <li style="--depth: {r.depth}" data-testid="chart-category">
        {#if r.children.length}
          <button class="icon-btn twist" aria-label="{c.expanded.has(r.path) ? 'Zuklappen' : 'Aufklappen'}: {r.name}" aria-expanded={c.expanded.has(r.path)} onclick={() => fold(r.path)}>
            <Icon name={c.expanded.has(r.path) ? 'expand' : 'right'} />
          </button>
        {:else}
          <span class="twist"></span>
        {/if}
        <label>
          <input type="checkbox" checked={slot !== undefined} style:--light={color?.light} style:--dark={color?.dark} aria-label={r.path} onchange={() => c.toggle(key)} />
          <span class="name"><CategoryName {app} path={r.path} name={r.name} /></span>
          <span class="num amount" data-testid="chart-amount" class:income={amount(r) > 0}>{formatCents(amount(r))}</span>
          <span class="num shares"><span data-testid="chart-parent">{share.parent}</span><span data-testid="chart-share">{share.income}</span></span>
        </label>
      </li>
    {/each}
  </ul>
</div>

<style>
  .tree {
    container-type: inline-size;
    --twist: 40px;
    --box: 32px;
  }
  @media (min-width: 1000px) and (min-height: 480px) {
    .tree {
      flex: 1 1 auto;
      min-height: 0;
      overflow: auto;
      scrollbar-color: var(--md-outline) transparent;
    }
    .head {
      position: sticky;
      top: 0;
      z-index: 1;
    }
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  /* The same columns as Kategorien's tree: the sum right after a name column of 24rem, lined up at every depth. */
  .head {
    justify-content: start;
    display: grid;
    grid-template-columns: calc(var(--twist) + var(--box)) minmax(0, 24rem) minmax(8.5rem, auto);
    column-gap: 12px;
    align-items: center;
    align-content: center;
    min-height: var(--md-touch);
    padding: 0 16px 0 8px;
    border-bottom: 1px solid var(--md-outline-variant);
    background: var(--list-bg);
    color: var(--md-on-surface-variant);
    font: var(--md-label-large);
  }
  .head > .value {
    text-align: right;
  }
  li {
    display: flex;
    align-items: center;
    padding: 0 16px 0 calc(8px + var(--depth) * 16px);
  }
  .twist {
    flex: none;
    width: var(--twist);
    height: var(--twist);
    align-self: flex-start; /* in line with the name, also over the shares */
  }
  label {
    flex: 1;
    min-width: 0;
    min-height: var(--md-touch);
    display: grid;
    grid-template-columns: var(--box) minmax(0, calc(24rem - var(--depth) * 16px)) minmax(8.5rem, auto);
    justify-content: start;
    align-items: center;
    align-content: center;
    column-gap: 12px;
    cursor: pointer;
  }
  label > .name {
    margin-left: -12px;
    padding-left: 12px;
  }
  @media (max-width: 599px) {
    .head {
      grid-template-columns: calc(var(--twist) + var(--box)) minmax(0, 1fr) auto;
    }
    label {
      grid-template-columns: var(--box) minmax(0, 1fr) auto;
    }
  }
  /* The two shares as in Kategorien: small under the sum, or columns of their own where the box has room. */
  .shares {
    grid-column: 2 / 4;
    display: flex;
    justify-content: flex-end;
    gap: 12px;
    color: var(--md-on-surface-variant);
    white-space: nowrap;
    font-size: 0.8125rem;
    line-height: 1.125rem;
  }
  .shares > span {
    text-align: right;
  }
  .shares > :last-child {
    min-width: 5.5rem;
  }
  @container (min-width: 760px) {
    .head {
      grid-template-columns: calc(var(--twist) + var(--box)) minmax(0, 24rem) 8.5rem 7.5rem 6rem;
    }
    label {
      grid-template-columns: var(--box) minmax(0, calc(24rem - var(--depth) * 16px)) 8.5rem 7.5rem 6rem;
    }
    .shares {
      display: contents;
      font-size: inherit;
    }
  }
  input {
    grid-row: 1 / -1;
    width: 20px;
    height: 20px;
    margin: 0 0 0 6px;
    accent-color: var(--light);
    cursor: pointer;
  }
  @media (prefers-color-scheme: dark) {
    input {
      accent-color: var(--dark);
    }
  }
  .name {
    overflow-wrap: anywhere;
    hyphens: auto;
  }
  .amount {
    font-size: var(--text-amount);
    text-align: right;
  }
</style>
