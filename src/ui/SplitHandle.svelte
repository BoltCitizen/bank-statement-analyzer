<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { MIN_SPLIT } from '../lib/table';
  /**
   * The border between the left column and the list on wide windows (Kategorisieren and the rule editor, the same
   * width for both): dragged like a column edge in Umsätze, double-click goes back to the default; stored with the
   * table layout. The parent is the positioned grid ("--cols" from splitCols).
   */
  let { app, container }: { app: App; container: HTMLElement | null } = $props();
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  function start(e: PointerEvent) {
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    const box = container?.getBoundingClientRect();
    const left = box?.left ?? 0;
    const width = box?.width ?? 0;
    handle.setPointerCapture(e.pointerId);
    let rem = app.tableView.split ?? 0;
    const move = (ev: PointerEvent) => {
      const px = Math.min(Math.max(ev.clientX - left, MIN_SPLIT * remPx()), width - MIN_SPLIT * remPx());
      rem = px / remPx();
      app.tableView = { ...app.tableView, split: rem }; // shown at once, written on release
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      app.setTableView({ ...app.tableView, split: Math.round(rem * 10) / 10 });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<span
  class="split"
  class:set={!!app.tableView.split}
  style:left={app.tableView.split ? `calc(${app.tableView.split}rem + 2px)` : undefined}
  title="Breite ziehen · Doppelklick: zurücksetzen"
  data-testid="split"
  onpointerdown={start}
  ondblclick={() => app.setTableView({ ...app.tableView, split: undefined })}
></span>

<style>
  .split {
    display: none;
  }
  /* In the 16 px gap after the left column (default 2/5 of the row, from 1400 px 1/3). */
  @media (min-width: 1000px) {
    .split {
      display: block;
      position: absolute;
      top: 0;
      bottom: 0;
      left: calc(40% - 4.4px);
      width: 12px;
      cursor: col-resize;
      touch-action: none;
      z-index: 1;
    }
    .split::after {
      content: '';
      position: absolute;
      left: 5px;
      top: 0;
      bottom: 0;
      width: 2px;
      border-radius: 1px;
      background: var(--md-outline-variant);
    }
    .split:hover::after {
      background: var(--md-primary);
    }
  }
  @media (min-width: 1400px) {
    .split:not(.set) {
      left: calc(33.333% - 3.3px);
    }
  }
</style>
