<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { GROUP_MODES, sharedCondition, topGroup } from '../lib/group';
  import { whenLabel } from '../lib/rules/chips';
  import { counterparty, type Transaction } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import { longpress } from '../lib/longpress';
  let { app }: { app: App } = $props();

  // Open: no category (manual or rule), no open follow-up, not skipped in this session.
  const open = $derived(app.transactions.filter((t) => !app.effective.get(t.id) && !app.followUps.has(t.id)));
  const candidates = $derived(open.filter((t) => !app.skipped.has(t.id)));
  const skippedOpen = $derived(open.length - candidates.length);
  const group = $derived(topGroup(candidates, app.groupMode, new Set(app.groupIgnored.keys())));
  // Without a group (nothing in common left), the rest is shown as it is.
  const members = $derived<Transaction[]>(group ? group.members : candidates);
  const sum = $derived(members.reduce((s, t) => s + t.amountCents, 0));

  const sel = $derived(app.selection);
  const chosen = $derived(sel ? members.filter((t) => sel.has(t.id)) : []);
  function toggle(id: string) {
    const next = new Set(sel ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    app.selection = next.size ? next : null;
  }
  // A selection only holds members of the group shown; when the group changes, it ends.
  $effect(() => {
    if (sel && !members.some((t) => sel.has(t.id))) app.selection = null;
  });

  function ruleFor(txs: Transaction[]) {
    const when = (sel ? sharedCondition(txs) : null) ?? group?.when ?? sharedCondition(txs) ?? '';
    app.selection = null;
    app.newRule(when);
  }
</script>

{#if sel}
  <div class="selbar" role="toolbar" aria-label="Auswahl">
    <button class="icon-btn" aria-label="Auswahl beenden" onclick={() => (app.selection = null)}>✕</button>
    <span class="count num" data-testid="selected-count">{chosen.length}</span>
    <button class="btn text" onclick={() => (app.selection = new Set(members.map((t) => t.id)))}>Alle auswählen</button>
  </div>
{/if}

<section class="box">
  <div class="row">
    <h2>Offen</h2>
    <span class="num big" data-testid="open-count">{candidates.length}</span>
  </div>
  <label class="field">
    <span>Zuerst</span>
    <select bind:value={app.groupMode}>
      {#each GROUP_MODES as [mode, label] (mode)}<option value={mode}>{label}</option>{/each}
    </select>
  </label>
  {#if skippedOpen}
    <div class="row">
      <span class="muted"><span class="num">{skippedOpen}</span> übersprungen</span>
      <button class="btn" onclick={() => (app.skipped = new Set())}>Zurückholen</button>
    </div>
  {/if}
</section>

{#if members.length}
  <section class="box list" aria-label="Gruppe" data-testid="group">
    <div class="head">
      <div class="name">
        {#if group}
          <span data-testid="group-label">{whenLabel(group.when)}</span>
        {:else}
          <span data-testid="group-label">Ohne gemeinsames Merkmal</span>
        {/if}
        <span class="muted small"><span class="num">{members.length}</span> {members.length === 1 ? 'Umsatz' : 'Umsätze'}</span>
      </div>
      <span class="num sum" class:income={sum > 0}>{formatCents(sum)}</span>
    </div>
    {#if !sel}
      <div class="btns actions-inline">
        <button class="btn filled" disabled={app.busy} onclick={() => (app.pickingMany = members.map((t) => t.id))}>Kategorie · <span class="num">{members.length}</span></button>
        <button class="btn" disabled={app.busy} onclick={() => ruleFor(members)}>Regel</button>
        <button class="btn" onclick={() => app.skip(members.map((t) => t.id))}>Überspringen</button>
        {#if group}
          <button class="btn" disabled={app.busy} onclick={() => app.ignoreGroup(group.column, group.value)}>Nie gruppieren</button>
        {/if}
      </div>
    {/if}
    <ul>
      {#each members as t (t.id)}
        <li data-testid="group-tx">
          <button
            class="tx"
            class:selected={sel?.has(t.id)}
            use:longpress={() => toggle(t.id)}
            onclick={() => (sel ? toggle(t.id) : (app.picking = t.id))}
            aria-pressed={sel ? sel.has(t.id) : undefined}
            aria-label="Kategorie für {counterparty(t)}"
          >
            <div class="name">
              <span class="party">{counterparty(t)}</span>
              <span class="muted small">{formatDate(t.date)} · {t.purpose}</span>
            </div>
            <span class="num amount" class:income={t.amountCents > 0}>{t.pending ? '≈ ' : ''}{formatCents(t.amountCents)}</span>
          </button>
        </li>
      {/each}
    </ul>
  </section>
{:else}
  <section class="box">
    <p class="muted" data-testid="all-done">{skippedOpen ? 'Nur noch übersprungene Umsätze offen.' : app.transactions.length ? 'Alle Umsätze haben eine Kategorie.' : 'Noch keine Umsätze.'}</p>
  </section>
{/if}

{#if sel}
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    <button disabled={app.busy || !chosen.length} onclick={() => (app.pickingMany = chosen.map((t) => t.id))}><Icon name="category" /><span>Kategorie</span></button>
    <button disabled={app.busy || !chosen.length} onclick={() => ruleFor(chosen)}><Icon name="filter" /><span>Regel</span></button>
    <button disabled={!chosen.length} onclick={() => app.skip(chosen.map((t) => t.id))}><Icon name="skip" /><span>Überspringen</span></button>
  </div>
{/if}

<style>
  p {
    margin: 0;
  }
  .big {
    font: var(--md-headline-small);
  }
  .small {
    font-size: 0.875rem;
  }
  .list {
    padding: 8px 0;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 8px 16px 0;
  }
  .sum {
    font: var(--md-title-large);
    white-space: nowrap;
  }
  .actions-inline {
    padding: 0 16px 8px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li + li {
    border-top: 1px solid var(--md-outline-variant);
  }
  .tx {
    width: 100%;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    padding: 8px 16px;
    min-height: 56px;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .tx.selected {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }
  .name {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .tx .name > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .head .name {
    overflow-wrap: anywhere;
  }
  .amount {
    font-size: 1.125rem;
    font-weight: 500;
    text-align: right;
    white-space: nowrap;
  }
  .selbar {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 3;
    min-height: 64px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 16px 0 4px;
    background: var(--md-surface-container);
  }
  .count {
    flex: 1;
    font: var(--md-title-large);
  }
  .btn.text {
    border: none;
  }
  .actions {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 3;
    display: flex;
    justify-content: center;
    padding: 12px 0 calc(16px + env(safe-area-inset-bottom));
    background: var(--md-surface-container);
  }
  .actions button {
    flex: 0 1 120px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    border: none;
    background: transparent;
    font: var(--md-label-large);
    min-height: 56px;
    cursor: pointer;
  }
  .actions button:disabled {
    opacity: 0.38;
  }
  .actions :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
</style>
