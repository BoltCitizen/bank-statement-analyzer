<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import { onMount } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { sharedValue } from '../lib/followups';
  /** "Nachverfolgen" for the selected transactions: one note for all of them. */
  let { app }: { app: App } = $props();

  const ids = $derived(app.followingUp ?? []);
  // The note they all share ("" none), to change it; undefined when theirs differ: then the field reads "Verschiedene",
  // like Kommentar and Nachverfolgen in "Manuell" (Vincent, 2026-12-09).
  const shared = $derived(sharedValue(ids.map((id) => app.followUps.get(id))));
  const open = $derived(ids.filter((id) => app.followUps.has(id)).length);
  let note = $state('');
  $effect(() => {
    note = shared ?? '';
  });
  // The note field has the keyboard at once (Vincent, 2026-12-08: "soll das Feld mit Notiz gleich aktiv sein").
  let input = $state<HTMLInputElement>();
  onMount(() => input?.focus());
  // Only the note, like the Python app (Vincent, 2026-12-07); a date already set on a transaction is kept.
  const save = () => note.trim() && app.setFollowUpMany(ids, note);
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="fu-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.followingUp = null)}><Icon name="close" /></button>
    <h1 id="fu-title">Nachverfolgen · <span class="num">{ids.length}</span> {ids.length === 1 ? 'Umsatz' : 'Umsätze'}</h1>
  </header>
  <div class="content">
    <section class="box">
      {#if open}<p class="muted">{open} davon {open === 1 ? 'hat' : 'haben'} schon eine offene Nachverfolgung.</p>{/if}
      <label class="field"><span>Notiz</span><input bind:this={input} bind:value={note} autocomplete="off" placeholder={shared === undefined ? 'Verschiedene' : undefined} onkeydown={(e) => e.key === 'Enter' && save()} /></label>
    </section>
  </div>
  <DialogFooter status={note.trim() ? '' : 'Notiz fehlt.'}>
    {#if open}<button class="btn" aria-keyshortcuts={KEY.done} disabled={app.busy} onclick={() => app.doneFollowUpMany(ids)}><Mn text="Erledigt" k={KEY.done} /></button>{/if}
    <button class="btn filled" aria-keyshortcuts={primary(KEY.save)} title="Strg+Enter" disabled={!note.trim() || app.busy} onclick={save}><Mn text="Speichern" k={KEY.save} /></button>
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
