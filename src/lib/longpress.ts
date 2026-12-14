/**
 * Svelte action: calls onLong after a press of 500 ms without moving; a short tap stays a normal click. Only a finger
 * or a pen: a mouse selects like a file explorer, where holding the button is just a click (Vincent, 2026-12-13).
 */
export function longpress(node: HTMLElement, onLong: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let fired = false;
  let x = 0;
  let y = 0;
  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const down = (e: PointerEvent) => {
    fired = false;
    clear();
    if (e.pointerType === 'mouse') return;
    x = e.clientX;
    y = e.clientY;
    timer = setTimeout(() => {
      fired = true;
      onLong();
    }, 500);
  };
  const move = (e: PointerEvent) => {
    if (Math.abs(e.clientX - x) > 10 || Math.abs(e.clientY - y) > 10) clear();
  };
  // The click after a long press must not also open the entry.
  const click = (e: MouseEvent) => {
    if (fired) {
      e.stopImmediatePropagation();
      e.preventDefault();
      fired = false;
    }
  };
  const menu = (e: Event) => e.preventDefault();
  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', clear);
  node.addEventListener('pointercancel', clear);
  node.addEventListener('pointerleave', clear);
  node.addEventListener('click', click, true);
  node.addEventListener('contextmenu', menu);
  return {
    update(fn: () => void) {
      onLong = fn;
    },
    destroy() {
      clear();
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', clear);
      node.removeEventListener('pointercancel', clear);
      node.removeEventListener('pointerleave', clear);
      node.removeEventListener('click', click, true);
      node.removeEventListener('contextmenu', menu);
    },
  };
}
