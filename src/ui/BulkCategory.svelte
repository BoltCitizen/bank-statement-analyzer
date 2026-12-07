<script lang="ts">
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import CategorySearch from './CategorySearch.svelte';
  import { formatCents } from '../lib/format';
  let { app }: { app: App } = $props();

  const ids = $derived(app.pickingMany ?? []);
  const txs = $derived(app.transactions.filter((t) => ids.includes(t.id)));
  const sum = $derived(txs.reduce((s, t) => s + t.amountCents, 0));
  // The manual category they all share, null if none has one, undefined if they differ.
  const current = $derived.by(() => {
    const cats = new Set(ids.map((id) => app.categories.get(id)?.category ?? null));
    return cats.size === 1 ? [...cats][0]! : undefined;
  });
  // Kommentar and Nachverfolgen go with the category (Vincent, 2026-12-07): afterwards the transactions leave Kategorisieren.
  const sharedComment = $derived.by(() => {
    const notes = new Set(ids.map((id) => app.folder?.state.comments.get(id) ?? ''));
    return notes.size === 1 ? [...notes][0]! : '';
  });
  let comment = $state('');
  let followUp = $state('');
  $effect(() => {
    comment = sharedComment;
  });
  // Choosing only marks the category; "Speichern" saves it with Kommentar and Nachverfolgen (Vincent, 2026-12-07: "nur Speichern speichert").
  // undefined: nothing chosen yet; null: "Ohne".
  let chosen = $state<string | null | undefined>(undefined);
  $effect(() => {
    if (typeof current === 'string') chosen = current;
  });
  const save = () => chosen !== undefined && app.categorizeMany(ids, chosen, { comment, followUp });
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.pickingMany = null)}><Icon name="close" /></button>
    <h1 id="bulk-title">Kategorie · <span class="num">{ids.length}</span> Umsätze</h1>
  </header>
  <div class="content">
    <section class="box">
      <div class="row">
        <span>Summe</span>
        <span class="num" class:income={sum > 0}>{formatCents(sum)}</span>
      </div>
      <label class="field">
        <span>Kommentar</span>
        <input bind:value={comment} autocomplete="off" />
      </label>
      <label class="field">
        <span>Nachverfolgen</span>
        <input bind:value={followUp} autocomplete="off" placeholder="Notiz, falls nötig" />
      </label>
    </section>
    <CategorySearch {app} current={chosen} onpick={(c) => (chosen = c)} />
  </div>
  <footer>
    <p class="chosen" class:none={chosen === undefined} role="status" data-testid="bulk-chosen">{chosen === undefined ? 'Kategorie wählen.' : `Kategorie: ${chosen ?? 'Ohne'}`}</p>
    <button class="btn filled" aria-keyshortcuts="Control+Enter S" title="Strg+Enter" disabled={chosen === undefined || app.busy} onclick={save}><Mn text="Speichern" k="S" /></button>
  </footer>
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
  footer {
    display: flex;
    align-items: center;
    gap: 8px 16px;
    flex-wrap: wrap;
    padding: 8px 16px calc(8px + env(safe-area-inset-bottom));
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  .chosen {
    flex: 1;
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .chosen.none {
    color: var(--md-on-surface-variant);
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
