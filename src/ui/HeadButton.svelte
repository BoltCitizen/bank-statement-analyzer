<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { isActive, type TableList } from '../lib/table';
  import type { ColumnKey } from '../lib/table';
  import type { RuleKey } from '../lib/ruletable';
  import Icon from './Icon.svelte';
  /**
   * The button in every column head, of the transactions and of the rules (Vincent, 2026-12-29: "solche wie
   * Transaktionen, dass das kohärent ist"). On the PC (Vincent, 2026-12-16: "Ein Click toggelt durch die Sortierung") a
   * click sorts by the column alone, each further click takes its next way, with Shift as a further level; a right-click
   * (mouse; Vincent, 2026-12-18: "rechts Klick auf Spaltenkopf filtern, nicht Doppelklick") or Alt+↓ opens the column's
   * own screen, its sorting above its filter, as a tap does on the phone (a sub-menu is a screen there). A double click
   * is just two clicks. The heads have no funnel ("nur das Symbol stört"): a filtered column's name is in colour.
   */
  let {
    app,
    source,
    key,
    wide,
    symbol = false,
    disabled = false,
  }: {
    app: App;
    /** The list and the rows its filter's values come from. */
    source: TableList;
    key: ColumnKey | RuleKey;
    wide: boolean;
    /** Shown as the check symbol, its name only read out ("Geprüft", Vincent 2026-12-11). */
    symbol?: boolean;
    disabled?: boolean;
  } = $props();

  const table = $derived(app.listTable(source));
  const label = $derived(table.head(key).label);
  const sort = $derived(table.sort());
  const at = $derived(sort.findIndex((s) => s.key === key));
  const level = $derived(sort[at]);

  const open = () => (app.filtering = { ...source, key, sort: true });
  let pointer = '';
  function click(e: MouseEvent) {
    if (wide) table.cycle(key, e.shiftKey);
    else open();
  }
  function menu(e: MouseEvent) {
    e.preventDefault();
    const kind = (e as PointerEvent).pointerType || pointer;
    if (!wide || disabled || (kind && kind !== 'mouse')) return;
    open();
  }
  function onkey(e: KeyboardEvent) {
    if (wide && e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      open();
    }
  }
</script>

<button
  class="sort"
  class:filtered={isActive(table.filters()[key])}
  {disabled}
  title={wide ? `${symbol ? `${label} · ` : ''}Klick: sortieren · Rechtsklick: sortieren und filtern` : symbol ? `${label} · sortieren und filtern` : 'Sortieren und filtern'}
  aria-haspopup={wide ? undefined : 'dialog'}
  aria-keyshortcuts={wide ? 'Alt+ArrowDown' : undefined}
  onpointerdown={(e) => (pointer = e.pointerType)}
  onclick={click}
  oncontextmenu={menu}
  onkeydown={onkey}
>
  <!-- "Geprüft" as its symbol only, the rows' check without its circle (Vincent, 2026-12-11). -->
  {#if symbol}<span class="label icon"><Icon name="check" /><span class="vh">{label}</span></span>{:else}<span class="label">{label}</span>{/if}
  {#if level}<span class="mark" data-testid="sort-{key}">{#if level.abs}<span>|</span>{/if}<Icon name={level.desc ? 'down' : 'up'} />{#if level.abs}<span>|</span>{/if}{#if sort.length > 1}<span class="num">{at + 1}</span>{/if}</span>{/if}
</button>

<style>
  .sort {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    max-width: 100%;
    min-height: var(--md-touch);
    padding: 0;
    border: none;
    background: transparent;
    font: inherit;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .sort:disabled {
    cursor: default;
    opacity: 0.38;
  }
  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mark {
    display: inline-flex;
    align-items: center;
    color: var(--md-primary);
    font-size: 0.75rem;
  }
  .mark :global(svg),
  .label.icon :global(svg) {
    width: 18px;
    height: 18px;
    fill: currentColor;
    flex: none;
  }
  .label.icon {
    display: grid;
  }
  .label.icon :global(svg) {
    width: 24px;
    height: 24px;
  }
  /* A filtered column: its name in colour, as the funnel did. */
  .sort.filtered .label {
    color: var(--md-primary);
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
