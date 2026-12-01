<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { GROUP_MODES, suggestCondition, topGroup } from '../lib/group';
  import GroupRule from './GroupRule.svelte';
  import { whenLabel } from '../lib/rules/chips';
  import type { Transaction } from '../lib/transactions';
  import { formatCents } from '../lib/format';
  import { rowComparator, type RowContext } from '../lib/table';
  import TxTable from './TxTable.svelte';
  import Help from './Help.svelte';
  let { app }: { app: App } = $props();

  // Open: no category (manual or rule), no open follow-up, not skipped in this session.
  const open = $derived(app.transactions.filter((t) => !app.effective.get(t.id) && !app.followUps.has(t.id)));
  const candidates = $derived(open.filter((t) => !app.skipped.has(t.id)));
  const skippedOpen = $derived(open.length - candidates.length);
  const group = $derived(topGroup(candidates, app.groupMode, new Set(app.groupIgnored.keys()), app.groupSettings));
  // Without a group (nothing in common left), the rest is shown as it is.
  const members = $derived<Transaction[]>(group ? group.members : candidates);
  const groupKey = $derived(group ? `${group.column}\u001f${group.value}` : '');
  // The members in the table's stored order (its filters belong to Umsätze and don't apply here).
  const ctx: RowContext = {
    category: (t) => app.effective.get(t.id)?.category ?? '',
    comment: (t) => app.notes.get(t.id) ?? '',
  };
  const rows = $derived([...members].sort(rowComparator(app.tableView, ctx)));
  // Without category but with an open follow-up: not offered here (Python: "f !exists").
  const followUpOpen = $derived(app.transactions.filter((t) => !app.effective.get(t.id) && app.followUps.has(t.id)).length);
  const amounts = $derived(members.map((t) => t.amountCents));
  const sum = $derived(amounts.reduce((a, b) => a + b, 0));
  const min = $derived(Math.min(...amounts));
  const max = $derived(Math.max(...amounts));
  // With a rule proposal, saving the rule is the main way; without one, manual categorizing.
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
      <Help term="Zuerst" text="Welche Gruppe zuerst kommt: die mit der größten Summe aller Beträge ohne Vorzeichen, der größten Summe der Einnahmen, der größten Summe der Ausgaben oder den meisten Umsätzen." />
      {#if skippedOpen}
        <button class="btn" onclick={() => (app.skipped = new Set())}>Übersprungene zurückholen</button>
      {/if}
    </div>
  </section>

  {#if members.length}
    <section class="box group" aria-label="Gruppe" data-testid="group">
      <h2>Gruppe</h2>
      <dl class="facts">
        <div class="fact">
          <dt>Kriterium <Help term="Kriterium" text="Was diese Umsätze gemeinsam haben: ein Wort eines Namens oder des Verwendungszwecks oder ein ganzer Wert. Nach dem Wert mit der größten Summe gebildet, einstellbar unter „Zuerst“." /></dt>
          <dd data-testid="group-label">{group ? whenLabel(group.when) : 'Ohne gemeinsames Merkmal'}</dd>
        </div>
        <div class="fact"><dt>Umsätze</dt><dd class="num">{members.length}</dd></div>
        <div class="fact">
          <dt>Summe <Help term="Summe" text="Mit Vorzeichen: Einnahmen plus, Ausgaben minus. Nicht absolut." /></dt>
          <dd class="num" class:income={sum > 0}>{formatCents(sum)}</dd>
        </div>
        {#if members.length > 1}
          <div class="fact"><dt>Kleinster Betrag</dt><dd class="num" class:income={min > 0}>{formatCents(min)}</dd></div>
          <div class="fact"><dt>Größter Betrag</dt><dd class="num" class:income={max > 0}>{formatCents(max)}</dd></div>
        {/if}
      </dl>
      <div class="acts">
        <div class="act">
          <button class="btn" class:filled={!hasRule} disabled={app.busy} onclick={() => (app.pickingMany = members.map((t) => t.id))}>Manuell kategorisieren · <span class="num">{members.length}</span></button>
          <Help term="Manuell kategorisieren" text="Gibt diesen Umsätzen direkt eine Kategorie, ohne Regel. Spätere Umsätze dieser Art sind nicht erfasst; dafür eine Regel speichern." />
        </div>
        <div class="act">
          <button class="btn" onclick={() => app.skip(members.map((t) => t.id))}>Überspringen</button>
          <Help term="Überspringen" text="Legt diese Gruppe bis zum Schließen der App beiseite und zeigt die nächste. Nichts wird gespeichert; „Übersprungene zurückholen“ holt sie wieder." />
        </div>
        {#if group}
          <div class="act">
            <button class="btn" disabled={app.busy} onclick={() => app.ignoreGroup(group.column, group.value)}>Nie gruppieren</button>
            <Help term="Nie gruppieren" text="Dieses Kriterium bildet nie wieder eine Gruppe, zum Beispiel ein Allerweltswort wie „GmbH“. Gespeichert; in den Einstellungen wieder zu entfernen. Die Umsätze bleiben offen." />
          </div>
        {/if}
      </div>
    </section>

    <section class="box list" aria-label="Betroffene Umsätze">
      <h2>Betroffene Umsätze</h2>
      <TxTable {app} rows={rows} {ctx} {sel} {toggle} onpick={(id) => (app.picking = id)} testid="group-tx" filters={false} />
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
      /* The table is where the work happens: it gets the larger part. */
      grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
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
  /* One size for term and value; the value is the stronger one. */
  .facts {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .fact {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-start;
    align-items: center;
    gap: 4px 16px;
    min-height: 40px;
  }
  /* The term's parts are items of the row, so an opened ⓘ note lands under the whole row. */
  .fact dt {
    display: contents;
    color: var(--md-on-surface-variant);
  }
  .fact dd {
    margin-left: auto;
  }
  .fact dd {
    margin: 0;
    font-weight: 500;
    text-align: right;
    overflow-wrap: anywhere;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
  }
  .act {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .list {
    padding: 16px 0 8px;
  }
  .list h2 {
    padding: 0 16px;
  }
  @media (min-width: 1400px) {
    .layout:not(.empty) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    }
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
