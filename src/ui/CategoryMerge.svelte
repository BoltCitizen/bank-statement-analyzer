<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import { CATEGORY_SEP } from '../lib/names';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import CategoryName from './CategoryName.svelte';
  import { onMount } from 'svelte';
  import type { App } from '../lib/app.svelte';
  /**
   * "Zusammenführen" (Vincent, 2026-12-08: "alle, die jetzt bei Geschenke sind, zu Mischwaren hinzufügen"): a category,
   * leaf or node, goes into another one that is there already. Its manual categorizations, rules, notes and
   * sub-categories go along in one step (app.mergeCategory); a sub-category goes into the target's one of the same Name,
   * else it comes new below the target. Afterwards the category is gone. The Zielkategorie is chosen on its own screen
   * ("Kategorie wählen" without "Neue Kategorie"); choosing only fills the field, "Speichern" saves. Like "Verschieben".
   */
  let { app }: { app: App } = $props();

  const path = $derived(app.mergingCategory ?? '');
  let target = $state('');
  const choose = () =>
    (app.pickCategory = { current: target || null, title: 'Zielkategorie wählen', allowNew: false, levels: true, onpick: (c) => (target = app.existingCategory(c ?? '') ?? c ?? '') });
  onMount(choose);
  const problem = $derived(target ? app.mergeProblem(path, target) : null);
  const ready = $derived(!!target && !problem);
  const use = $derived(app.categoryUse(path));
  const subs = $derived(ready ? app.mergedSubcategories(path, target) : []);
  const name = (c: string) => c.split(CATEGORY_SEP).at(-1) ?? c;
  const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  // A Vorgang ends in a target that is something else (the target keeps what it is).
  const STATE = { open: 'ein offener Vorgang', closed: 'ein abgeschlossener Vorgang' } as const;
  const vorgang = $derived.by(() => {
    if (!ready) return '';
    const from = app.vorgangState(path);
    const to = app.vorgangState(target);
    return from && from !== to ? `„${name(target)}“ bleibt ${to ? STATE[to] : 'ohne Vorgang'}.` : '';
  });
  const status = $derived(
    problem ??
      (!target
        ? 'Zielkategorie fehlt.'
        : [`Ändert ${plural(use.manual.length, 'manuelle Zuordnung', 'manuelle Zuordnungen')} und ${plural(use.rules.length, 'Regel', 'Regeln')}; „${name(path)}“ gibt es danach nicht mehr.`, vorgang].filter(Boolean).join(' ')),
  );
  const save = () => ready && app.mergeCategory(path, target);
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="merge-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.mergingCategory = null)}><Icon name="close" /></button>
    <h1 id="merge-title">Zusammenführen</h1>
  </header>
  <div class="content">
    <section class="box">
      <div class="row pair"><span>Kategorie</span><span>{#if app.categoryNumbers.get(path)}<span class="nr">{app.categoryNumbers.get(path)}</span>{' '}{/if}<CategoryName {app} {path} /></span></div>
      <button class="pick" aria-keyshortcuts={KEY.category} data-testid="merge-target" onclick={choose}>
        <span class="label"><Mn text="Zielkategorie" k={KEY.category} /></span>
        <span class="value">
          {#if target}<span>{#if app.categoryNumbers.get(target)}<span class="nr">{app.categoryNumbers.get(target)}</span>{' '}{/if}<CategoryName {app} path={target} /></span>{:else}<span class="muted">Kategorie wählen</span>{/if}
          <Icon name="right" />
        </span>
      </button>
    </section>
    {#if subs.length}
      <section class="box" aria-labelledby="merge-subs">
        <h2 id="merge-subs">Unterkategorien</h2>
        {#each subs as s (s.from)}
          <div class="row pair" data-testid="merge-sub">
            <span>{s.from.slice(path.length + CATEGORY_SEP.length)}</span>
            <span><span class="nr">{app.mergedNumber(path, target, s.to)}</span>{' '}{s.to}{#if !s.into}{' '}<span class="tag">neu</span>{/if}</span>
          </div>
        {/each}
      </section>
    {/if}
  </div>
  <DialogFooter {status} bad={!!problem} testid="merge-status">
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
  .tag {
    color: var(--md-primary);
  }
  /* The same field as "Oberkategorie" in "Verschieben": label above, the value in an outlined box. */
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
