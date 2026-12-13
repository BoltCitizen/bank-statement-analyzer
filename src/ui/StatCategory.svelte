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
  import { lockedNodes } from '../lib/catsearch';
  import { CATEGORY_SEP, categoryKey } from '../lib/names';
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
   * 2026-12-08); the switch "Abgeschlossen" under it closes it once it is complete and opens it again (app.setVorgang);
   * an open Vorgang below that keeps it from closing is named under them, leading there; rules leading here are deleted
   * after a question (CloseVorgang). "+ Virtuell" adds a virtual transaction with this category (addVirtual). A row of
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
  // The title names the category; the box names only the Oberkategorie, so nothing shows twice (Vincent, 2026-12-10:
  // "eine geöffnete Kategorie ganz oben gezeigt und nochmal da drunter"). None on the top level.
  const above = $derived(path.includes(' · ') ? path.slice(0, path.lastIndexOf(' · ')) : null);
  const use = $derived(kept ? { manual: [], rules: [] } : app.categoryUse(target, only));
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  // A Vorgang itself (open or closed), or closed only with an Oberkategorie (then that one opens it again).
  const sub = $derived(!only && !kept && target.includes(' · '));
  const state = $derived(sub ? app.vorgangState(target) : null);
  const level = $derived(sub ? app.archivedLevel(target) : null);
  const closedHere = $derived(state === 'closed');
  // Closed with an Oberkategorie: nothing here can change, "Abgeschlossen" shows it on.
  const closedAbove = $derived(!!level && !closedHere);
  const closeProblem = $derived(state === 'open' ? app.closeProblem(target) : null);
  // What keeps an open Vorgang from closing, named under "Abgeschlossen" and leading there (Vincent, 2026-12-08:
  // "Abschließen ist ausgegraut. Warum?").
  // Rules leading here don't block: closing asks and deletes them (Vincent, 2026-12-08, CloseVorgang).
  const blockers = $derived(state === 'open' ? app.closeBlockers(target) : []);
  const below = (p: string) => p.slice(target.length + ' · '.length);
  // "+ Virtuell" (Vincent, 2026-12-11): a new virtual transaction with this category in its field "Kategorie". A level
  // that can't be chosen ("Manuell" can't either: sub-categories below, not only Vorgänge) leaves the field empty and
  // opens "Kategorie wählen" there; "Ohne Kategorie" and the hidden Vorgänge give none.
  const locked = $derived(lockedNodes(app.categoryNumbers.keys(), (p) => !!app.vorgangState(p)));
  function addVirtual() {
    if (kept || !app.categoryNumbers.has(target)) return app.newVirtual();
    if (locked.has(categoryKey(target))) return app.newVirtual({ level: target.split(CATEGORY_SEP) });
    app.newVirtual({ category: target });
  }
  const status = $derived(
    kept
      ? 'Vorgänge, die „Vorgänge“ nicht einzeln zeigt.'
      : [
          use.manual.length || use.rules.length
            ? `Löschen entfernt ${plural(use.manual.length, 'manuelle Zuordnung', 'manuelle Zuordnungen')} und ${plural(use.rules.length, 'Regel', 'Regeln')}.`
            : 'Keine manuelle Zuordnung und keine Regel.',
          // Why the other buttons are greyed out there.
          only ? '„Ohne Unterkategorie“ ist keine eigene Kategorie: hier geht nur Löschen.' : '',
        ]
          .filter(Boolean)
          .join(' '),
  );
</script>

