<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { GROUP_MODES, suggestCondition, topGroup } from '../lib/group';
  import { whenLabel } from '../lib/rules/chips';
  import type { Transaction } from '../lib/transactions';
  import Figures from './Figures.svelte';
  import { MIN_SPLIT, rowComparator, type RowContext } from '../lib/table';
  import TxTable from './TxTable.svelte';
  import Help from './Help.svelte';
  let { app }: { app: App } = $props();

  // Open: no category (manual or rule), no open follow-up, not skipped in this session.
  const infoClosed = $derived(app.tableView.infoClosed === true);
  const open = $derived(app.transactions.filter((t) => !app.effective.get(t.id) && !app.followUps.has(t.id)));
  const candidates = $derived(open.filter((t) => !app.skipped.has(t.id)));
  const skippedOpen = $derived(open.length - candidates.length);
  const group = $derived(topGroup(candidates, app.groupMode, new Set(app.groupIgnored.keys()), app.groupSettings));
  // Without a group (nothing in common left), the rest is shown as it is.
  const members = $derived<Transaction[]>(group ? group.members : candidates);
  // The members in the table's stored order (its filters belong to Umsätze and don't apply here).
  const ctx: RowContext = {
    category: (t) => app.effective.get(t.id)?.category ?? '',
    comment: (t) => app.notes.get(t.id) ?? '',
  };
  const rows = $derived([...members].sort(rowComparator(app.tableView, ctx)));
  // Without category but with an open follow-up: not offered here (Python: "f !exists").
  const followUpOpen = $derived(app.transactions.filter((t) => !app.effective.get(t.id) && app.followUps.has(t.id)).length);
  // With a shared condition, a rule is the main way (Python: "New rule" from the group); without one, manual categorizing.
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

  // The border between the left column and the table, dragged like a column edge in Umsätze; stored with the table layout.
  let layoutEl = $state<HTMLElement | null>(null);
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  function startSplit(e: PointerEvent) {
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    const left = layoutEl?.getBoundingClientRect().left ?? 0;
    const width = layoutEl?.getBoundingClientRect().width ?? 0;
    handle.setPointerCapture(e.pointerId);
    let rem = app.tableView.split ?? 0;
    const move = (ev: PointerEvent) => {
      const px = Math.min(Math.max(ev.clientX - left, MIN_SPLIT * remPx()), width - MIN_SPLIT * remPx());
      rem = px / remPx();
      app.tableView = { ...app.tableView, split: rem }; // shown at once, written on release
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      app.setTableView({ ...app.tableView, split: Math.round(rem * 10) / 10 });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }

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

<div class="layout" class:empty={!members.length} bind:this={layoutEl} style:--split={app.tableView.split ? `${app.tableView.split}rem` : undefined} style:--cols={app.tableView.split ? `${app.tableView.split}rem minmax(0, 1fr)` : undefined}>
  {#if members.length}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <span class="split" title="Breite ziehen · Doppelklick: zurücksetzen" data-testid="split" onpointerdown={startSplit} ondblclick={() => app.setTableView({ ...app.tableView, split: undefined })}></span>
  {/if}
  <section class="box open" class:closed={infoClosed} aria-label="Info">
    <div class="row head">
      <h2>Info</h2>
      <span class="muted">{#if infoClosed}<span class="num">{candidates.length}</span> ohne Kategorie{:else}Ohne Kategorie{/if}</span>
      <button
        class="icon-btn fold"
        aria-label={infoClosed ? 'Info ausklappen' : 'Info einklappen'}
        aria-expanded={!infoClosed}
        onclick={() => app.setTableView({ ...app.tableView, infoClosed: infoClosed ? undefined : true })}><Icon name="expand" /></button>
    </div>
    <span hidden data-testid="open-count">{candidates.length}</span>
    {#if !infoClosed}
      <Figures txs={candidates} testid="open-figures" />
      {#if followUpOpen || skippedOpen}
        <p class="muted">
          {#if followUpOpen}Dazu <span class="num">{followUpOpen}</span> mit offener Nachverfolgung.{/if}
          {#if skippedOpen}<span class="num">{skippedOpen}</span> übersprungen.{/if}
        </p>
      {/if}
      {#if skippedOpen}
        <button class="btn" onclick={() => (app.skipped = new Set())}>Übersprungene zurückholen</button>
      {/if}
    {/if}
  </section>

  {#if members.length}
    <section class="box group" aria-label="Gruppe" data-testid="group">
      <h2>Gruppe</h2>
      <div class="row wrap">
        <label class="field">
          <span>Modus</span>
          <select bind:value={app.groupMode}>
            {#each GROUP_MODES as [mode, label] (mode)}<option value={mode}>{label}</option>{/each}
          </select>
        </label>
        <Help term="Modus" text="Welche Gruppe gezeigt wird: die mit der größten Summe aller Beträge ohne Vorzeichen, der größten Summe der Einnahmen, der größten Summe der Ausgaben oder den meisten Umsätzen." />
      </div>
      <div class="crit">
        <span class="term">Kriterium<Help term="Kriterium" text="Was diese Umsätze gemeinsam haben: ein Wort eines Namens oder des Verwendungszwecks oder ein ganzer Wert wie eine IBAN." /></span>
        <span class="cond" data-testid="group-label">{group ? whenLabel(group.when) : 'Ohne gemeinsames Merkmal'}</span>
      </div>
      <Figures txs={members} testid="group-figures" />
      <div class="acts">
        <span class="act">
          <button class="btn" class:filled={hasRule} disabled={app.busy} onclick={() => (app.selection = new Set(members.map((t) => t.id)))}>Neue Regel</button>
          <Help term="Neue Regel" text="Wie in der Python-App: erst die Umsätze wählen, die die Regel herleiten (alle sind vorgewählt, antippen nimmt einen heraus), dann unten „Regel erstellen“. Der Editor zeigt die betroffenen Umsätze, die Bedingung zum Ändern, Kategorie und Kommentar." />
        </span>
        <span class="act">
          <button class="btn" class:filled={!hasRule} disabled={app.busy} onclick={() => (app.selection = new Set(members.map((t) => t.id)))}>Manuell kategorisieren</button>
          <Help term="Manuell kategorisieren" text="Wie in der Python-App: erst die Umsätze wählen (alle sind vorgewählt, antippen nimmt einen heraus), dann unten „Kategorie“. Ohne Regel; spätere Umsätze dieser Art sind nicht erfasst." />
        </span>
        <span class="act">
          <button class="btn" onclick={() => app.skip(members.map((t) => t.id))}>Überspringen</button>
          <Help term="Überspringen" text="Legt diese Gruppe bis zum Schließen der App beiseite und zeigt die nächste. Nichts wird gespeichert; „Übersprungene zurückholen“ holt sie wieder." />
        </span>
        {#if group}
          <span class="act">
            <button class="btn" disabled={app.busy} onclick={() => app.ignoreGroup(group.column, group.value)}>Nie gruppieren</button>
            <Help term="Nie gruppieren" text="Dieses Kriterium bildet nie wieder eine Gruppe, zum Beispiel ein Allerweltswort wie „GmbH“. Gespeichert; in den Einstellungen wieder zu entfernen. Die Umsätze bleiben offen." />
          </span>
        {/if}
      </div>
    </section>

    <section class="box list" aria-label="Betroffene Umsätze">
      <div class="row head">
        <h2>Betroffene Umsätze</h2>
        <button class="icon-btn" aria-label="Tabelle" title="Spalten und Sortierung" onclick={() => (app.tableOpen = true)}><Icon name="columns" /></button>
      </div>
      <TxTable {app} rows={rows} {ctx} {sel} {toggle} onpick={(id) => (app.picking = id)} testid="group-tx" filters={false} />
    </section>

  {:else}
    <section class="box">
      <p class="muted" data-testid="all-done">{skippedOpen ? 'Nur noch übersprungene Umsätze offen.' : app.transactions.length ? 'Alle Umsätze haben eine Kategorie.' : 'Noch keine Umsätze.'}</p>
    </section>
  {/if}
</div>

{#if sel}
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    <button disabled={app.busy || !chosen.length} onclick={() => (app.pickingMany = chosen.map((t) => t.id))}><Icon name="category" /><span>Kategorie</span></button>
    <button disabled={app.busy || !chosen.length} onclick={() => ruleFor(chosen)}><Icon name="filter" /><span>Regel erstellen</span></button>
    <button disabled={!chosen.length} onclick={() => app.skip(chosen.map((t) => t.id))}><Icon name="skip" /><span>Überspringen</span></button>
  </div>
{/if}

<style>
  p {
    margin: 0;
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
      grid-template-columns: var(--cols, minmax(0, 2fr) minmax(0, 3fr));
      grid-template-rows: auto 1fr;
      grid-template-areas: 'open list' 'group list';
      align-items: start;
      position: relative;
    }
    /* In the 16 px gap after the left column (default 2/5 of the row). */
    .layout:not(.empty) .split {
      display: block;
      position: absolute;
      top: 0;
      bottom: 0;
      left: calc(var(--split) + 2px);
      width: 12px;
      cursor: col-resize;
      touch-action: none;
      z-index: 1;
    }
    .layout:not(.empty):not([style*='--split']) .split {
      left: calc(40% - 4.4px);
    }
    .split::after {
      content: '';
      position: absolute;
      left: 5px;
      top: 0;
      bottom: 0;
      width: 2px;
      border-radius: 1px;
      background: var(--md-outline-variant);
    }
    .split:hover::after {
      background: var(--md-primary);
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
  }
  .open .head .muted {
    margin-right: auto;
  }
  .fold :global(svg) {
    transition: transform 0.15s;
  }
  .fold[aria-expanded='true'] :global(svg) {
    transform: rotate(180deg);
  }
  .open .head .muted {
    margin-right: auto;
  }
  .fold :global(svg) {
    transition: transform 0.15s;
  }
  .fold[aria-expanded='true'] :global(svg) {
    transform: rotate(180deg);
  }
  /* The ⓘ sits beside the select, at its height. */
  .row.wrap {
    flex-wrap: wrap;
    justify-content: flex-start;
    align-items: flex-end;
    gap: 4px;
  }
  .row.wrap > :global(.help) {
    margin-bottom: 12px;
  }
  .crit {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 1.125rem;
  }
  .term {
    display: inline-flex;
    align-items: center;
    color: var(--md-on-surface-variant);
  }
  .cond {
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
  }
  .act {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0;
  }
  .list {
    padding: 16px 0 8px;
  }
  .list .head {
    padding: 0 8px 0 16px;
  }
  @media (min-width: 1400px) {
    .layout:not(.empty) {
      grid-template-columns: var(--cols, minmax(0, 1fr) minmax(0, 2fr));
    }
    .layout:not(.empty):not([style*='--split']) .split {
      left: calc(33.333% - 3.3px);
    }
  }
  .split {
    display: none;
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
