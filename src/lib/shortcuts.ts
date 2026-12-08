/**
 * Every keyboard shortcut of the app, in one place (Vincent, 2026-12-07: "die selbe Funktion das selbe Shortcut
 * überall in jedem Screen"). A function has the same key on every screen, and a key belongs to one function only,
 * never to another one elsewhere. Components take their key from here: the button names it in aria-keyshortcuts and
 * underlines it with Mn. A new function gets a letter that is free here (tests/unit/shortcuts.test.ts checks).
 *
 * Letters work on the topmost layer (an open menu, else the topmost dialog, else the page), Alt+letter inside a text
 * field; Ctrl+Enter is the dialog's primary button; 1 to 5 switch the view; "/" goes to the search.
 */
export const KEY = {
  /** Kategorie: the selection bar's action and the Kategorie field in the dialogs. */
  category: 'K',
  /** Regel erstellen, Neue Regel. */
  rule: 'R',
  followUp: 'N',
  /** Mehr: the selection bar's overflow menu (only on narrow windows; M went to "Manuell", 2026-12-08). */
  more: 'H',
  /** Manuell: the selection bar's list of the selected ones categorized by hand (to change or delete them). */
  manual: 'M',
  /** Regeln: the selection bar's list of the rules that decide the selected ones (to change or delete them). */
  rules: 'G',
  /** Alle: the "Alle" box of the list with the focus (Vincent, 2026-12-08: "einfach nur A, nicht Strg A"). */
  selectAll: 'A',
  details: 'D',
  /** Überspringen: a group, or the selected transactions. */
  skip: 'Ü',
  /** Übersprungene zurückholen. */
  unskip: 'Z',
  /** Nie gruppieren (P since 2026-12-08: G went to "Regeln"). */
  neverGroup: 'P',
  /** Ändern: a hand-entered transaction, a category's Name (Statistik). */
  edit: 'Ä',
  /**
   * Löschen: the selected rules or cases (their bar), and inside the dialogs for transactions (hand-entered ones,
   * manual categories, the rules deciding them, a category). The transactions' bar has none (Vincent, 2026-12-08).
   */
  delete: 'L',
  /** CSV importieren, and "Importieren" when matches are asked. */
  importCsv: 'I',
  /**
   * Virtuell: transactions entered by hand. "+ Virtuell" adds one; in selection mode the bar's "Virtuell" lists the
   * selected ones to change or delete them, and "+ Virtuell" gives up the key (like "Überspringen").
   */
  virtual: 'V',
  /** Namen vorschlagen: in Regeln for the selected rules, in the rule editor for its Name (Vincent, 2026-12-08). */
  suggestName: 'O',
  newCase: 'F',
  save: 'S',
  /** Erledigt: a follow-up. */
  done: 'E',
  /** Fertig: closes "Bedingung ändern". */
  finish: 'T',
  /** Übernehmen: the migration from the Python app. */
  adopt: 'B',
  undo: 'Control+Z',
  /** The dialog's primary button (with its own letter). */
  primary: 'Control+Enter',
} as const;

/** A primary button: Ctrl+Enter and its own letter. */
export const primary = (letter: string): string => `${KEY.primary} ${letter}`;
