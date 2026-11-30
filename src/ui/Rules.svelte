<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { whenLabel } from '../lib/rules/chips';
  import { longpress } from '../lib/longpress';
  let { app }: { app: App } = $props();

  const sel = $derived(app.selection);
  function toggle(id: string) {
    const next = new Set(sel ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    app.selection = next.size ? next : null;
  }
  function tap(id: string) {
    if (sel) toggle(id);
    else app.editingRule = id;
  }
</script>

{#if sel}
  <div class="selbar" role="toolbar" aria-label="Auswahl">
    <button class="icon-btn" aria-label="Auswahl beenden" onclick={() => (app.selection = null)}>✕</button>
    <span class="count num" data-testid="selected-count">{sel.size}</span>
    <button class="btn text" onclick={() => (app.selection = new Set(app.rules.map((r) => r.entry.rule)))}>Alle auswählen</button>
  </div>
{/if}

<section class="box">
  <div class="row">
    <button class="btn" disabled={app.busy || !!sel} onclick={() => (app.editingRule = '')}><Icon name="add" />Neue Regel</button>
  </div>
</section>

{#if app.suggestions.length && !sel}
  <section class="box" aria-label="Vorschläge">
    <h2>Vorschläge</h2>
    <ul class="suggestions">
      {#each app.suggestions as s (s.when + s.category)}
        <li data-testid="suggestion">
          <button class="rule" onclick={() => app.editSuggestion(s)} aria-label="Vorschlag ändern: {whenLabel(s.when)}">
            <div class="name">
              <span>{whenLabel(s.when)}</span>
              <span class="muted small">{s.covers} von Hand{s.adds ? `, ${s.adds} neu` : ''}</span>
            </div>
            <span class="num amount">{s.covers + s.adds}</span>
            <span class="status">{s.category}</span>
          </button>
          <div class="btns">
            <button class="btn filled" disabled={app.busy} onclick={() => app.acceptSuggestion(s)}>Übernehmen</button>
            <button class="btn" disabled={app.busy} onclick={() => app.excludeSuggestion(s)}>Nie vorschlagen</button>
          </div>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<section class="box list" aria-label="Regeln">
  {#if app.rules.length === 0}
    <p class="muted">Noch keine Regeln.</p>
  {:else}
    <ul>
      {#each app.rules as r (r.entry.rule)}
        <li data-testid="rule">
          <button
            class="rule"
            class:selected={sel?.has(r.entry.rule)}
            use:longpress={() => toggle(r.entry.rule)}
            onclick={() => tap(r.entry.rule)}
            aria-pressed={sel ? sel.has(r.entry.rule) : undefined}
          >
            <div class="name">
              <span class:error={r.error}>{r.error ? '⚠ ' : ''}{whenLabel(r.entry.when)}</span>
              {#if r.error}<span class="small error">{r.error}</span>{:else if r.entry.comment}<span class="muted small">{r.entry.comment}</span>{/if}
            </div>
            <span class="num amount" aria-label="Umsätze">{app.ruleCounts.get(r.entry.rule) ?? 0}</span>
            <span class="status">{r.entry.category}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

{#if sel}
  <div class="actions" role="toolbar" aria-label="Aktionen für die Auswahl">
    <button disabled={app.busy} onclick={() => app.moveRules(sel, -1)}><Icon name="up" /><span>Nach oben</span></button>
    <button disabled={app.busy} onclick={() => app.moveRules(sel, 1)}><Icon name="down" /><span>Nach unten</span></button>
    <button disabled={app.busy} onclick={() => app.deleteRules(sel)}><Icon name="delete" /><span>Löschen</span></button>
  </div>
{/if}

<style>
  .small {
    font-size: 0.875rem;
  }
  p {
    margin: 0;
  }
  .list {
    padding: 8px 0;
  }
  .list > p {
    padding: 8px 16px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .suggestions {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .suggestions li {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0 -16px;
  }
  .suggestions .btns {
    padding: 0 16px;
  }
  .rule {
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 0.7fr);
    gap: 12px;
    align-items: center;
    min-height: 64px;
    padding: 8px 16px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .rule.selected {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }
  .name {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .amount {
    font-size: 1.25rem;
    text-align: center;
    min-width: 3ch;
  }
  .status {
    text-align: right;
    overflow-wrap: anywhere;
  }
  .error {
    color: var(--md-error);
  }
  .selbar {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 3;
    min-height: 64px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 16px 0 4px;
    background: var(--md-surface-container);
  }
  .count {
    flex: 1;
    font: var(--md-title-large);
  }
  .btn.text {
    border: none;
  }
  .actions {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 3;
    display: flex;
    justify-content: center;
    padding: 12px 0 calc(16px + env(safe-area-inset-bottom));
    background: var(--md-surface-container);
  }
  .actions button {
    flex: 0 1 120px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    border: none;
    background: transparent;
    font: var(--md-label-large);
    min-height: 56px;
    cursor: pointer;
  }
  .actions button:disabled {
    opacity: 0.38;
  }
  .actions :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
</style>
