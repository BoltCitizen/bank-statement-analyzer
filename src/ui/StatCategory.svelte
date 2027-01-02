<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { type StatRow } from '../lib/stats';
  import type { Transaction } from '../lib/transactions';
  import { formatCents, showDate } from '../lib/format';
  import { KEY } from '../lib/shortcuts';
  import { daysOf, txSheet } from '../lib/export';
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import CategoryName from './CategoryName.svelte';
  import { lockedNodes } from '../lib/catsearch';
  import { CATEGORY_SEP, categoryKey } from '../lib/names';
  import ExportButtons from './ExportButtons.svelte';
  import SelectionBar from './SelectionBar.svelte';
  import SplitHandle from './SplitHandle.svelte';
  import TxTable from './TxTable.svelte';
  /**
   * A category's bookings in Auswertung, on their own screen (Vincent, 2026-12-08: inline they could not be seen to
   * close again; sub-steps are screens of their own). The back arrow, the back gesture and Escape close it.
   * "Name ändern" (Vincent, 2026-12-08: "Ändern" alone did not say what; no number since 2026-12-11) gives it a new
   * Name (CategoryRename, app.renameCategory); "Verschieben" puts it below another Oberkategorie (CategoryMove,
   * app.moveCategory); "Zusammenführen" puts everything of it into another one (CategoryMerge, app.mergeCategory);
   * "Löschen" deletes the category (his choice
   * "Zuordnungen entfernen", see app.deleteCategory). The switch "Vorgang" marks a sub-category as a Vorgang (Vincent,
   * 2026-12-08); the switch "Abgeschlossen" under it closes it once it is complete and opens it again (app.setVorgang);
   * an open Vorgang below that keeps it from closing is named under them, leading there; rules leading here stay
   * (Vincent, 2026-12-26). "+ Virtuell" adds a virtual transaction with this category (addVirtual). A row of
   * Vorgänge that "Vorgänge" does not show holds their bookings and changes nothing.
   * It lists all its bookings, whatever the Zeitraum (Vincent, 2026-12-12: refunds after the Zeitraum's end were missing
   * from a Vorgang); the box on top shows them in the column "Alle" and, beside it, the Auswertung's Zeitraum (shown;
   * none with "Alles", where both would be the same): "Links alle, rechts der ausgewählte Zeitraum".
   * "Exportieren" saves the bookings as the list shows them (Vincent, 2026-12-27: "so, wie es gerade sortiert oder
   * gefiltert ist"): all of them, whatever the Zeitraum, narrowed only by the list's own filters and search.
   * With "Real" (real: the index month) a line under the sums says that they are converted while the bookings below are
   * nominal (Vincent, 2026-12-11, his choice "Nur Hinweis bei Real": a Vorgang that adds up to 0 by hand showed a small
   * minus, since every booking takes its own month's index).
   * From 1000 px the box stands on the left and the bookings beside it over the full height, like Kategorisieren and
   * Auswertung (Vincent, 2026-12-20: "an der Seite links ein paar Informationen und rechts die Transaktionen"), with
   * the same border (SplitHandle); narrower windows stack them as before.
   */
  let {
    app,
    row,
    path,
    shown = null,
    real = null,
  }: {
    app: App;
    /** The category's row over all bookings. */
    row: StatRow | null;
    path: string;
    /** The same row in the Auswertung's Zeitraum (null: no bookings there) and the Zeitraum's dates; null with "Alles". */
    shown?: { row: StatRow | null; from: string; to: string } | null;
    /** With "Real": the month whose prices the sums are in. */
    real?: string | null;
  } = $props();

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
  // "Alle" runs from the first to the last booking.
  const span = $derived.by(() => {
    let first: string | null = null;
    let last: string | null = null;
    for (const t of txs) {
      if (!first || t.date < first) first = t.date;
      if (!last || t.date > last) last = t.date;
    }
    return { first, last };
  });
  let list = $state<TxTable | null>(null);
  const day = (iso: string | null) => (iso ? showDate(iso) : '–');
  // "Ohne Unterkategorie" stands for the bookings on its parent itself; "Ohne Kategorie" has nothing to delete.
  const only = $derived(!!row?.rest);
  const target = $derived(only ? path.slice(0, path.lastIndexOf(CATEGORY_SEP)) : path);
  const kept = $derived(!!row?.hidden);
  // The title names the category; the box names only the Oberkategorie, so nothing shows twice (Vincent, 2026-12-10:
  // "eine geöffnete Kategorie ganz oben gezeigt und nochmal da drunter"). None on the top level.
  const above = $derived(path.includes(CATEGORY_SEP) ? path.slice(0, path.lastIndexOf(CATEGORY_SEP)) : null);
  const use = $derived(kept ? { manual: [], rules: [] } : app.categoryUse(target, only));
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  // A Vorgang itself (open or closed), or closed only with an Oberkategorie (then that one opens it again).
  const sub = $derived(!only && !kept && target.includes(CATEGORY_SEP));
  const vstate = $derived(sub ? app.vorgangState(target) : null);
  const level = $derived(sub ? app.archivedLevel(target) : null);
  const closedHere = $derived(vstate === 'closed');
  // Closed with an Oberkategorie: nothing here can change, "Abgeschlossen" shows it on.
  const closedAbove = $derived(!!level && !closedHere);
  const closeProblem = $derived(vstate === 'open' ? app.closeProblem(target) : null);
  // What keeps an open Vorgang from closing, named under "Abgeschlossen" and leading there (Vincent, 2026-12-08:
  // "Abschließen ist ausgegraut. Warum?").
  // Rules leading here don't block and stay (Vincent, 2026-12-26, reopen.ts).
  const blockers = $derived(vstate === 'open' ? app.closeBlockers(target) : []);
  // No Vorgang in another one (Vincent, 2026-12-26): what keeps this one from becoming a Vorgang, or, nested from before
  // or by two devices, what it is nested with, named under the switches and leading there.
  const nested = $derived(sub && vstate !== 'closed' ? app.nestedVorgaenge(target) : { above: [], below: [] });
  // The border between the box and the list on wide windows (SplitHandle), the same width as in Kategorisieren.
  let layoutEl = $state<HTMLElement | null>(null);
  const below = (p: string) => (p.startsWith(target + CATEGORY_SEP) ? p.slice(target.length + CATEGORY_SEP.length) : p.split(CATEGORY_SEP).at(-1));
  // "+ Umbuchung" (Vincent, 2026-12-26; "+ Virtuell" since 2026-12-11): a new one with this category on its first part. A level
  // that can't be chosen ("Manuell" can't either: sub-categories below, not only Vorgänge) leaves the field empty and
  // opens "Kategorie wählen" there; "Ohne Kategorie" and the hidden Vorgänge give none.
  const locked = $derived(lockedNodes(app.categoryNumbers.keys(), (p) => !!app.vorgangState(p)));
  function addTransfer() {
    if (kept || !app.categoryNumbers.has(target)) return app.newTransfer();
    if (locked.has(categoryKey(target))) return app.newTransfer({ level: target.split(CATEGORY_SEP) });
    app.newTransfer({ category: target });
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

<!-- What keeps a switch greyed out leads there: a Vorgang below or above to its screen. -->
{#snippet vorgang(v: string)}<button class="link" aria-haspopup="dialog" onclick={() => app.openStatFrom(v)}>„{below(v)}“</button>{/snippet}
{#snippet vorgaenge(list: string[])}{#each list as v, i (v)}{#if i}, {/if}{@render vorgang(v)}{/each}{/snippet}

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="statcat-title">
  <header>
    <button class="icon-btn" aria-label="Zurück" onclick={() => app.closeStat()}><Icon name="back" /></button>
    <h1 id="statcat-title"><CategoryName {app} path={path} name={row?.name ?? path.split(CATEGORY_SEP).at(-1)} mark={row?.hidden} /></h1>
  </header>
  <div class="content" class:selecting={!!app.selection}>
    <div class="layout" bind:this={layoutEl} style:--cols={app.tableView.split ? `${app.tableView.split}rem minmax(0, 1fr)` : undefined}>
    <SplitHandle {app} container={layoutEl} />
    <!-- Wide windows: the box scrolls on its own when it doesn't fit, the list beside it stays. -->
    <div class="side">
    <section class="box">
      {#if above}<div class="row pair"><span>Oberkategorie</span><span data-testid="stat-above"><CategoryName {app} path={above} /></span></div>{/if}
      <!-- Left all bookings, right the Zeitraum (Vincent, 2026-12-12; heads "Alle" and "Zeitraum", his choice A). -->
      <table class="figures" data-testid="stat-figures">
        <thead>
          <tr><td></td><th scope="col">Alle</th>{#if shown}<th scope="col">Zeitraum</th>{/if}</tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Von</th><td class="num" data-testid="stat-from">{day(span.first)}</td>
            {#if shown}<td class="num" data-testid="stat-from-period">{day(shown.from)}</td>{/if}
          </tr>
          <tr>
            <th scope="row">Bis</th><td class="num" data-testid="stat-to">{day(span.last)}</td>
            {#if shown}<td class="num" data-testid="stat-to-period">{day(shown.to)}</td>{/if}
          </tr>
          <tr>
            <th scope="row">Umsätze</th><td class="num" data-testid="stat-count">{row?.count ?? 0}</td>
            {#if shown}<td class="num" data-testid="stat-count-period">{shown.row?.count ?? 0}</td>{/if}
          </tr>
          <tr>
            <th scope="row">Summe</th><td class="num" class:income={(row?.cents ?? 0) > 0} aria-describedby={real ? 'statcat-real' : undefined} data-testid="stat-sum">{formatCents(row?.cents ?? 0)}</td>
            {#if shown}<td class="num" class:income={(shown.row?.cents ?? 0) > 0} aria-describedby={real ? 'statcat-real' : undefined} data-testid="stat-sum-period">{formatCents(shown.row?.cents ?? 0)}</td>{/if}
          </tr>
        </tbody>
      </table>
      {#if real}
        <p class="why" id="statcat-real" data-testid="stat-real">Summe real, in Preisen von {real}; die Umsätze darunter nominal.</p>
      {/if}
      {#if app.categoryNotes.get(path)}
        <p class="note" data-testid="category-note">{app.categoryNotes.get(path)}</p>
      {/if}
      {#if sub}
        <!-- Two switches, one under the other (Vincent, 2026-12-08: "einen Toggle für ist Vorgang, einen Toggle darunter
             für abgeschlossen"); what keeps it from closing stands right under them. They work during a selection too and
             end it (Vincent, 2026-12-16: "die TAs sind dann automatisch abgewählt"). -->
        <div class="row pair">
          <span id="statcat-vorgang">Vorgang</span>
          <button
            class="switch"
            role="switch"
            aria-checked={!!vstate}
            aria-labelledby="statcat-vorgang"
            aria-describedby={!vstate && nested.above.length + nested.below.length ? 'statcat-why' : undefined}
            data-testid="vorgang-switch"
            disabled={app.busy || !app.categoryNumbers.has(target) || !!app.vorgangProblem(target)}
            onclick={() => ((app.selection = null), app.setVorgang(target, vstate ? null : 'open'))}><span class="handle"></span></button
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
            disabled={app.busy || !vstate || (vstate === 'open' && !!closeProblem)}
            onclick={() => ((app.selection = null), app.setVorgang(target, closedHere ? 'open' : 'closed'))}><span class="handle"></span></button
          >
        </div>
        {#if closedAbove}
          <p class="why" id="statcat-why" data-testid="vorgang-why">Abgeschlossen mit „{level!.split(CATEGORY_SEP).at(-1)}“.</p>
        {:else if blockers.length}
          {@const n = blockers.length}
          <p class="why" id="statcat-why" data-testid="vorgang-why">
            Abschließen geht erst, wenn {#if n === 1}der Vorgang {@render vorgang(blockers[0]!)} darunter abgeschlossen ist{:else}diese {n} Vorgänge darunter abgeschlossen sind:
              {@render vorgaenge(blockers)}{/if}.
          </p>
        {:else if vstate && nested.above.length + nested.below.length}
          <!-- Nested from before 2026-12-26: it stays until one of them is switched off. -->
          <p class="why" id="statcat-why" data-testid="vorgang-why">
            Verschachtelt mit {@render vorgaenge([...nested.above, ...nested.below])}: „Vorgang“ hier oder dort ausschalten.
          </p>
        {:else if nested.above.length}
          <p class="why" id="statcat-why" data-testid="vorgang-why">Kein Vorgang im Vorgang {@render vorgang(nested.above[0]!)} möglich.</p>
        {:else if nested.below.length}
          {@const n = nested.below.length}
          <p class="why" id="statcat-why" data-testid="vorgang-why">
            Kein Vorgang möglich, solange darunter {#if n === 1}der Vorgang {@render vorgang(nested.below[0]!)} liegt{:else}{n} Vorgänge liegen: {@render vorgaenge(nested.below)}{/if}.
          </p>
        {/if}
      {/if}
      <!-- Adding stands above the list (App-Präferenzen), as on Start. -->
      <div class="btns">
        <button class="btn" aria-haspopup="dialog" aria-keyshortcuts={app.selection ? undefined : KEY.transfer} disabled={app.busy || !!app.selection} onclick={addTransfer} data-testid="stat-transfer"><Icon name="add" /><Mn text="Umbuchung" k={app.selection ? '' : KEY.transfer} /></button>
      </div>
      <!-- In the box, not under the list as in Auswertung: on the phone it would lie below every booking.
           Greyed during a selection like the buttons around it: it takes every row shown, not the marked ones. -->
      <ExportButtons sheet={() => txSheet(path, list!.current(), app.rowContext)} tab="Umsätze" name="Umsätze {path}" range={() => daysOf(list!.current().rows)} disabled={!!app.selection || !list?.current().rows.length} />
    </section>
    </div>
    <div class="txs fill">
      <TxTable bind:this={list} {app} rows={txs} ctx={app.rowContext} sel={app.selection} toggle={(id) => app.toggleSelected(id)} setSel={(n) => (app.selection = n)} testid="stat-tx" />
    </div>
    </div>
  </div>
  <DialogFooter full {status} testid="statcat-status">
    <button class="btn" aria-keyshortcuts={KEY.edit} aria-haspopup="dialog" disabled={app.busy || !!app.selection || only || !app.categoryNumbers.has(target)} onclick={() => (app.renamingCategory = target)}>
      <Mn text="Name ändern" k={KEY.edit} />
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
  /* Right under the switches or the sum, as wide as their rows (label and value together). */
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
  /* Narrow windows: box and list one under the other, as if the wrappers weren't there. */
  .layout,
  .side {
    display: contents;
  }
  /* Wide windows: the box on the left, the list beside it fills the screen's height (as in Kategorisieren). */
  @media (min-width: 1000px) and (min-height: 480px) {
    .layout {
      flex: 1 1 0;
      min-height: 0;
      display: grid;
      /* The table is where the work happens: it gets the larger part. */
      grid-template-columns: var(--cols, minmax(0, 2fr) minmax(0, 3fr));
      grid-template-rows: minmax(0, 1fr);
      grid-template-areas: 'side list';
      gap: 16px;
      position: relative;
    }
    .side {
      grid-area: side;
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-height: 0;
      overflow: auto;
      scrollbar-color: var(--md-outline) transparent;
    }
    .txs {
      grid-area: list;
      min-height: 0;
      margin: 0 -16px 0 0;
    }
  }
  @media (min-width: 1400px) and (min-height: 480px) {
    .layout {
      grid-template-columns: var(--cols, minmax(0, 1fr) minmax(0, 2fr));
    }
  }
  /* "Alle" and "Zeitraum": each value right-aligned under its head, label and values together (--pair-w). */
  .figures {
    width: 100%;
    max-width: var(--pair-w);
    border-collapse: collapse;
  }
  .figures th,
  .figures td {
    padding: 0;
    font-weight: 400;
    text-align: right;
    white-space: nowrap;
  }
  .figures th[scope='row'] {
    text-align: left;
  }
  .figures thead th {
    font: var(--md-label-large);
    color: var(--md-on-surface-variant);
  }
  .figures tr + tr > * {
    padding-top: 12px;
  }
  .figures tbody tr:first-child > * {
    padding-top: 8px;
  }
  .figures td + td,
  .figures th + th {
    padding-left: 16px;
  }
</style>
