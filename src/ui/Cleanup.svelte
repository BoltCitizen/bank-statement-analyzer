<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { CHECKS, deleteEffect, mergeWays } from '../lib/rules/cleanup';
  import type { RuleSection } from '../lib/ruletable';
  import { categoryKey } from '../lib/names';
  import { KEY } from '../lib/shortcuts';
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import RuleTable from './RuleTable.svelte';
  import { untrack } from 'svelte';
  /**
   * "Bereinigen" (Vincent, 2026-12-09), from Regeln: one list, the rule table in a section per check (rules/cleanup.ts),
   * the rules of a finding under each other with what differs reddish ("Sind zwei Regeln z.B. ähnlich stehen sie
   * untereinander, mit den Unterschieden kenntlich"). Nothing goes by itself (App-Präferenzen): the rules are selected
   * like in every rule list (a long press, then taps; a tap without selection opens the editor, which returns here), and
   * "Löschen" or "Zusammenführen" act on them, each one step for "Rückgängig". The footer says before what Löschen does.
   */
  let { app }: { app: App } = $props();

  // Found again after every change (each "Löschen", "Zusammenführen" or edit in the editor above).
  const findings = $derived.by(() => {
    void app.rules;
    void app.effective;
    void app.transactions;
    return app.cleanups();
  });
  const byId = $derived(new Map(app.rules.map((r) => [r.entry.rule, r])));
  const sections = $derived<RuleSection[]>(
    CHECKS.map((c) => ({
      key: c.key,
      title: c.label,
      groups: findings.filter((f) => f.check === c.key).map((f) => ({ rules: f.rules.map((id) => byId.get(id)!).filter(Boolean), marks: f.marks, parts: f.parts })),
    })).filter((s) => s.groups.length),
  );

  // The list's own selection (like every list's); what left the list leaves it too.
  let chosen = $state<Set<string> | null>(null);
  $effect(() => {
    const keys = new Set(findings.flatMap((f) => f.rules));
    const cur = untrack(() => chosen);
    if (!cur || [...cur].every((id) => keys.has(id))) return;
    const rest = [...cur].filter((id) => keys.has(id));
    chosen = rest.length ? new Set(rest) : null;
  });
  const picked = $derived(chosen ? app.rules.filter((r) => chosen!.has(r.entry.rule)) : []);
  // "Zusammenführen" needs two or more rules of one category, all readable.
  const mergeable = $derived(picked.length >= 2 && picked.every((r) => categoryKey(r.entry.category) === categoryKey(picked[0]!.entry.category)) && mergeWays(picked).length > 0);

  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  // What "Löschen" does, before it is pressed (Vincent, 2026-12-08: no question, the footer says it).
  const status = $derived.by(() => {
    if (!chosen) return 'Regeln auswählen.';
    const e = deleteEffect(app.cleanupInput(), chosen);
    const after = [e.none ? `${e.none} ohne Kategorie` : '', e.other ? `${e.other} mit anderer Kategorie` : ''].filter(Boolean).join(', ');
    return `Löschen entfernt ${n(chosen.size, 'Regel', 'Regeln')}; ${after ? `danach ${after}` : 'keine Kategorie ändert sich'}.`;
  });

  async function remove() {
    const sel = chosen;
    if (!sel) return;
    chosen = null;
    await app.deleteRules(sel, false);
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="cleanup-title">
  <header>
    <button class="icon-btn" aria-label="Zurück" onclick={() => (app.cleaning = false)}><Icon name="back" /></button>
    <h1 id="cleanup-title">Bereinigen</h1>
  </header>
  <div class="content">
    <section class="box list" aria-label="Gefundene Regeln">
      {#if sections.length}
        <RuleTable {app} {sections} sel={chosen} setSel={(next) => (chosen = next)} ondelete={(id) => app.deleteRules(new Set([id]), false)} testid="cleanup-rule" />
      {:else}
        <p class="muted" data-testid="cleanup-empty">Nichts zu bereinigen.</p>
      {/if}
    </section>
  </div>
  <DialogFooter full {status} testid="cleanup-status">
    <button class="btn" aria-keyshortcuts={KEY.merge} disabled={app.busy || !mergeable} onclick={() => chosen && app.mergeRules(chosen)}><Mn text="Zusammenführen" k={KEY.merge} /></button>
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
  /* Full screen in the full width on every window: the table needs it. */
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
