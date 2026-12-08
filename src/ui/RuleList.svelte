<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import type { CompiledRule } from '../lib/rules/apply';
  import { whenLabel } from '../lib/rules/chips';
  import CondText from './CondText.svelte';
  import CategoryName from './CategoryName.svelte';
  import SelectAll from './SelectAll.svelte';
  import { longpress } from '../lib/longpress';
  import type { Snippet } from 'svelte';
  import { Reorder } from './reorder.svelte';
  /**
   * The one list of rules (same purpose, same component): in Regeln, and in the list "Regeln" of selected
   * transactions (Vincent, 2026-12-08). The rule's number (its place in the order, Vincent 2026-12-08), condition and
   * Name, the number of transactions it decides, its category, and a trash icon. A tap opens the rule in the editor; a
   * long press or "Alle" selects (Material), then a tap toggles. In Regeln, in the mode "Reihenfolge", a grip on the left
   * sorts (reorder.svelte.ts).
   */
  let {
    app,
    rules,
    sel,
    setSel,
    ondelete,
    sortable = false,
    total = rules.length,
    tools,
  }: {
    app: App;
    rules: CompiledRule[];
    sel: Set<string> | null;
    setSel: (next: Set<string> | null) => void;
    /** The trash icon of one rule. */
    ondelete: (rule: string) => void;
    /** The mode "Reihenfolge": the grip to drag a rule to another place (Regeln only: the whole order is there). */
    sortable?: boolean;
    /** Rules before the list's search and filter: "x von y" when fewer are shown. */
    total?: number;
    /** The list's chips in the head row, after "Alle". */
    tools?: Snippet;
  } = $props();

  let listEl = $state<HTMLElement>();
  const reorder = new Reorder(
    () => listEl,
    (ids, target, where) => app.moveRulesTo(ids, target, where),
  );
  // The dropped row stays where it was let go until the rules come in their new order; then the offsets go.
  $effect.pre(() => {
    void rules;
    reorder.settle();
  });
  /** The rows that go along when one is moved: the selection, if the row is in it. */
  const moving = (id: string) => (sel?.has(id) ? new Set(sel) : new Set([id]));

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

<div class="listhead">
  <SelectAll ids={rules.map((r) => r.entry.rule)} {sel} {setSel} />
  <!-- On the right, so nothing moves when "Alle" turns into "3 ausgewählt" (Vincent, 2026-12-07). -->
  <span class="right">
    {#if rules.length !== total}<span class="muted num" data-testid="rules-shown">{rules.length} von {total}</span>{/if}
    {@render tools?.()}
  </span>
</div>
<ul bind:this={listEl} class:dragging={!!reorder.dragging} class:dropping={reorder.dropping}>
  {#each rules as r (r.entry.rule)}
    <li data-testid="rule" data-key={r.entry.rule} class:lifted={reorder.dragging === r.entry.rule} style:transform={reorder.shift(r.entry.rule) ? `translateY(${reorder.shift(r.entry.rule)}px)` : null}>
      {#if sortable}
        <button
          class="icon-btn grip"
          data-grip
          aria-label="Verschieben: {app.ruleNames.get(r.entry.rule) ?? whenLabel(r.entry.when)}"
          title="Ziehen, oder ↑/↓"
          disabled={app.busy}
          onpointerdown={(e) => reorder.start(e, r.entry.rule, moving(r.entry.rule))}
          onkeydown={(e) => reorder.key(e, r.entry.rule, moving(r.entry.rule))}
          oncontextmenu={(e) => e.preventDefault()}><Icon name="drag" /></button
        >
      {/if}
      <button
        class="rule"
        class:selected={sel?.has(r.entry.rule)}
        use:longpress={() => toggle(r.entry.rule)}
        onclick={() => tap(r.entry.rule)}
        aria-pressed={sel ? sel.has(r.entry.rule) : undefined}
      >
        <span class="nr num" data-testid="rule-nr">{app.ruleNumbers.get(r.entry.rule) ?? ''}</span>
        <div class="name">
          {#if r.error}<span class="error">⚠ {whenLabel(r.entry.when)}</span>{:else}<CondText when={r.entry.when} />{/if}
          {#if r.error}<span class="small error">{r.error}</span>{:else if r.entry.comment}<span class="muted small">{r.entry.comment}</span>{/if}
        </div>
        <span class="num amount" aria-label="Umsätze">{app.ruleCounts.get(r.entry.rule) ?? 0}</span>
        <span class="status"><CategoryName {app} path={r.entry.category} /></span>
      </button>
      <!-- While sorting the grip takes the trash icon's room, so the rows keep their width and their text its lines. -->
      {#if !sortable}
        <button class="icon-btn" aria-label="Regel löschen: {whenLabel(r.entry.when)}" title="Regel löschen" disabled={app.busy || !!sel} onclick={() => ondelete(r.entry.rule)}><Icon name="delete" /></button>
      {/if}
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
  /* While dragging the others move aside (App-Präferenzen); not while the list takes its new order. */
  .dragging li:not(.lifted) {
    transition: transform 150ms ease;
  }
  .dropping li {
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .dragging li:not(.lifted) {
      transition: none;
    }
  }
  li.lifted {
    position: relative;
    z-index: 2;
    background: var(--md-surface-container-high);
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.3);
  }
  /* The grip takes the finger at once (no scrolling), and no menu on a long press. Left of the number, like the tree's
     in Auswertung; the row's own inset gives way to it. */
  .grip {
    flex: none;
    width: 40px;
    margin-left: 8px;
    touch-action: none;
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .dragging .grip {
    cursor: grabbing;
  }
  .nr {
    color: var(--md-on-surface-variant);
    text-align: right;
    min-width: 2ch;
  }
  .right {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    white-space: nowrap;
  }
  li > .icon-btn {
    flex: none;
  }
  .grip + .rule {
    padding-left: 4px;
    padding-right: 12px;
  }
  .rule {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 0.7fr);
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
  /* The phone: number, trash and grip take room, so the row is tighter (compact windows, under 600 px). */
  @media (max-width: 599px) {
    li {
      padding-right: 0;
    }
    .rule {
      gap: 8px;
      padding: 8px 4px 8px 12px;
    }
  }
  /* "Alle" and the count at the head of the list (Vincent, 2026-12-07: no bar on top, nothing moves). */
  .listhead {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
    min-height: 48px;
    padding: 0 16px;
  }
</style>
