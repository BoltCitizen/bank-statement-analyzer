<script lang="ts">
  import type { App, SearchState } from '../lib/app.svelte';
  import CategorySearch from './CategorySearch.svelte';
  import Icon from './Icon.svelte';
  /**
   * "Kategorie wählen", its own screen above the form that asked (the Kategorie dialog, the rule editor),
   * see app.pickCategory. The back arrow goes up one level first, like the back gesture (Vincent, 2026-12-07).
   */
  let { app }: { app: App } = $props();
  const req = $derived(app.pickCategory!);
  function pick(c: string | null, vorgang = false, state?: SearchState) {
    const r = app.pickCategory;
    app.pickCategory = null;
    if (r && (c || r.allowNone)) r.onpick(c, vorgang, state);
  }
  const back = () => app.categoryUp?.() || (app.pickCategory = null);
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="catpick-title">
  <header>
    <button class="icon-btn" aria-label="Zurück" onclick={back}><Icon name="back" /></button>
    <h1 id="catpick-title">{req.title ?? 'Kategorie wählen'}</h1>
  </header>
  <div class="content">
    <CategorySearch {app} current={req.current} at={req.at} allowNone={!!req.allowNone} noneLabel={req.noneLabel} archived={!!req.archived} allowNew={req.allowNew ?? true} levels={!!req.levels} vorgang={!!req.vorgang} resume={req.resume} onpick={pick} />
  </div>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    /* Above every form it opens from, "Virtuell" (13) too. */
    z-index: 14;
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
    max-width: 1040px;
    width: 100%;
    margin: 0 auto;
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      /* Wide enough for four levels side by side (CategorySearch's columns, Vincent 2026-12-16). */
      width: min(1040px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
  }
</style>
