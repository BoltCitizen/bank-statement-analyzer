<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { formatCents } from '../lib/format';
  /** "Nachverfolgen" for the selected transactions: one note and an optional date for all of them. */
  let { app }: { app: App } = $props();

  const ids = $derived(app.followingUp ?? []);
  const txs = $derived(app.transactions.filter((t) => ids.includes(t.id)));
  const sum = $derived(txs.reduce((s, t) => s + t.amountCents, 0));
  // The note they all share, if any, to change it.
  const shared = $derived.by(() => {
    const notes = new Set(ids.map((id) => app.followUps.get(id)));
    return notes.size === 1 ? [...notes][0] : undefined;
  });
  const open = $derived(ids.filter((id) => app.followUps.has(id)).length);
  let note = $state('');
  let due = $state('');
  $effect(() => {
    note = shared ?? '';
    due = (shared !== undefined && ids[0] && app.followUpDue.get(ids[0])) || '';
  });
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="fu-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.followingUp = null)}>✕</button>
    <h1 id="fu-title">Nachverfolgen · <span class="num">{ids.length}</span> {ids.length === 1 ? 'Umsatz' : 'Umsätze'}</h1>
  </header>
  <div class="content">
    <section class="box">
      <div class="row">
        <span>Summe</span>
        <span class="num" class:income={sum > 0}>{formatCents(sum)}</span>
      </div>
      {#if open}<p class="muted">{open} davon {open === 1 ? 'hat' : 'haben'} schon eine offene Nachverfolgung.</p>{/if}
    </section>
    <section class="box">
      <label class="field"><span>Notiz</span><input bind:value={note} autocomplete="off" onkeydown={(e) => e.key === 'Enter' && note.trim() && app.setFollowUpMany(ids, note, due || null)} /></label>
      <label class="field"><span>Bis</span><input type="date" bind:value={due} /></label>
      <div class="btns">
        <button class="btn filled" disabled={!note.trim() || app.busy} onclick={() => app.setFollowUpMany(ids, note, due || null)}>Speichern</button>
        {#if open}<button class="btn" disabled={app.busy} onclick={() => app.doneFollowUpMany(ids)}>Erledigt</button>{/if}
      </div>
    </section>
  </div>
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
  p {
    margin: 0;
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
  .btns {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(720px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
    }
  }
</style>
