<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { ruleDeleteEffect, rulesDeciding } from '../lib/rules/conflicts';
  import { KEY } from '../lib/shortcuts';
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import RuleList from './RuleList.svelte';
  import TxTable from './TxTable.svelte';
  import { untrack } from 'svelte';
  /**
   * A list for the selected transactions, opened from the selection bar (Vincent, 2026-12-08): "Regel" lists the
   * rules that decide them, under "Neue Regel" for a rule from all of them; "Virtuell" the ones entered by hand. Each
   * list selects like every other one ("Alle", the count at its head); a tap opens a rule in the editor (a long press
   * selects it) and marks a transaction ("Details" shows one). "Löschen" deletes what is selected in one step and says before what it does; no
   * question (Vincent, 2026-12-08: "Rückgängig" is enough). The list stays open afterwards, also under a rule's
   * editor, so the next one can be changed; the back arrow, the back gesture and Escape close it.
   */
  let { app }: { app: App } = $props();

  const kind = untrack(() => app.listing!.kind);
  const ids = untrack(() => new Set(app.listing!.ids));
  const notes = $derived({ comments: app.folder?.state.comments, followUps: app.folder?.state.followUps });

  const rules = $derived(kind === 'rules' ? rulesDeciding(ids, app.effective, app.rules) : []);
  const rows = $derived(kind === 'virtual' ? app.transactions.filter((t) => ids.has(t.id) && t.virtual) : []);
  // "Regel" counts the selected ones, as "Manuell" does (a new rule is made from all of them); "Virtuell" the ones it holds.
  const count = $derived(kind === 'rules' ? ids.size : rows.length);
  const title = { rules: 'Regel', virtual: 'Virtuell' }[kind];
  const empty = { rules: 'Keine Regel entscheidet diese Umsätze.', virtual: 'Keiner dieser Umsätze ist virtuell.' }[kind];

  // The list's own selection (like the case form's lists); it ends with the last one taken out.
  let chosen = $state<Set<string> | null>(null);
  function toggle(id: string) {
    const next = new Set(chosen ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    chosen = next.size ? next : null;
  }
  // What left the list (deleted, or no longer decided by a rule) leaves the selection too.
  $effect(() => {
    const keys = new Set(kind === 'rules' ? rules.map((r) => r.entry.rule) : rows.map((t) => t.id));
    const cur = untrack(() => chosen);
    if (!cur || [...cur].every((id) => keys.has(id))) return;
    const rest = [...cur].filter((id) => keys.has(id));
    chosen = rest.length ? new Set(rest) : null;
  });

  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  // What "Löschen" does, before it is pressed (Vincent, 2026-12-08: no question, the footer says it).
  const status = $derived.by(() => {
    if (!chosen) return kind === 'rules' ? 'Regeln auswählen.' : 'Umsätze auswählen.';
    if (kind === 'rules') {
      const e = ruleDeleteEffect(app.transactions, app.effective, app.rules, chosen, notes);
      const after = [e.none ? `${e.none} ohne Kategorie` : '', e.other ? `${e.other} mit anderer Regel` : ''].filter(Boolean).join(', ');
      return `Löschen entfernt ${n(chosen.size, 'Regel', 'Regeln')}${after ? `; danach ${after}` : ''}.`;
    }
    return `Löschen entfernt ${n(chosen.size, 'virtuellen Umsatz', 'virtuelle Umsätze')}.`;
  });

  async function remove() {
    const sel = chosen;
    if (!sel) return;
    chosen = null;
    if (kind === 'rules') await app.deleteRules(sel, false);
    else await app.deleteVirtual(sel);
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="listing-title">
  <header>
    <button class="icon-btn" aria-label="Zurück" onclick={() => (app.listing = null)}><Icon name="back" /></button>
    <h1 id="listing-title">{title} · <span class="num">{count}</span> {count === 1 ? 'Umsatz' : 'Umsätze'}</h1>
  </header>
  <div class="content">
    {#if kind === 'rules'}
      <!-- A new rule from all selected ones, the same button as in Regeln; it goes before the rules below by default. -->
      <section class="box">
        <div class="row">
          <button class="btn" disabled={app.busy || !!chosen} aria-keyshortcuts={KEY.rule} onclick={() => app.newRuleFrom([...ids], '', '', false)}><Icon name="add" /><Mn text="Neue Regel" k={KEY.rule} /></button>
        </div>
      </section>
      <section class="box list" aria-label="Regeln dieser Umsätze">
        {#if rules.length}
          <RuleList {app} {rules} sel={chosen} setSel={(next) => (chosen = next)} ondelete={(id) => app.deleteRules(new Set([id]), false)} />
        {:else}
          <p class="muted">{empty}</p>
        {/if}
      </section>
    {:else if rows.length}
      <div class="txs">
        <TxTable {app} {rows} ctx={app.rowContext} sel={chosen} {toggle} setSel={(next) => (chosen = next)} testid="listing-tx" />
      </div>
    {:else}
      <p class="muted">{empty}</p>
    {/if}
  </div>
  <DialogFooter full {status} testid="listing-status">
    {#if kind === 'virtual'}
      <!-- A tap only marks (Vincent, 2026-12-08), so the details open from here, as from the selection bar. -->
      <button class="btn" aria-keyshortcuts={KEY.details} disabled={chosen?.size !== 1} onclick={() => chosen && (app.picking = [...chosen][0]!)}><Mn text="Details" k={KEY.details} /></button>
      <button class="btn" aria-keyshortcuts={KEY.edit} disabled={app.busy || chosen?.size !== 1} onclick={() => chosen && (app.editingVirtual = [...chosen][0]!)}><Mn text="Ändern" k={KEY.edit} /></button>
    {/if}
    <button class="btn" aria-keyshortcuts={KEY.delete} disabled={app.busy || !chosen} onclick={remove}><Mn text="Löschen" k={KEY.delete} /></button>
  </DialogFooter>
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
  /* Full screen in the full width on every window, like a category's screen in Auswertung: the table needs it. */
  .content {
    flex: 1;
    overflow: auto;
    padding: 0 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
  }
  .list {
    padding: 8px 0;
  }
  .list > p {
    padding: 8px 16px;
  }
  p {
    margin: 0;
  }
  .txs {
    margin: 0 -16px;
  }
</style>
