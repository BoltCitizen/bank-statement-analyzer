<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import type { CompiledRule } from '../lib/rules/apply';
  import { whenLabel } from '../lib/rules/chips';
  import CondText from './CondText.svelte';
  import SelectAll from './SelectAll.svelte';
  import { longpress } from '../lib/longpress';
  /**
   * The one list of rules (same purpose, same component): in Regeln, and in the list "Regeln" of selected
   * transactions (Vincent, 2026-12-08). Condition and Name, the number of transactions it decides, its category, and a
   * trash icon. A tap opens the rule in the editor; a long press or "Alle" selects (Material), then a tap toggles.
   */
  let {
    app,
    rules,
    sel,
    setSel,
    ondelete,
  }: {
    app: App;
    rules: CompiledRule[];
    sel: Set<string> | null;
    setSel: (next: Set<string> | null) => void;
    /** The trash icon of one rule. */
    ondelete: (rule: string) => void;
  } = $props();

  function toggle(id: string) {
    const next = new Set(sel ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSel(next.size ? next : null);
  }
  function tap(id: string) {
    if (sel) toggle(id);
    else app.editingRule = id;
  }
</script>

<div class="listhead"><SelectAll ids={rules.map((r) => r.entry.rule)} {sel} {setSel} /></div>
<ul>
  {#each rules as r (r.entry.rule)}
    <li data-testid="rule">
      <button
        class="rule"
        class:selected={sel?.has(r.entry.rule)}
        use:longpress={() => toggle(r.entry.rule)}
        onclick={() => tap(r.entry.rule)}
        aria-pressed={sel ? sel.has(r.entry.rule) : undefined}
      >
        <div class="name">
          {#if r.error}<span class="error">⚠ {whenLabel(r.entry.when)}</span>{:else}<CondText when={r.entry.when} />{/if}
          {#if r.error}<span class="small error">{r.error}</span>{:else if r.entry.comment}<span class="muted small">{r.entry.comment}</span>{/if}
        </div>
        <span class="num amount" aria-label="Umsätze">{app.ruleCounts.get(r.entry.rule) ?? 0}</span>
        <span class="status">{r.entry.category}</span>
      </button>
      <button class="icon-btn" aria-label="Regel löschen: {whenLabel(r.entry.when)}" title="Regel löschen" disabled={app.busy || !!sel} onclick={() => ondelete(r.entry.rule)}><Icon name="delete" /></button>
    </li>
  {/each}
</ul>

<style>
  .small {
    font-size: var(--text-secondary);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    align-items: center;
    padding-right: 8px;
  }
  li > .icon-btn {
    flex: none;
  }
  .rule {
    flex: 1;
    min-width: 0;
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
  /* "Alle" and the count at the head of the list (Vincent, 2026-12-07: no bar on top, nothing moves). */
  .listhead {
    display: flex;
    align-items: center;
    min-height: 48px;
    padding: 0 16px;
  }
</style>
