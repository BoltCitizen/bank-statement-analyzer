/**
 * A bar at the bottom that lies over the content (the selection's actions): its height as `--selbar` on the page's
 * `main` or on the dialog it lies over, so what has to stay above it can (on the PC the list boxes end above it, so
 * their last rows stay reachable; the tables' sideways bar on the phone). A Svelte action.
 */
export function reserve(node: HTMLElement): { destroy(): void } {
  const host = node.parentElement?.closest<HTMLElement>('[role="dialog"]') ?? node.closest('main') ?? document.querySelector('main') ?? document.documentElement;
  const ro = new ResizeObserver(() => host.style.setProperty('--selbar', `${node.offsetHeight}px`));
  ro.observe(node);
  return {
    destroy() {
      ro.disconnect();
      host.style.removeProperty('--selbar');
    },
  };
}
