<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import { CATEGORY_SEP, normalizeName } from '../lib/names';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import { onMount } from 'svelte';
  import type { App } from '../lib/app.svelte';
  /**
   * "Name ändern" (Vincent, 2026-12-08: names keep case and spaces; 2026-12-11: no numbers, "Name & Nummer ändern"
   * before): a new Name for the category's level. Its manual categorizations, rules and notes, and those of its
   * sub-categories, move along in one step (app.renameCategory); it keeps its place on the level.
   */
  let { app }: { app: App } = $props();

  const path = $derived(app.renamingCategory ?? '');
  const levels = $derived(path.split(CATEGORY_SEP));
  let name = $state('');
  $effect(() => {
    name = levels.at(-1) ?? '';
  });
  let input = $state<HTMLInputElement>();
  onMount(() => {
    input?.focus();
    input?.select();
  });
  const problem = $derived(app.renameProblem(path, name));
  const same = $derived(!problem && normalizeName(name) === levels.at(-1));
  const use = $derived(app.categoryUse(path));
  const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const status = $derived(problem ?? (same ? '' : `Ändert ${plural(use.manual.length, 'manuelle Zuordnung', 'manuelle Zuordnungen')} und ${plural(use.rules.length, 'Regel', 'Regeln')}.`));
  const save = () => !problem && !same && app.renameCategory(path, name);
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="rename-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.renamingCategory = null)}><Icon name="close" /></button>
    <h1 id="rename-title">Name ändern</h1>
  </header>
  <div class="content">
    <section class="box">
      <div class="row pair"><span>Kategorie</span><span>{path}</span></div>
      <label class="field"><span>Name</span><input bind:this={input} bind:value={name} autocomplete="off" data-testid="rename-name" onkeydown={(e) => e.key === 'Enter' && save()} /></label>
    </section>
  </div>
  <DialogFooter {status} bad={!!problem && problem !== 'Name fehlt.'} testid="rename-status">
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
