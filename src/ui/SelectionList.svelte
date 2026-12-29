<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { rulesDeciding } from '../lib/rules/conflicts';
  import { deleteEffect, ruleDeleteText } from '../lib/rules/cleanup';
  import { KEY } from '../lib/shortcuts';
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import RuleTable from './RuleTable.svelte';
  import { untrack } from 'svelte';
  /**
   * A list for the selected transactions, opened from the selection bar (Vincent, 2026-12-08): "Regel" lists the
   * rules that decide them, under "Neue Regel" for a rule from all of them (the list "Virtuell" went on 2026-12-17: the
   * virtual ones are changed and deleted in "Bearbeiten"). It selects like every other list ("Alle", the count at its
   * head); a tap opens a rule in the editor (a long press selects it). "Löschen" deletes what is selected in one step and says before what it does; no
   * question (Vincent, 2026-12-08: "Rückgängig" is enough). The list stays open afterwards, also under a rule's
   * editor, so the next one can be changed; the back arrow, the back gesture and Escape close it.
   */
  let { app }: { app: App } = $props();

  const ids = untrack(() => new Set(app.listing!.ids));
  // From Bereinigen: the rules covering marked manual categorizations (those decide them once the manual ones go).
  const given = untrack(() => (app.listing!.rules ? new Set(app.listing!.rules) : null));

  const rules = $derived(given ? app.rules.filter((r) => given.has(r.entry.rule)) : rulesDeciding(ids, app.effective, app.rules, app.partRules));
  // No rule decides a part (Vincent, 2026-12-20): a new rule from parts only would decide none of them.
  const partsOnly = untrack(() => [...ids].every((id) => app.transactions.some((t) => t.id === id && t.part)));
  // "Regel" counts the selected ones (a new rule is made from all of them).
  const count = ids.size;
  const title = 'Regel';
  const empty = 'Keine Regel entscheidet diese Umsätze.';

  // The list's own selection (like every list's); it ends with the last one taken out.
  let chosen = $state<Set<string> | null>(null);
  function toggle(id: string) {
    const next = new Set(chosen ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    chosen = next.size ? next : null;
  }
  // What left the list (deleted, or no longer decided by a rule) leaves the selection too.
  $effect(() => {
    const keys = new Set(rules.map((r) => r.entry.rule));
    const cur = untrack(() => chosen);
    if (!cur || [...cur].every((id) => keys.has(id))) return;
    const rest = [...cur].filter((id) => keys.has(id));
    chosen = rest.length ? new Set(rest) : null;
  });

  // What "Löschen" does, before it is pressed (Vincent, 2026-12-08: no question, the footer says it).
  const status = $derived.by(() => {
    if (!chosen) return 'Regeln auswählen.';
    return ruleDeleteText(chosen.size, deleteEffect(app.cleanupInput(), chosen));
  });

  async function remove() {
    const sel = chosen;
    if (!sel) return;
    chosen = null;
    await app.deleteRules(sel, false);
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="listing-title">
  <header>
    <button class="icon-btn" aria-label="Zurück" onclick={() => (app.listing = null)}><Icon name="back" /></button>
    <h1 id="listing-title">{title} · <span class="num">{count}</span> {count === 1 ? 'Umsatz' : 'Umsätze'}</h1>
  </header>
  <div class="content">
    <!-- A new rule from all selected ones, the same button as in Regeln; it goes before the rules below by default. -->
      <section class="box">
        <div class="row">
          <button class="btn" disabled={app.busy || !!chosen || partsOnly} aria-describedby={partsOnly ? 'listing-why' : undefined} aria-keyshortcuts={KEY.rule} onclick={() => app.newRuleFrom([...ids], '', '', false)}><Icon name="add" /><Mn text="Neue Regel" k={KEY.rule} /></button>
        </div>
        {#if partsOnly}<p class="why" id="listing-why" data-testid="listing-why">Regeln entscheiden keine Anteile.</p>{/if}
      </section>
      <section class="box list fill" aria-label="Regeln dieser Umsätze">
        {#if rules.length}
          <RuleTable {app} list="tx-rules" {rules} sel={chosen} setSel={(next) => (chosen = next)} ondelete={(id) => app.deleteRules(new Set([id]), false)} />
        {:else}
          <p class="muted">{empty}</p>
        {/if}
      </section>
  </div>
  <DialogFooter full {status} testid="listing-status">
    <button class="btn" aria-keyshortcuts={KEY.delete} disabled={app.busy || !chosen} onclick={remove}><Mn text="Löschen" k={KEY.delete} /></button>
  </DialogFooter>
</div>

<style>
  .why {
    margin: 4px 0 0;
    color: var(--md-on-surface-variant);
    font: var(--md-body-small);
  }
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
</style>
