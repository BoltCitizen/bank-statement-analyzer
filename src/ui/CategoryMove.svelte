<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import { CATEGORY_SEP, joinCategory, parentOf } from '../lib/names';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import { onMount } from 'svelte';
  import type { App } from '../lib/app.svelte';
  /**
   * "Verschieben" (Vincent, 2026-12-08: rebuilding the category tree): a category, leaf or node, goes below another
   * Oberkategorie or to the top level. Its sub-categories, manual categorizations, rules, notes and numbers move along
   * in one step (app.moveCategory); it keeps its Name and gets the lowest free number there. The Oberkategorie is chosen
   * on its own screen ("Kategorie wählen"), where a new one can be made; choosing only fills the field, "Speichern" saves.
   */
  let { app }: { app: App } = $props();

  const path = $derived(app.movingCategory ?? '');
  const name = $derived(path.split(CATEGORY_SEP).at(-1) ?? '');
  let parent = $state('');
  $effect(() => {
    parent = parentOf(path);
  });
  const choose = () =>
    (app.pickCategory = { current: parent || null, allowNone: true, noneLabel: 'Oberste Ebene', title: 'Oberkategorie wählen', levels: true, onpick: (c) => (parent = c ?? '') });
  onMount(choose);
  const problem = $derived(app.moveProblem(path, parent));
  const same = $derived(parent === parentOf(path));
  const next = $derived(joinCategory(parent, name));
  const use = $derived(app.categoryUse(path));
  const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const status = $derived(problem ?? (same ? '' : `Ändert ${plural(use.manual.length, 'manuelle Zuordnung', 'manuelle Zuordnungen')} und ${plural(use.rules.length, 'Regel', 'Regeln')}.`));
  const save = () => !problem && !same && app.moveCategory(path, parent);
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="move-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.movingCategory = null)}><Icon name="close" /></button>
    <h1 id="move-title">Verschieben</h1>
  </header>
  <div class="content">
    <section class="box">
      <div class="row"><span>Kategorie</span><span>{#if app.categoryNumbers.get(path)}<span class="nr">{app.categoryNumbers.get(path)}</span>{' '}{/if}{path}</span></div>
      <button class="pick" aria-keyshortcuts={KEY.category} data-testid="move-parent" onclick={choose}>
        <span class="label"><Mn text="Oberkategorie" k={KEY.category} /></span>
        <span class="value">{parent || 'Oberste Ebene'}<Icon name="right" /></span>
      </button>
      {#if !problem && !same}
        <div class="row"><span>Neu</span><span data-testid="move-next"><span class="nr">{app.movedNumber(path, parent)}</span>{' '}{next}</span></div>
      {/if}
    </section>
  </div>
  <DialogFooter {status} bad={!!problem} testid="move-status">
    <button class="btn filled" aria-keyshortcuts={primary(KEY.save)} title="Strg+Enter" disabled={!!problem || same || app.busy} onclick={save}><Mn text="Speichern" k={KEY.save} /></button>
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
  .row > span:last-child {
    text-align: right;
    overflow-wrap: anywhere;
  }
  /* The same field as "Kategorie" in the Kategorie dialog (CategoryFields): label above, the value in an outlined box. */
  .pick {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .value {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: var(--md-field-height);
    padding: 0 8px 0 16px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
    overflow-wrap: anywhere;
  }
  .value :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
    flex: none;
  }
  .pick:focus-visible {
    outline: none;
  }
  .pick:focus-visible .value {
    outline: 2px solid var(--md-primary);
    outline-offset: -1px;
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
