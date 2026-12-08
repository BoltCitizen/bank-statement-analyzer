<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import type { StatRow } from '../lib/stats';
  import type { Transaction } from '../lib/transactions';
  import { formatCents } from '../lib/format';
  import { KEY } from '../lib/shortcuts';
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import CategoryName from './CategoryName.svelte';
  import SelectionBar from './SelectionBar.svelte';
  import TxTable from './TxTable.svelte';
  /**
   * A category's bookings in Auswertung, on their own screen (Vincent, 2026-12-08: inline they could not be seen to
   * close again; sub-steps are screens of their own). The back arrow, the back gesture and Escape close it.
   * "Name & Nummer ändern" (Vincent, 2026-12-08: "Ändern" alone did not say what) gives it a new Name or number
   * (CategoryRename, app.renameCategory); "Verschieben" puts it below another Oberkategorie (CategoryMove,
   * app.moveCategory); "Zusammenführen" puts everything of it into another one (CategoryMerge, app.mergeCategory);
   * "Löschen" deletes the category (his choice
   * "Zuordnungen entfernen", see app.deleteCategory). The switch "Vorgang" marks a sub-category as a Vorgang (Vincent,
   * 2026-12-08); "Abschließen" right under it closes it once it is complete, "Wieder öffnen" opens it again
   * (app.setVorgang). A row of
   * Vorgänge that "Vorgänge" does not show holds their bookings and changes nothing.
   */
  let { app, row, path, period }: { app: App; row: StatRow | null; path: string; period: string } = $props();

  // The bookings of the category and of everything under it.
  const txs = $derived.by(() => {
    const out: Transaction[] = [];
    const walk = (r: StatRow) => {
      out.push(...r.transactions);
      r.children.forEach(walk);
    };
    if (row) walk(row);
    return out;
  });
  // "Ohne Unterkategorie" stands for the bookings on its parent itself; "Ohne Kategorie" has nothing to delete.
  const only = $derived(!!row?.rest);
  const target = $derived(only ? path.slice(0, path.lastIndexOf(' · ')) : path);
  const kept = $derived(!!row?.hidden);
  const use = $derived(kept ? { manual: [], rules: [] } : app.categoryUse(target, only));
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  // A Vorgang itself (open or closed), or closed only with an Oberkategorie (then that one opens it again).
  const sub = $derived(!only && !kept && target.includes(' · '));
  const state = $derived(sub ? app.vorgangState(target) : null);
  const level = $derived(sub ? app.archivedLevel(target) : null);
  const closedHere = $derived(state === 'closed');
  const closeProblem = $derived(state === 'open' ? app.closeProblem(target) : null);
  const status = $derived(
    kept
      ? 'Vorgänge, die „Vorgänge“ nicht einzeln zeigt.'
      : [
          use.manual.length || use.rules.length
            ? `Löschen entfernt ${plural(use.manual.length, 'manuelle Zuordnung', 'manuelle Zuordnungen')} und ${plural(use.rules.length, 'Regel', 'Regeln')}.`
            : 'Keine manuelle Zuordnung und keine Regel.',
          // Why "Abschließen" is greyed out for an open Vorgang, or what closed this one.
          level && !closedHere ? `Abgeschlossen mit „${level.split(' · ').at(-1)}“.` : (closeProblem ?? ''),
        ]
          .filter(Boolean)
          .join(' '),
  );
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="statcat-title">
  <header>
    <button class="icon-btn" aria-label="Zurück" onclick={() => (app.statOpen = null)}><Icon name="back" /></button>
    <h1 id="statcat-title">{#if app.categoryNumbers.get(path)}<span class="nr">{app.categoryNumbers.get(path)}</span>{' '}{/if}<CategoryName {app} path={path} name={row?.name ?? path.split(' · ').at(-1)} mark={row?.hidden} /></h1>
  </header>
  <div class="content" class:selecting={!!app.selection}>
    <section class="box">
      <div class="row pair"><span>Kategorie</span><span>{#if kept}{target} · <CategoryName {app} path={path} name={row?.name ?? ''} mark={row?.hidden} />{:else}<CategoryName {app} {path} />{/if}</span></div>
      <div class="row pair"><span>Zeitraum</span><span>{period}</span></div>
      <div class="row pair"><span>Umsätze</span><span class="num">{row?.count ?? 0}</span></div>
      {#if sub}
        <div class="row pair">
          <span id="statcat-vorgang" class="top">Vorgang</span>
          <!-- "Abschließen" right under the switch (Vincent, 2026-12-08: in the footer he did not find it), on its own line
               on every width, so nothing moves when the state changes; the button keeps the width of "Wieder öffnen". -->
          <span class="vorgang">
            <span class="line">
              {#if state}<span class="muted" data-testid="vorgang-state">{state === 'closed' ? 'abgeschlossen' : 'offen'}</span>{/if}
              <button
                class="switch"
                role="switch"
                aria-checked={!!state}
                aria-labelledby="statcat-vorgang"
                data-testid="vorgang-switch"
                disabled={app.busy || !!app.selection || !app.categoryNumbers.has(target) || !!app.vorgangProblem(target)}
                onclick={() => app.setVorgang(target, state ? null : 'open')}><span class="handle"></span></button
              >
            </span>
            <button class="btn" aria-keyshortcuts={KEY.closeVorgang} data-testid="close-vorgang" disabled={app.busy || !!app.selection || !state || (state === 'open' && !!closeProblem)} onclick={() => app.setVorgang(target, closedHere ? 'open' : 'closed')}>
              <span class="stack"><span class="ghost" aria-hidden="true">Wieder öffnen</span><Mn text={closedHere ? 'Wieder öffnen' : 'Abschließen'} k={KEY.closeVorgang} /></span>
            </button>
          </span>
        </div>
      {/if}
      <div class="row pair"><span>Summe</span><span class="num" class:income={(row?.cents ?? 0) > 0}>{formatCents(row?.cents ?? 0)}</span></div>
      {#if app.categoryNotes.get(path)}
        <p class="note" data-testid="category-note">{app.categoryNotes.get(path)}</p>
      {/if}
    </section>
    <div class="txs">
      <TxTable {app} rows={txs} ctx={app.rowContext} sel={app.selection} toggle={(id) => app.toggleSelected(id)} setSel={(n) => (app.selection = n)} testid="stat-tx" />
    </div>
  </div>
  <DialogFooter full {status} testid="statcat-status">
    <button class="btn" aria-keyshortcuts={KEY.edit} aria-haspopup="dialog" disabled={app.busy || !!app.selection || only || !app.categoryNumbers.has(target)} onclick={() => (app.renamingCategory = target)}>
      <Mn text="Name & Nummer ändern" k={KEY.edit} />
    </button>
    <button class="btn" aria-keyshortcuts={KEY.move} aria-haspopup="dialog" disabled={app.busy || !!app.selection || only || !app.categoryNumbers.has(target)} onclick={() => (app.movingCategory = target)}>
      <Mn text="Verschieben" k={KEY.move} />
    </button>
    <button class="btn" aria-keyshortcuts={KEY.merge} aria-haspopup="dialog" disabled={app.busy || !!app.selection || only || !app.categoryNumbers.has(target)} onclick={() => (app.mergingCategory = target)}>
      <Mn text="Zusammenführen" k={KEY.merge} />
    </button>
    <button class="btn" aria-keyshortcuts={KEY.delete} disabled={app.busy || !!app.selection || (!use.manual.length && !use.rules.length)} onclick={() => app.deleteCategory(target, only)}>
      <Mn text="Löschen" k={KEY.delete} />
    </button>
  </DialogFooter>
  <SelectionBar {app} />
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 10;
    background: var(--md-surface);
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 64px;
    padding: 0 16px 0 4px;
  }
  h1 {
    margin: 0;
    font: var(--md-title-large);
  }
  /* Full screen in the full width on every window, like the rule editor: the table needs it. */
  .content {
    flex: 1;
    overflow: auto;
    padding: 0 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
  }
  /* The selection's bar covers the bottom: the last rows stay reachable above it. */
  .content.selecting {
    padding-bottom: 120px;
  }
  .row > span:last-child {
    text-align: right;
    overflow-wrap: anywhere;
  }
  /* The label stands beside the switch, the button under it. */
  .top {
    align-self: flex-start;
    display: flex;
    align-items: center;
    min-height: 32px;
  }
  .row > .vorgang {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
  }
  .vorgang .line {
    display: inline-flex;
    align-items: center;
    gap: 12px;
  }
  .vorgang .btn {
    align-self: flex-end;
  }
  /* The longer text sets the width; the shown one lies over it. */
  .stack {
    display: inline-grid;
    justify-items: center;
  }
  .stack > :global(*) {
    grid-area: 1 / 1;
  }
  .ghost {
    visibility: hidden;
  }
  .note {
    margin: 0;
    white-space: pre-line;
    font-size: var(--text-secondary);
    color: var(--md-on-surface-variant);
  }
  .txs {
    margin: 0 -16px;
  }
</style>
