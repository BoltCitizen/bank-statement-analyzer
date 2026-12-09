<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { CHECKS, deleteEffect, mergeWays, ruleDeleteText } from '../lib/rules/cleanup';
  import type { RuleSection } from '../lib/ruletable';
  import { categoryKey } from '../lib/names';
  import { KEY } from '../lib/shortcuts';
  import DialogFooter from './DialogFooter.svelte';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  import RuleTable from './RuleTable.svelte';
  import TxTable from './TxTable.svelte';
  import { coveredDeleteEffect, coveredDeleteText, coveringRules, type Covered } from '../lib/rules/covered';
  import type { OwnColumn, OwnLine } from '../lib/table';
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

  // "Manuell wie Regel" (Vincent, 2026-12-09), the last section: manual categorizations a rule already gives the same
  // category, in the shared table with two columns of their own, "Manuell" and "Regel" (his choice), what differs between
  // them reddish: Kommentar, and whether there is a Nachverfolgen and its note.
  const covered = $derived.by(() => {
    void app.rules;
    void app.effective;
    void app.transactions;
    void app.followUps;
    return app.coveredManual();
  });
  const coveredBy = $derived(new Map(covered.map((c) => [c.tx, c])));
  const txRows = $derived(app.transactions.filter((t) => coveredBy.has(t.id)));
  // Each side's Kommentar and Nachverfolgen; a value only the other side has shows as "kein …" here, both reddish.
  function side(c: Covered | undefined, which: 'manual' | 'rule'): OwnLine[] {
    if (!c) return [];
    const mine = which === 'manual' ? c.manual : c.byRule;
    const out: OwnLine[] = [];
    if (which === 'rule') out.push({ label: 'Regel', text: `${app.ruleNumbers.get(c.rule) ?? ''} · ${app.ruleNames.get(c.rule) ?? ''}` });
    if (c.manual.comment || c.byRule.comment) out.push({ icon: which === 'manual' ? 'label' : 'rule', label: 'Kommentar', text: mine.comment || 'kein Kommentar', diff: c.differs.comment });
    if (c.manual.followUp || c.byRule.followUp) out.push({ icon: 'flag', label: 'Nachverfolgen', text: mine.followUp || 'kein Nachverfolgen', diff: c.differs.followUp });
    return out;
  }
  const own: { replaces: ('rule' | 'comment')[]; columns: OwnColumn[] } = {
    // They show what "Regel" ("Manuell" on every row here) and "Kommentar" (the manual side) would repeat.
    replaces: ['rule', 'comment'],
    columns: [
      { key: 'manualSide', label: 'Manuell', min: 10, grow: 2, lines: (t) => side(coveredBy.get(t.id), 'manual') },
      { key: 'ruleSide', label: 'Regel', min: 10, grow: 2, lines: (t) => side(coveredBy.get(t.id), 'rule') },
    ],
  };
  let txChosen = $state<Set<string> | null>(null);
  function toggleTx(id: string) {
    const next = new Set(txChosen ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    txChosen = next.size ? next : null;
  }
  $effect(() => {
    const keys = coveredBy;
    const cur = untrack(() => txChosen);
    if (!cur || [...cur].every((id) => keys.has(id))) return;
    const rest = [...cur].filter((id) => keys.has(id));
    txChosen = rest.length ? new Set(rest) : null;
  });
  const txPicked = $derived(txChosen ? covered.filter((c) => txChosen!.has(c.tx)) : []);
  // "Regel": the rule covering the marked ones in its editor, which returns here; several: their list first.
  function openRule() {
    const rules = coveringRules(txPicked, app.rules);
    if (rules.length === 1) app.editingRule = rules[0]!.entry.rule;
    else if (rules.length) app.listing = { kind: 'rules', ids: txPicked.map((c) => c.tx), rules: rules.map((r) => r.entry.rule) };
  }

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

  // What "Löschen" does, before it is pressed (Vincent, 2026-12-08: no question, the footer says it).
  // Löschen acts on everything marked in all sections, as one step; the manual ones are told with the rules as they are after it.
  const status = $derived.by(() => {
    if (!chosen && !txChosen) return sections.length && covered.length ? 'Regeln oder Umsätze auswählen.' : covered.length ? 'Umsätze auswählen.' : 'Regeln auswählen.';
    const parts: string[] = [];
    if (chosen) parts.push(ruleDeleteText(chosen.size, deleteEffect(app.cleanupInput(), chosen)));
    if (txChosen) {
      const st = app.folder?.state;
      const rulesAfter = chosen ? app.rules.filter((r) => !chosen!.has(r.entry.rule)) : app.rules;
      parts.push(coveredDeleteText(coveredDeleteEffect(txPicked, txRows, rulesAfter, { comments: st?.comments, followUps: st?.followUps }, st?.ruleNotes ?? new Set()), !!chosen));
    }
    return parts.join(' ');
  });

  async function remove() {
    const rules = chosen ?? new Set<string>();
    const txs = txChosen ?? new Set<string>();
    if (!rules.size && !txs.size) return;
    chosen = txChosen = null;
    await app.cleanUp(rules, txs);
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
      {/if}
      {#if covered.length}
        <div class="txsection" data-testid="cleanup-section" data-check="manual">
          <h3>Manuell wie Regel · <span class="num">{covered.length}</span></h3>
        </div>
        <TxTable {app} rows={txRows} ctx={app.rowContext} sel={txChosen} toggle={toggleTx} setSel={(next) => (txChosen = next)} testid="cleanup-tx" {own} />
      {/if}
      {#if !sections.length && !covered.length}
        <p class="muted" data-testid="cleanup-empty">Nichts zu bereinigen.</p>
      {/if}
    </section>
  </div>
  <DialogFooter full {status} testid="cleanup-status">
    <!-- A tap only marks a transaction (Vincent, 2026-12-08), so its details open from here. -->
    <button class="btn" aria-keyshortcuts={KEY.details} disabled={txChosen?.size !== 1 || !!chosen} onclick={() => txChosen && (app.picking = [...txChosen][0]!)}><Mn text="Details" k={KEY.details} /></button>
    <!-- Only for marked transactions: a rule of the table opens its editor with a tap. -->
    <button class="btn" aria-keyshortcuts={KEY.rule} disabled={app.busy || !txChosen} onclick={openRule}><Mn text="Regel" k={KEY.rule} /></button>
    <button class="btn" aria-keyshortcuts={KEY.merge} disabled={app.busy || !mergeable} onclick={() => chosen && app.mergeRules(chosen)}><Mn text="Zusammenführen" k={KEY.merge} /></button>
    <button class="btn" aria-keyshortcuts={KEY.delete} disabled={app.busy || (!chosen && !txChosen)} onclick={remove}><Mn text="Löschen" k={KEY.delete} /></button>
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
  /* The head of "Manuell wie Regel", like the rule table's sections. */
  .txsection {
    padding: 24px 16px 8px;
  }
  .txsection h3 {
    margin: 0;
    font: var(--md-title-medium);
  }
  p {
    margin: 0;
  }
</style>
