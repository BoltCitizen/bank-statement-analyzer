/**
 * Keyboard work on the PC (Vincent, 2026-12-07: "die Maus möglichst nicht benutzen"). Buttons name their
 * keys in `aria-keyshortcuts` (a letter of their label, underlined, or "Control+Enter" for saving); the
 * keys act in the topmost layer only: an open menu, else the topmost dialog, else the page.
 */

/** Focus is in a field that takes text, so a plain letter is typed, not a shortcut. */
export function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(el.type);
}

const shown = (el: Element) => el.getClientRects().length > 0;

function zIndex(el: Element | null): number {
  for (let e = el; e; e = e.parentElement) {
    const z = parseInt(getComputedStyle(e).zIndex, 10);
    if (!Number.isNaN(z)) return z;
  }
  return 0;
}

/** Where keys act: an open menu, else the topmost dialog (highest layer, then the last one), else the page. */
export function keyScope(doc: Document = document): HTMLElement {
  const menu = [...doc.querySelectorAll<HTMLElement>('[role="menu"]')].filter(shown).at(-1);
  if (menu) return menu;
  let top: HTMLElement | null = null;
  let z = -Infinity;
  for (const d of doc.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')) {
    if (!shown(d)) continue;
    const dz = zIndex(d);
    if (dz >= z) [top, z] = [d, dz];
  }
  return top ?? doc.body;
}

/** A button that can be pressed now: enabled, visible and not in an inert part (like the navigation while selecting). */
export function usable(el: HTMLElement): boolean {
  return !(el as HTMLButtonElement).disabled && !el.closest('[inert]') && shown(el);
}

/** The button in the scope that a key (as in aria-keyshortcuts, e.g. "K", "Control+Enter") presses. */
export function shortcutTarget(scope: ParentNode, key: string): HTMLElement | null {
  const k = key.toLowerCase();
  for (const el of scope.querySelectorAll<HTMLElement>('[aria-keyshortcuts]')) {
    const keys = el.getAttribute('aria-keyshortcuts')!.toLowerCase().split(/\s+/);
    if (keys.includes(k) && usable(el)) return el;
  }
  return null;
}

/** The letter of an Alt+key press, from the key's place (Alt changes the character on some systems). German layout for the umlauts. */
export function altLetter(code: string): string | null {
  const m = /^Key([A-Z])$/.exec(code);
  if (m) return m[1]!.toLowerCase();
  return ({ BracketLeft: 'ü', Quote: 'ä', Semicolon: 'ö' } as Record<string, string>)[code] ?? null;
}

/** Rows of the transaction lists in a scope. */
export const ROW = '.txtable li > button.tx';

/** The row that had the focus last, so the arrows go on from there after a dialog. */
let lastRow: HTMLElement | null = null;
export const rememberRow = (el: HTMLElement) => (lastRow = el);

/** Rows of the rule table (Regeln, Bereinigen, the list "Regel"): the same keys as the transactions' (2026-12-13). */
export const RULE_ROW = 'button.cells.rule';
/** Rows of "Nie gruppieren" and "Nie vorschlagen" in Einstellungen: the same keys too. */
export const NEVER_ROW = 'button.cells.entry';

/** The row to start from with the arrows: the last one, if it is still there, else the first in the scope. */
export function startRow(scope: HTMLElement): HTMLElement | null {
  if (lastRow?.isConnected && scope.contains(lastRow) && usable(lastRow)) return lastRow;
  return [...scope.querySelectorAll<HTMLElement>(`${ROW}, ${RULE_ROW}, ${NEVER_ROW}`)].find(usable) ?? null;
}

/** The "Alle markieren" box of the list that has the focus, else the first one in the scope. */
export function selectAllBox(scope: HTMLElement, from: EventTarget | null): HTMLInputElement | null {
  const list = from instanceof HTMLElement ? from.closest('.txtable, [data-list]') : null;
  return (list?.querySelector<HTMLInputElement>('input[data-select-all]') ?? scope.querySelector<HTMLInputElement>('input[data-select-all]')) || null;
}

/** Nothing in the scope that takes Enter has the focus: the dialog itself, the page or plain text. */
export function idle(scope: HTMLElement, target: EventTarget | null): boolean {
  // A native radio does nothing with Enter: after choosing one ("Zeitraum"), Enter applies (Vincent, 2026-12-21).
  if (target instanceof HTMLInputElement && target.type === 'radio') return true;
  if (!(target instanceof HTMLElement) || target === scope || target === target.ownerDocument.body) return true;
  return !target.closest('button, a[href], input, textarea, select, summary, [contenteditable], [role="button"], [role="checkbox"], [role="option"], [role="menuitem"], [role="radio"], [role="switch"], [role="tab"], [tabindex]:not([tabindex="-1"])');
}
