<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import type { Group } from '../lib/group';
  import { suggestCondition } from '../lib/group';
  import { whenLabel } from '../lib/rules/chips';
  import { parseCondition } from '../lib/rules/parse';
  import { evaluate } from '../lib/rules/evaluate';
  import { counterparty, type Transaction } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import CategoryInput from './CategoryInput.svelte';
  /** The group shown as a rule proposal (Python: "Selected group", then "New rule"). Without a group: the rest. */
  let { app, group, members }: { app: App; group: Group | null; members: Transaction[] } = $props();

  // The rule starts like the Python app's suggestion: everything the group's transactions share (Vincent, 2026-11-30).
  const when = $derived(suggestCondition(members, app.folder?.state.exclusions ?? [], app.groupSettings) ?? group?.when ?? '');
  let query = $state('');
  let chosen = $state<string | null>(null);

  const amounts = $derived(members.map((t) => t.amountCents));
  const sum = $derived(amounts.reduce((s, a) => s + a, 0));
  const min = $derived(Math.min(...amounts));
  const max = $derived(Math.max(...amounts));

  // What the rule would hit (all transactions, like the editor), and which of them it would categorize:
  // a new rule goes last, so only those without any category so far.
  const hits = $derived.by(() => {
    if (!when) return [];
    const node = parseCondition(when);
    const st = app.folder?.state;
    return app.transactions.filter((t) => evaluate(node, { row: t.row, comment: st?.comments.get(t.id), followUp: st?.followUps.get(t.id) ?? null }));
  });
  const fresh = $derived(hits.filter((t) => !app.effective.get(t.id)));
  let showHits = $state(false);

  async function save() {
    if (!chosen || !when) return;
    await app.saveRule({ rule: '', when, category: chosen, comment: '' });
  }
</script>

<div class="head">
  <div class="name">
    <span class="small muted">Gruppe</span>
    <span class="cond" data-testid="group-label">{group ? whenLabel(group.when) : 'Ohne gemeinsames Merkmal'}</span>
    <span class="muted small"><span class="num">{members.length}</span> {members.length === 1 ? 'Umsatz' : 'Umsätze'}{#if members.length > 1} · <span class="num">{formatCents(min)}</span> bis <span class="num">{formatCents(max)}</span>{/if}</span>
  </div>
  <span class="num sum" class:income={sum > 0}>{formatCents(sum)}</span>
</div>

{#if when}
  <div class="rule">
    <div class="name">
      <span class="small muted">Regel</span>
      <span data-testid="rule-when">{whenLabel(when)}</span>
    </div>
    <CategoryInput {app} bind:query bind:chosen />
    <div class="row hits">
      <span class="muted" data-testid="rule-hits">Regel trifft <span class="num">{hits.length}</span>, davon <span class="num">{fresh.length}</span> ohne Kategorie</span>
      {#if hits.length}<button class="btn text" aria-expanded={showHits} onclick={() => (showHits = !showHits)}>{showHits ? 'Treffer zuklappen' : 'Treffer zeigen'}</button>{/if}
    </div>
    {#if showHits}
      <ul class="hitlist" aria-label="Treffer der Regel">
        {#each hits as t (t.id)}
          {@const eff = app.effective.get(t.id)}
          <li>
            <span class="name"><span>{counterparty(t)}</span><span class="muted small">{formatDate(t.date)} · {eff?.category ?? 'ohne Kategorie'}</span></span>
            <span class="num" class:income={t.amountCents > 0}>{formatCents(t.amountCents)}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/if}

<div class="btns">
  {#if when}
    <button class="btn filled" disabled={app.busy || !chosen} onclick={save}>Regel speichern</button>
    <button class="btn" disabled={app.busy} onclick={() => ((app.ruleDraft = { when, category: chosen ?? '' }), (app.editingRule = ''))}>Bedingung ändern</button>
  {/if}
  <button class="btn" class:filled={!when} disabled={app.busy} onclick={() => (app.pickingMany = members.map((t) => t.id))}>Von Hand · <span class="num">{members.length}</span></button>
  <button class="btn" onclick={() => app.skip(members.map((t) => t.id))}>Überspringen</button>
  {#if group}
    <button class="btn" disabled={app.busy} onclick={() => app.ignoreGroup(group.column, group.value)}>Nie gruppieren</button>
  {/if}
</div>

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .name {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .cond {
    font: var(--md-title-medium);
  }
  .sum {
    font: var(--md-title-large);
    white-space: nowrap;
  }
  .small {
    font-size: 0.875rem;
  }
  .rule {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .hits {
    min-height: 48px;
  }
  .btn.text {
    border: none;
  }
  .hitlist {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 40vh;
    overflow: auto;
  }
  .hitlist li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    min-height: 48px;
  }
  .hitlist li + li {
    border-top: 1px solid var(--md-outline-variant);
  }
</style>
