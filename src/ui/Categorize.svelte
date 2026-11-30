<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { GROUP_MODES, suggestCondition, topGroup } from '../lib/group';
  import GroupRule from './GroupRule.svelte';
  import { whenLabel } from '../lib/rules/chips';
  import { counterparty, type Transaction } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import { longpress } from '../lib/longpress';
  let { app }: { app: App } = $props();

  // Open: no category (manual or rule), no open follow-up, not skipped in this session.
  const open = $derived(app.transactions.filter((t) => !app.effective.get(t.id) && !app.followUps.has(t.id)));
  const candidates = $derived(open.filter((t) => !app.skipped.has(t.id)));
  const skippedOpen = $derived(open.length - candidates.length);
  const group = $derived(topGroup(candidates, app.groupMode, new Set(app.groupIgnored.keys()), app.groupSettings));
  // Without a group (nothing in common left), the rest is shown as it is.
  const members = $derived<Transaction[]>(group ? group.members : candidates);
  const groupKey = $derived(group ? `${group.column}\u001f${group.value}` : '');
  // Without category but with an open follow-up: not offered here (Python: "f !exists").
  const followUpOpen = $derived(app.transactions.filter((t) => !app.effective.get(t.id) && app.followUps.has(t.id)).length);
  const amounts = $derived(members.map((t) => t.amountCents));
  const sum = $derived(amounts.reduce((a, b) => a + b, 0));
  const min = $derived(Math.min(...amounts));
  const max = $derived(Math.max(...amounts));
  // With a rule proposal, saving the rule is the main way; without one, "Von Hand".
  const hasRule = $derived(!!(suggestCondition(members, app.folder?.state.exclusions ?? [], app.groupSettings) ?? group?.when));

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

  // A rule from chosen transactions starts with what they all share (Python: examples → suggested condition).
  function ruleFor(txs: Transaction[]) {
    const when = suggestCondition(txs, app.folder?.state.exclusions ?? [], app.groupSettings) ?? group?.when ?? '';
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

<div class="layout" class:empty={!members.length}>
  <section class="box open" aria-label="Ohne Kategorie">
    <div class="row">
      <h2>Ohne Kategorie</h2>
      <span class="num big" data-testid="open-count" aria-label="{candidates.length} Umsätze ohne Kategorie">{candidates.length}</span>
    </div>
    {#if followUpOpen || skippedOpen}
      <p class="muted">
        {#if followUpOpen}Dazu <span class="num">{followUpOpen}</span> mit offener Nachverfolgung.{/if}
        {#if skippedOpen}<span class="num">{skippedOpen}</span> übersprungen.{/if}
      </p>
    {/if}
    <div class="row wrap">
      <label class="field">
        <span>Zuerst</span>
        <select bind:value={app.groupMode}>
          {#each GROUP_MODES as [mode, label] (mode)}<option value={mode}>{label}</option>{/each}
        </select>
      </label>
      {#if skippedOpen}
        <button class="btn" onclick={() => (app.skipped = new Set())}>Übersprungene zurückholen</button>
      {/if}
    </div>
  </section>

  {#if members.length}
    <section class="box group" aria-label="Gruppe" data-testid="group">
      <h2>Gruppe</h2>
      <div class="part">
        <span class="muted">Kriterium</span>
        <span class="cond" data-testid="group-label">{group ? whenLabel(group.when) : 'Ohne gemeinsames Merkmal'}</span>
      </div>
      <dl class="stats">
        <div class="row"><dt>Umsätze</dt><dd class="num">{members.length}</dd></div>
        <div class="row"><dt>Summe</dt><dd class="num" class:income={sum > 0}>{formatCents(sum)}</dd></div>
        {#if members.length > 1}
          <div class="row"><dt>Kleinster</dt><dd class="num" class:income={min > 0}>{formatCents(min)}</dd></div>
          <div class="row"><dt>Größter</dt><dd class="num" class:income={max > 0}>{formatCents(max)}</dd></div>
        {/if}
      </dl>
      <div class="btns">
        <button class="btn" class:filled={!hasRule} disabled={app.busy} onclick={() => (app.pickingMany = members.map((t) => t.id))}>Von Hand · <span class="num">{members.length}</span></button>
        <button class="btn" onclick={() => app.skip(members.map((t) => t.id))}>Überspringen</button>
        {#if group}
          <button class="btn" disabled={app.busy} onclick={() => app.ignoreGroup(group.column, group.value)}>Nie gruppieren</button>
        {/if}
      </div>
    </section>

    <section class="box list" aria-label="Betroffene Umsätze">
      <h2>Betroffene Umsätze</h2>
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
                <span class="muted">{formatDate(t.date)} · {t.purpose}</span>
              </div>
              <span class="num amount" class:income={t.amountCents > 0}>{t.pending ? '≈ ' : ''}{formatCents(t.amountCents)}</span>
            </button>
          </li>
        {/each}
      </ul>
    </section>

    <div class="rule">
      {#key groupKey}<GroupRule {app} {group} {members} />{/key}
    </div>
  {:else}
    <section class="box">
      <p class="muted" data-testid="all-done">{skippedOpen ? 'Nur noch übersprungene Umsätze offen.' : app.transactions.length ? 'Alle Umsätze haben eine Kategorie.' : 'Noch keine Umsätze.'}</p>
    </section>
  {/if}
</div>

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
  .layout {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  /* Wide windows: group and rule on the left, the affected transactions beside them. */
  @media (min-width: 1000px) {
    .layout:not(.empty) {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      grid-template-rows: auto auto 1fr;
      grid-template-areas: 'open list' 'group list' 'rule list';
      align-items: start;
    }
    .open {
      grid-area: open;
    }
    .group {
      grid-area: group;
    }
    .list {
      grid-area: list;
    }
    .rule {
      grid-area: rule;
    }
  }
  .rule {
    display: flex;
    flex-direction: column;
  }
  .row.wrap {
    flex-wrap: wrap;
    justify-content: flex-start;
    align-items: flex-end;
  }
  .part {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .cond {
    font: var(--md-title-large);
    overflow-wrap: anywhere;
  }
  .stats {
    margin: 0;
    display: flex;
    flex-direction: column;
  }
  .stats .row {
    min-height: 40px;
  }
  .stats dd {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 500;
  }
  .list {
    padding: 16px 0 8px;
  }
  .list h2 {
    padding: 0 16px;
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
