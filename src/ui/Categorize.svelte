<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { GROUP_MODES, topGroup } from '../lib/group';
  import { whenLabel } from '../lib/rules/chips';
  import type { Transaction } from '../lib/transactions';
  import Figures from './Figures.svelte';
  import { MIN_SPLIT, rowComparator, type RowContext } from '../lib/table';
  import TxTable from './TxTable.svelte';
  import SelectionBar from './SelectionBar.svelte';
  let { app }: { app: App } = $props();

  // Open: no category (manual or rule), no open follow-up, not skipped in this session.
  const infoClosed = $derived(app.tableView.infoClosed === true);
  // The Gruppe box folds like Info (Vincent, 2026-12-07: its details take too much room on the phone); the buttons stay.
  const groupClosed = $derived(app.tableView.groupClosed === true);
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

  const sel = $derived(app.selection);
  // A selection only holds members of the group shown; when the group changes, it ends.
  $effect(() => {
    if (sel?.size && !members.some((t) => sel.has(t.id))) app.selection = null;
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

</script>

<SelectionBar {app} skip onrule={(ids) => app.newRuleFrom(ids, group?.when ?? '')} />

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
    <section class="box group" class:closed={groupClosed} aria-label="Gruppe" data-testid="group">
      <div class="row head">
        <h2>Gruppe</h2>
        {#if groupClosed}<span class="muted"><span class="num">{members.length}</span> Umsätze</span>{/if}
        <button
          class="icon-btn fold"
          aria-label={groupClosed ? 'Gruppe ausklappen' : 'Gruppe einklappen'}
          aria-expanded={!groupClosed}
          onclick={() => app.setTableView({ ...app.tableView, groupClosed: groupClosed ? undefined : true })}><Icon name="expand" /></button>
      </div>
      <div class="crit">
        <span class="term">Kriterium</span>
        <span class="cond" data-testid="group-label">{group ? whenLabel(group.when) : 'Ohne gemeinsames Merkmal'}</span>
      </div>
      {#if !groupClosed}
        <div class="row wrap">
          <label class="field">
            <span>Modus</span>
            <select bind:value={app.groupMode}>
              {#each GROUP_MODES as [mode, label] (mode)}<option value={mode}>{label}</option>{/each}
            </select>
          </label>
        </div>
        <Figures txs={members} testid="group-figures" />
      {/if}
      <div class="acts">
        <span class="act">
          <button class="btn" onclick={() => app.skip(members.map((t) => t.id))}>Überspringen</button>
        </span>
        {#if group}
          <span class="act">
            <button class="btn" disabled={app.busy} onclick={() => app.ignoreGroup(group.column, group.value)}>Nie gruppieren</button>
          </span>
        {/if}
      </div>
    </section>

    <section class="box list" aria-label="Umsätze der Gruppe">
      <div class="row head">
        <h2>Umsätze der Gruppe</h2>
        <button class="icon-btn" aria-label="Tabelle" title="Spalten und Sortierung" onclick={() => (app.tableOpen = true)}><Icon name="columns" /></button>
      </div>
      <TxTable {app} rows={rows} {ctx} {sel} toggle={(id) => app.toggleSelected(id)} setSel={(n) => (app.selection = n)} testid="group-tx" filters={false} />
    </section>

  {:else}
    <section class="box">
      <p class="muted" data-testid="all-done">{skippedOpen ? 'Nur noch übersprungene Umsätze offen.' : app.transactions.length ? 'Alle Umsätze haben eine Kategorie.' : 'Noch keine Umsätze.'}</p>
    </section>
  {/if}
</div>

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
  .head .muted {
    margin-right: auto;
  }
  /* Folded, a box is one 48 px line (Vincent, 2026-12-07: vertical room on the phone matters most). */
  .closed {
    padding: 0 0 0 16px;
    gap: 0;
  }
  .closed .head {
    min-height: 48px;
    gap: 8px;
  }
  .closed h2 {
    font: var(--md-title-medium);
  }
  .closed .crit {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 4px 8px;
    padding: 0 16px 8px 0;
    font-size: inherit;
  }
  .closed .acts {
    padding: 0 16px 8px 0;
  }
  @media (max-width: 599px) {
    .layout {
      gap: 8px;
    }
  }
  .fold :global(svg) {
    transition: transform 0.15s;
  }
  .fold[aria-expanded='true'] :global(svg) {
    transform: rotate(180deg);
  }
  .row.wrap {
    flex-wrap: wrap;
    justify-content: flex-start;
    align-items: flex-end;
    gap: 4px;
  }
  .crit {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--text-amount);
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
  /* The group's actions: smaller chips side by side, wrapping (Vincent, 2026-12-07). */
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
  }
  .acts .btn {
    min-height: 40px;
    padding: 0 14px;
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
</style>
