<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import CategoryFields from './CategoryFields.svelte';
  import { untrack } from 'svelte';
  import { formatCents } from '../lib/format';
  import { manualDeleteEffect } from '../lib/rules/conflicts';
  import { sharedValue } from '../lib/followups';
  /**
   * "Manuell" (Vincent, 2026-12-08): the category set by hand for the selected ones. "Speichern" sets the chosen one,
   * "Löschen" takes it away from those that have one (a rule or none applies again), like a rule in its editor.
   */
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
  // Both show what they share, undefined if they differ; emptied, they take theirs away (Vincent, 2026-12-09: "dann
  // kann das Follow-up weg"); different ones each keep their own until the field is edited.
  const sharedComment = $derived(sharedValue(ids.map((id) => app.folder?.state.comments.get(id))));
  const sharedFollowUp = $derived(sharedValue(ids.map((id) => app.folder?.state.followUps.get(id))));
  let comment = $state('');
  let commentMixed = $state(false);
  let followUp = $state('');
  let followUpMixed = $state(false);
  $effect(() => {
    comment = sharedComment ?? '';
    commentMixed = sharedComment === undefined;
  });
  $effect(() => {
    followUp = sharedFollowUp ?? '';
    followUpMixed = sharedFollowUp === undefined;
  });
  // Choosing only marks the category; "Speichern" saves it with Kommentar and Nachverfolgen (Vincent, 2026-12-07: "nur Speichern speichert").
  // undefined: nothing chosen yet; null: "Ohne". The same fields in the same order as the rule editor (CategoryFields).
  let chosen = $state<string | null | undefined>(undefined);
  // Chosen with "Neuer Vorgang": "Speichern" makes it an open Vorgang in the same step (Vincent, 2026-12-09).
  let newVorgang = $state(false);
  $effect(() => {
    if (typeof current === 'string') chosen = current;
  });
  // Those with a manual category, for "Löschen", and what applies to them afterwards: the footer says it before.
  const manual = $derived(txs.filter((t) => !!app.categories.get(t.id)?.category));
  const after = $derived(manualDeleteEffect(manual, app.rules, { comments: app.folder?.state.comments, followUps: app.folder?.state.followUps }));
  const status = $derived.by(() => {
    if (!manual.length) return chosen === undefined ? 'Kategorie wählen.' : '';
    const text = [after.rule ? `${after.rule} mit Regel` : '', after.none ? `${after.none} ohne Kategorie` : ''].filter(Boolean).join(', ');
    return `Löschen: ${manual.length} manuell, danach ${text}.`;
  });
  // Choosing is the usual aim: "Kategorie wählen" opens at once unless they share one category set by hand (then
  // "Löschen" may be the aim; its back arrow leads to "Löschen" in any case).
  const autoOpen = untrack(() => typeof current !== 'string');
  const save = () => chosen !== undefined && app.categorizeMany(ids, chosen, { comment: commentMixed ? undefined : comment, followUp: followUpMixed ? undefined : followUp, vorgang: newVorgang });
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.pickingMany = null)}><Icon name="close" /></button>
    <h1 id="bulk-title">Manuell · <span class="num">{ids.length}</span> {ids.length === 1 ? 'Umsatz' : 'Umsätze'}</h1>
  </header>
  <div class="content">
    <section class="box">
      <div class="row pair">
        <span>Summe</span>
        <span class="num" class:income={sum > 0}>{formatCents(sum)}</span>
      </div>
    </section>
    <CategoryFields {app} bind:category={chosen} bind:newVorgang bind:comment bind:commentMixed bind:followUp bind:followUpMixed allowNone archived {autoOpen} backToPicker />
  </div>
  <DialogFooter {status} testid="bulk-chosen">
    <button class="btn" aria-keyshortcuts={KEY.delete} disabled={!manual.length || app.busy} onclick={() => app.deleteManual(manual.map((t) => t.id))}><Mn text="Löschen" k={KEY.delete} /></button>
    <button class="btn filled" aria-keyshortcuts={primary(KEY.save)} title="Strg+Enter" disabled={chosen === undefined || app.busy} onclick={save}><Mn text="Speichern" k={KEY.save} /></button>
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
