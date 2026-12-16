<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import NoteField from './NoteField.svelte';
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
  let mixed = $state(false);
  $effect(() => {
    note = shared ?? '';
    mixed = shared === undefined;
  });
  // Emptied (the trash icon), "Speichern" closes the open ones, as emptying the field does in "Manuell" and the rule
  // editor; there is no "Erledigt" beside it (Vincent, 2026-12-11: "der Mülleimer tut das gleiche"). With none open, or
  // "Verschiedene" not edited, an empty note changes nothing: "Notiz fehlt.".
  const closes = $derived(!note.trim() && !mixed && open > 0);
  const ready = $derived(!!note.trim() || closes);
  // Only the note, like the Python app (Vincent, 2026-12-07); a date already set on a transaction is kept.
  const save = () => ready && app.setFollowUpMany(ids, note);
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="fu-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.followingUp = null)}><Icon name="close" /></button>
    <h1 id="fu-title">Nachverfolgen · <span class="num">{ids.length}</span> {ids.length === 1 ? 'Umsatz' : 'Umsätze'}</h1>
  </header>
  <div class="content">
    <section class="box">
      {#if open}<p class="muted">{open} davon {open === 1 ? 'hat' : 'haben'} schon eine offene Nachverfolgung.</p>{/if}
      <!-- The note field has the keyboard at once (Vincent, 2026-12-08: "soll das Feld mit Notiz gleich aktiv sein"). -->
      <NoteField label="Notiz" bind:value={note} bind:mixed required focus onenter={save} k={KEY.delete} />
    </section>
  </div>
  <DialogFooter status={ready ? '' : 'Notiz fehlt.'}>
    <button class="btn filled" aria-keyshortcuts={primary(KEY.save)} title="Strg+Enter" disabled={!ready || app.busy} onclick={save}><Mn text="Speichern" k={KEY.save} /></button>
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