<!-- What keeps a Vorgang from closing leads there: an open Vorgang below to its screen. -->
{#snippet vorgang(v: string)}<button class="link" aria-haspopup="dialog" onclick={() => app.openStatFrom(v)}>„{below(v)}“</button>{/snippet}

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="statcat-title">
  <header>
    <button class="icon-btn" aria-label="Zurück" onclick={() => app.closeStat()}><Icon name="back" /></button>
    <h1 id="statcat-title">{#if app.categoryNumbers.get(path)}<span class="nr">{app.categoryNumbers.get(path)}</span>{' '}{/if}<CategoryName {app} path={path} name={row?.name ?? path.split(' · ').at(-1)} mark={row?.hidden} /></h1>
  </header>
  <div class="content" class:selecting={!!app.selection}>
    <section class="box">
      {#if above}<div class="row pair"><span>Oberkategorie</span><span data-testid="stat-above">{#if app.categoryNumbers.get(above)}<span class="nr">{app.categoryNumbers.get(above)}</span>{' '}{/if}<CategoryName {app} path={above} /></span></div>{/if}
      <div class="row pair"><span>Zeitraum</span><span>{period}</span></div>
      <div class="row pair"><span>Umsätze</span><span class="num">{row?.count ?? 0}</span></div>
      <div class="row pair"><span>Summe</span><span class="num" class:income={(row?.cents ?? 0) > 0}>{formatCents(row?.cents ?? 0)}</span></div>
      {#if app.categoryNotes.get(path)}
        <p class="note" data-testid="category-note">{app.categoryNotes.get(path)}</p>
      {/if}
      {#if sub}
        <!-- Two switches, one under the other (Vincent, 2026-12-08: "einen Toggle für ist Vorgang, einen Toggle darunter
             für abgeschlossen"); what keeps it from closing stands right under them. -->
        <div class="row pair">
          <span id="statcat-vorgang">Vorgang</span>
          <button
            class="switch"
            role="switch"
            aria-checked={!!state}
            aria-labelledby="statcat-vorgang"
            data-testid="vorgang-switch"
            disabled={app.busy || !!app.selection || !app.categoryNumbers.has(target) || !!app.vorgangProblem(target)}
            onclick={() => app.setVorgang(target, state ? null : 'open')}><span class="handle"></span></button
          >
        </div>
        <div class="row pair">
          <span id="statcat-closed">Abgeschlossen</span>
          <button
            class="switch"
            role="switch"
            aria-checked={closedHere || closedAbove}
            aria-labelledby="statcat-closed"
            aria-describedby={closedAbove || closeProblem ? 'statcat-why' : undefined}
            data-testid="closed-switch"
            disabled={app.busy || !!app.selection || !state || (state === 'open' && !!closeProblem)}
            onclick={() => app.setVorgang(target, closedHere ? 'open' : 'closed')}><span class="handle"></span></button
          >
        </div>
        {#if closedAbove}
          <p class="why" id="statcat-why" data-testid="vorgang-why">Abgeschlossen mit „{level!.split(' · ').at(-1)}“.</p>
        {:else if blockers.length}
          {@const n = blockers.length}
          <p class="why" id="statcat-why" data-testid="vorgang-why">
            Abschließen geht erst, wenn {#if n === 1}der Vorgang {@render vorgang(blockers[0]!)} darunter abgeschlossen ist{:else}diese {n} Vorgänge darunter abgeschlossen sind:
              {#each blockers as v, i (v)}{#if i}, {/if}{@render vorgang(v)}{/each}{/if}.
          </p>
        {/if}
      {/if}
      <!-- Adding stands above the list (App-Präferenzen), as on Start; during a selection V belongs to the bar. -->
      <div class="btns">
        <button class="btn" aria-haspopup="dialog" aria-keyshortcuts={app.selection ? undefined : KEY.virtual} disabled={app.busy || !!app.selection} onclick={addVirtual} data-testid="stat-virtual"><Icon name="add" /><Mn text="Virtuell" k={app.selection ? '' : KEY.virtual} /></button>
      </div>
    </section>
    <div class="txs fill">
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
  /* Right under the switches, as wide as their rows (label and value together). */
  .why {
    margin: 0;
    max-width: var(--pair-w);
    font-size: var(--text-secondary);
    color: var(--md-on-surface-variant);
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--md-primary);
    text-decoration: underline;
    cursor: pointer;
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
