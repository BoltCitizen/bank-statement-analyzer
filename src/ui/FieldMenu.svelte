<script lang="ts">
  import { onMount } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { formatCents, formatDate } from '../lib/format';
  import { COLUMN, fieldFilter } from '../lib/table';
  import { KEY } from '../lib/shortcuts';
  import Icon from './Icon.svelte';
  import Mn from './Mn.svelte';
  let { app }: { app: App } = $props();

  // The menu of a cell (right-click on the PC) or a field of the details (a long press, or right-click), Vincent
  // 2026-12-17: a Material menu at the pointer (Android's desktop guide: context menus on a secondary click). Its one
  // entry opens the column's filter filled in from the field; more entries may follow.
  const m = $derived(app.fieldMenu!);
  const t = $derived(app.transactions.find((x) => x.id === m.tx));
  const def = $derived(COLUMN.get(m.key)!);
  const f = $derived(t ? fieldFilter(def, t, app.rowContext, m.sources) : null);
  // What the entry names: the value as the filter will hold it.
  const what = $derived.by(() => {
    if (!f) return '';
    if (f.kind === 'amount') return formatCents(f.min ?? 0);
    if (f.kind === 'date') return formatDate(f.from ?? '');
    if (f.kind === 'choice') return f.values[0] ?? 'Ohne';
    if (f.values?.length) return f.values.join(', ');
    return f.without?.length ? 'Ohne' : f.text;
  });

  let menuEl = $state<HTMLElement>();
  let pos = $state({ left: 0, top: 0 });
  onMount(() => {
    // Kept inside the window: it opens below and right of the pointer, else above or left of it.
    const r = menuEl!.getBoundingClientRect();
    const left = m.x + r.width > window.innerWidth - 8 ? Math.max(8, m.x - r.width) : m.x;
    const top = m.y + r.height > window.innerHeight - 8 ? Math.max(8, m.y - r.height) : m.y;
    pos = { left, top };
    menuEl!.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  });
  const close = () => (app.fieldMenu = null);
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }
</script>

<svelte:window onkeydowncapture={key} onresize={close} />

<!-- Closes on a new press, not on a click: the finger lifted after the long press that opened it clicks here. -->
<button class="scrim" aria-label="Menü schließen" tabindex="-1" onpointerdown={(e) => (e.preventDefault(), close())} oncontextmenu={(e) => (e.preventDefault(), close())}></button>
<ul class="menu" role="menu" aria-label="Feld {def.label}" bind:this={menuEl} style:left="{pos.left}px" style:top="{pos.top}px" data-testid="field-menu">
  <li>
    <button role="menuitem" aria-keyshortcuts={KEY.filterFrom} disabled={!f} onclick={() => app.filterFrom(m)}
      ><Icon name="filter" /><span class="text"><Mn text="Filtern nach „{what}“" k={KEY.filterFrom} /></span></button
    >
  </li>
</ul>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 40;
    border: none;
    background: transparent;
    cursor: default;
  }
  /* Material 3 menu: a container one step above the content, 48 px items with a leading icon. */
  .menu {
    position: fixed;
    z-index: 41;
    min-width: 200px;
    max-width: min(420px, calc(100vw - 16px));
    margin: 0;
    padding: 8px 0;
    list-style: none;
    border-radius: var(--md-shape-card);
    background: var(--md-surface-container-high);
    color: var(--md-on-surface);
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.3);
  }
  .menu button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    padding: 0 16px;
    border: none;
    background: transparent;
    font: inherit;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .menu button:hover,
  .menu button:focus-visible {
    background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
    outline: none;
  }
  .menu :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
    flex: none;
    color: var(--md-on-surface-variant);
  }
  .menu button:disabled {
    opacity: 0.38;
  }
  .text {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
