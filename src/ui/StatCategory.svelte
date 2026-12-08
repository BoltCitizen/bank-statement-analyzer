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
   * app.moveCategory); "Löschen" deletes the category (his choice
   * "Zuordnungen entfernen", see app.deleteCategory). "Archivieren" puts a finished sub-category away (Vincent,
   * 2026-12-08), "Archivierung aufheben" takes it back (app.archiveCategory); the row "Archiviert" holds the hidden
   * archived sub-categories' bookings and changes nothing.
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
  const kept = $derived(!!row?.archived);
  const use = $derived(kept ? { manual: [], rules: [] } : app.categoryUse(target, only));
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  // Archived itself ("Archivierung aufheben"), or only with an Oberkategorie (then that one takes it back).
  const level = $derived(only ? null : app.archivedLevel(target));
  const archivedHere = $derived(!!level && level === target);
  const archiveProblem = $derived(only || level ? null : app.archiveProblem(target));
  const status = $derived(
    kept
      ? 'Archivierte Unterkategorien. „Archivierte“ zeigt sie einzeln.'
      : [
          use.manual.length || use.rules.length
            ? `Löschen entfernt ${plural(use.manual.length, 'manuelle Zuordnung', 'manuelle Zuordnungen')} und ${plural(use.rules.length, 'Regel', 'Regeln')}.`
            : 'Keine manuelle Zuordnung und keine Regel.',
          // Why "Archivieren" is greyed out; a top category simply can't be archived.
          level && !archivedHere ? `Archiviert mit „${level.split(' · ').at(-1)}“.` : archiveProblem && target.includes(' · ') ? archiveProblem : '',
        ]
          .filter(Boolean)
          .join(' '),
  );
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="statcat-title">
  <header>
    <button class="icon-btn" aria-label="Zurück" onclick={() => (app.statOpen = null)}><Icon name="back" /></button>
    <h1 id="statcat-title">{#if app.categoryNumbers.get(path)}<span class="nr">{app.categoryNumbers.get(path)}</span>{' '}{/if}<CategoryName {app} path={path} name={row?.name ?? path.split(' · ').at(-1)} mark={kept} /></h1>
  </header>
  <div class="content" class:selecting={!!app.selection}>
    <section class="box">
      <div class="row"><span>Kategorie</span><span>{#if kept}{target} · <CategoryName {app} path={path} name={row?.name ?? ''} mark />{:else}<CategoryName {app} {path} />{/if}</span></div>
      <div class="row"><span>Zeitraum</span><span>{period}</span></div>
      <div class="row"><span>Umsätze</span><span class="num">{row?.count ?? 0}</span></div>
      <div class="row"><span>Summe</span><span class="num" class:income={(row?.cents ?? 0) > 0}>{formatCents(row?.cents ?? 0)}</span></div>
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
    <button class="btn" aria-keyshortcuts={KEY.archive} data-testid="archive" disabled={app.busy || !!app.selection || only || !app.categoryNumbers.has(target) || (level ? !archivedHere : !!archiveProblem)} onclick={() => app.archiveCategory(target, !archivedHere)}>
      <Mn text={level ? 'Archivierung aufheben' : 'Archivieren'} k={KEY.archive} />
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
