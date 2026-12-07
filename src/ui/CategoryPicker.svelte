<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { counterparty } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import { COLUMNS } from '../lib/table';
  import { whenLabel } from '../lib/rules/chips';
  let { app }: { app: App } = $props();

  const tx = $derived(app.transactions.find((t) => t.id === app.picking));
  const cur = $derived(app.picking ? app.categories.get(app.picking) : undefined);
  // Read-only here: a category is set through "Kategorie" in the selection bar, never from the details (Vincent, 2026-12-07).
  const eff = $derived(app.picking ? app.effective.get(app.picking) : undefined);
  const note = $derived(app.picking ? app.notes.get(app.picking) : undefined);
  // Every statement field (Vincent, 2026-12-07: "wirklich alle Details?"), empty ones left out; the head line shows name, amount, date, purpose already.
  const SKIP = new Set(['party', 'date', 'amount', 'purpose', 'category', 'comment', 'source']);
  const fields = $derived(
    tx
      ? COLUMNS.filter((c) => !SKIP.has(c.key))
          .map((c) => {
            const v = c.get(tx, { category: () => '', comment: () => '' });
            return { label: c.label, value: c.kind === 'date' ? (v ? formatDate(String(v)) : '') : String(v ?? '') };
          })
          .filter((f) => f.value)
      : [],
  );
  const ruleOf = $derived(eff?.rule ? app.rules.find((r) => r.entry.rule === eff.rule)?.entry : undefined);
  // Follow-up: editing it inline in the transaction box.
  let fuEditing = $state(false);
  let fuNote = $state('');
  let fuDue = $state('');
  const fu = $derived(app.picking ? app.followUps.get(app.picking) : undefined);
  function editFollowUp() {
    fuNote = fu ?? '';
    fuDue = (app.picking && app.followUpDue.get(app.picking)) || '';
    fuEditing = true;
  }
  async function saveFollowUp() {
    if (!tx || !fuNote.trim()) return;
    fuEditing = false;
    await app.setFollowUp(tx.id, fuNote, fuDue || null);
  }

  const deviceName = (entryId: string) => {
    const dev = entryId.slice(0, entryId.lastIndexOf(':'));
    return app.folder?.state.devices.get(dev) ?? dev;
  };
</script>

{#if tx}
  <div class="layer" role="dialog" aria-modal="true" aria-labelledby="pick-title">
    <header>
      <button class="icon-btn" aria-label="Schließen" onclick={() => (app.picking = null)}>✕</button>
      <h1 id="pick-title">Umsatz</h1>
    </header>
    <div class="content">
      <section class="box">
        <div class="row">
          <span>{counterparty(tx)}</span>
          <span class="num" class:income={tx.amountCents > 0}>{tx.pending ? '≈ ' : ''}{formatCents(tx.amountCents)}</span>
        </div>
        <span class="muted">{formatDate(tx.date)} · {tx.purpose}</span>
        {#if app.caseByTx.get(tx.id)}<span class="muted small" data-testid="tx-case">Erstattung: {app.caseByTx.get(tx.id)!.name}</span>{/if}
        {#if tx.virtual}<span class="muted small">Virtuell</span>{/if}
        <span class="muted small" data-testid="tx-category">Kategorie: {eff ? `${eff.category}${eff.rule ? ` (Regel: ${ruleOf ? whenLabel(ruleOf.when) : eff.rule})` : ' (manuell)'}` : 'ohne'}</span>
        {#if note}<span class="muted small note">{note}</span>{/if}
        <dl class="fields" data-testid="tx-fields">
          <dt>Buchungsdatum</dt>
          <dd class="num">{formatDate(tx.date)}</dd>
          {#each fields as f (f.label)}
            <dt>{f.label}</dt>
            <dd class:num={f.label === 'IBAN'}>{f.value}</dd>
          {/each}
        </dl>
        {#if fuEditing}
          <div class="fu-edit">
            <label class="field"><span>Nachverfolgen</span><input bind:value={fuNote} autocomplete="off" onkeydown={(e) => e.key === 'Enter' && saveFollowUp()} /></label>
            <label class="field"><span>Bis</span><input type="date" bind:value={fuDue} /></label>
            <button class="btn filled" disabled={!fuNote.trim() || app.busy} onclick={saveFollowUp}>Speichern</button>
          </div>
        {:else if fu !== undefined}
          <p class="followup" data-testid="followup">⚑ {app.followUpDue.get(tx.id) ? `${formatDate(app.followUpDue.get(tx.id)!)} · ` : ''}{fu}</p>
        {/if}
        <div class="btns">
          {#if !fuEditing}
            <button class="btn" disabled={app.busy} onclick={editFollowUp}>{fu !== undefined ? 'Notiz ändern' : 'Nachverfolgen'}</button>
            {#if fu !== undefined}<button class="btn" disabled={app.busy} onclick={() => app.doneFollowUp(tx.id)}>Erledigt</button>{/if}
          {/if}
          {#if tx.virtual}
            <button class="btn" disabled={app.busy} onclick={() => (app.editingVirtual = tx.id)}>Ändern</button>
          {/if}
        </div>
        {#if cur?.conflict}
          <p class="conflict" role="note">
            ⚠ Zwei Geräte haben das gleichzeitig geändert: {deviceName(cur.conflict.loser)} „{cur.conflict.loserCategory ?? 'ohne'}“,
            {deviceName(cur.conflict.winner)} „{cur.category ?? 'ohne'}“. Es gilt die spätere Änderung, bis eine neue Kategorie gesetzt wird.
          </p>
        {/if}
      </section>
    </div>
  </div>
{/if}

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 12;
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
  .content {
    flex: 1;
    overflow: auto;
    padding: 0 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  .small {
    font-size: var(--text-secondary);
  }
  .note {
    white-space: pre-line;
  }
  .fields {
    margin: 4px 0 0;
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 2px 12px;
    font-size: var(--text-secondary);
  }
  .fields dt {
    color: var(--md-on-surface-variant);
  }
  .fields dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .followup {
    margin: 0;
    color: var(--md-primary);
  }
  .fu-edit {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .conflict {
    margin: 0;
    color: var(--md-error);
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(720px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
  }
</style>
