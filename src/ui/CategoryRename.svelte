<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import { CATEGORY_SEP, normalizeName } from '../lib/names';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import { onMount } from 'svelte';
  import type { App } from '../lib/app.svelte';
  /**
   * "Name & Nummer ändern" (Vincent, 2026-12-08: names keep case and spaces; numbers are fixed and changed only here): a new
   * Name and Nummer for the category's level. Its manual categorizations, rules, notes and numbers, and those of its
   * sub-categories, move along in one step (app.renameCategory). The Nummer field shows the parent's number before it
   * (Material prefix text); a number another category on the level has is swapped, and the status line says so.
   */
  let { app }: { app: App } = $props();

  const path = $derived(app.renamingCategory ?? '');
  const levels = $derived(path.split(CATEGORY_SEP));
  let name = $state('');
  let number = $state('');
  const full = $derived(app.categoryNumbers.get(path) ?? '');
  const prefix = $derived(full.includes('.') ? full.slice(0, full.lastIndexOf('.') + 1) : '');
  const old = $derived(app.localNumber(path));
  $effect(() => {
    name = levels.at(-1) ?? '';
    number = String(app.localNumber(path));
  });
  let input = $state<HTMLInputElement>();
  onMount(() => {
    input?.focus();
    input?.select();
  });
  const n = $derived(Number(number.trim()));
  const problem = $derived(app.renameProblem(path, name) ?? app.numberProblem(path, number));
  const renamed = $derived(!problem && normalizeName(name) !== levels.at(-1));
  const renumbered = $derived(!problem && n !== old);
  const same = $derived(!problem && !renamed && !renumbered);
  const holder = $derived(renumbered ? app.numberHolder(path, n) : null);
  const use = $derived(app.categoryUse(path));
  const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const status = $derived(
    problem ??
      [
        renamed ? `Ändert ${plural(use.manual.length, 'manuelle Zuordnung', 'manuelle Zuordnungen')} und ${plural(use.rules.length, 'Regel', 'Regeln')}.` : '',
        holder ? `„${holder.split(CATEGORY_SEP).at(-1)}“ bekommt die Nummer ${prefix}${old}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
  );
  const save = () => !problem && !same && app.renameCategory(path, name, n);
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="rename-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.renamingCategory = null)}><Icon name="close" /></button>
    <h1 id="rename-title">Name & Nummer ändern</h1>
  </header>
  <div class="content">
    <section class="box">
      <div class="row pair"><span>Kategorie</span><span>{path}</span></div>
      <label class="field"><span>Name</span><input bind:this={input} bind:value={name} autocomplete="off" data-testid="rename-name" onkeydown={(e) => e.key === 'Enter' && save()} /></label>
      <label class="field">
        <span>Nummer</span>
        <span class="affix">
          {#if prefix}<span class="nr" data-testid="rename-prefix">{prefix}</span>{/if}
          <input bind:value={number} inputmode="numeric" autocomplete="off" class="num" data-testid="rename-number" onkeydown={(e) => e.key === 'Enter' && save()} />
        </span>
      </label>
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
  /* Material prefix text: the parent's number stands in the field, before what is typed. */
  .affix {
    display: flex;
    align-items: center;
    min-height: var(--md-field-height);
    padding-left: 16px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
  }
  .affix:focus-within {
    outline: 2px solid var(--md-primary);
    outline-offset: -1px;
  }
  .field .affix input {
    flex: 1;
    min-width: 0;
    min-height: 0;
    padding: 0 16px 0 0;
    border: none;
    outline: none;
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
