<script lang="ts" module>
  import type { IconName } from './icons';
  export interface HeadMenuItem {
    label: string;
    icon: IconName;
    /** A sort choice: ticked when the list sorts that way. */
    checked?: boolean;
    /** A line above it. */
    sep?: boolean;
    /** `add`: Shift was held (a sort choice becomes a further level). */
    run: (add: boolean) => void;
  }
</script>

<script lang="ts">
  /**
   * A column header's menu on the PC (Vincent, 2026-12-11: "Klick öffnet Menü"): Material's menu under the header, its
   * sort choices with the current one ticked, then "Filter …". With Shift a sort choice is added as a further level, as
   * Shift on the header did before. It lies in the top layer (popover), above boxes that clip or move their content; a
   * click outside, Escape, Tab, scrolling or a resized window closes it, and the focus goes back to the header.
   */
  import { onMount, untrack } from 'svelte';
  import Icon from './Icon.svelte';
  let { anchor, label, items, end = false, onclose }: { anchor: HTMLElement; label: string; items: HeadMenuItem[]; end?: boolean; onclose: (pointer: boolean) => void } = $props();

  // Kept from the start: the props go with the menu when it closes.
  const header = untrack(() => anchor);
  const end_ = untrack(() => end);
  let el = $state<HTMLElement>();
  let left = $state(0);
  let top = $state(0);
  const buttons = () => [...(el?.querySelectorAll<HTMLButtonElement>('button') ?? [])];

  // pointer: closed by a press outside it (on its own header too, whose click then must not open it again).
  function close(back = true, pointer = false) {
    onclose(pointer);
    if (back) header.focus({ preventScroll: true });
  }
  function choose(e: MouseEvent, item: HeadMenuItem) {
    item.run(e.shiftKey);
    close();
  }

  onMount(() => {
    if (!el) return;
    el.showPopover?.();
    // Under the header, its left edge at the header's (a right-aligned header: its right edge), inside the window.
    const a = header.getBoundingClientRect();
    const m = el.getBoundingClientRect();
    const pad = 8;
    left = Math.max(pad, Math.min(end_ ? a.right - m.width : a.left, window.innerWidth - m.width - pad));
    top = a.bottom + m.height + pad <= window.innerHeight ? a.bottom : Math.max(pad, a.top - m.height);
    (buttons().find((b) => b.getAttribute('aria-checked') === 'true') ?? buttons()[0])?.focus({ preventScroll: true });

    const outside = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node)) close(!(e.target as HTMLElement | null)?.closest?.('button, input, [tabindex]'), true);
    };
    const onScroll = (e: Event) => e.target !== el && close(false);
    const onResize = () => close(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault(); // not also the back gesture (App.svelte)
        close();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey, true);
    };
  });

  // ↑/↓ go round the items, Home/End to the first and last (WAI-ARIA menu).
  function key(e: KeyboardEvent) {
    const all = buttons();
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const go = (j: number) => {
      e.preventDefault();
      all[(j + all.length) % all.length]?.focus();
    };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(all.length - 1);
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<ul class="menu" role="menu" aria-label={label} popover="manual" bind:this={el} style:left="{left}px" style:top="{top}px" onkeydown={key} data-testid="head-menu">
  {#each items as item (item.label)}
    {#if item.sep}<li role="separator"></li>{/if}
    <li role="none">
      <button role={item.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={item.checked} tabindex="-1" onclick={(e) => choose(e, item)}>
        <Icon name={item.icon} />
        <span class="text">{item.label}</span>
        {#if item.checked}<span class="tick"><Icon name="check" /></span>{/if}
      </button>
    </li>
  {/each}
</ul>

<style>
  /* Material's menu: a surface container, 8 px above and below, 48 px items with a leading symbol. */
  .menu {
    position: fixed;
    inset: auto;
    margin: 0;
    min-width: 200px;
    max-width: min(320px, calc(100vw - 16px));
    padding: 8px 0;
    list-style: none;
    border: none;
    border-radius: var(--md-shape-card);
    background: var(--md-surface-container);
    color: var(--md-on-surface);
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.3);
    overflow: visible;
    z-index: 20;
  }
  [role='separator'] {
    margin: 8px 0;
    border-top: 1px solid var(--md-outline-variant);
  }
  button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    padding: 0 12px;
    border: none;
    background: transparent;
    font: var(--md-label-large);
    color: inherit;
    text-align: left;
    cursor: pointer;
    white-space: nowrap;
  }
  button:hover {
    background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
  }
  button:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: -2px;
  }
  .text {
    flex: 1;
  }
  button :global(svg) {
    width: 24px;
    height: 24px;
    flex: none;
    fill: var(--md-on-surface-variant);
  }
  .tick :global(svg) {
    fill: var(--md-primary);
  }
  .tick {
    display: grid;
  }
</style>
