/**
 * Every keyboard shortcut of the app, in one place (Vincent, 2026-12-07: "die selbe Funktion das selbe Shortcut
 * überall in jedem Screen"). A function has the same key on every screen, and a key belongs to one function only,
 * never to another one elsewhere. Components take their key from here: the button names it in aria-keyshortcuts and
 * underlines it with Mn. A new function gets a letter that is free here (tests/unit/shortcuts.test.ts checks).
 *
 * Letters work on the topmost layer (an open menu, else the topmost dialog, else the page), Alt+letter inside a text
 * field; Ctrl+Enter is the dialog's primary button; 1 to 4 switch the view; "/" goes to the search.
 */
export const KEY = {
  /**
   * Kategorie: the Kategorie field in the dialogs, M since 2026-12-17 (Vincent: "M öffnet dann in dem Feld die Kategorien");
   * the selection bar's "Manuell" opens "Bearbeiten" there, so it is the same function and the same key.
   */
  category: 'M',
  /** Kommentar: the selection bar's action and the Kommentar field in "Bearbeiten" (Vincent, 2026-12-17). */
  comment: 'K',
  /**
   * Bearbeiten: the selection bar's window for the marked transactions, with no field focused (Vincent, 2026-12-21: "Mir
   * fehlt B für Bearbeiten"; until then B was "Übernehmen", which now has Enter and Ctrl+Enter only).
   */
  editTx: 'B',
  /** Regel: the selection bar's action (the rules deciding the selected ones, or a new one), and "Neue Regel". */
  rule: 'R',
  /** Nachverfolgen: the selection bar's action and the Nachverfolgen field in "Bearbeiten". */
  followUp: 'N',
  /** Alle: the "Alle" box of the list with the focus (Vincent, 2026-12-08: "einfach nur A, nicht Strg A"). */
  selectAll: 'A',
  details: 'D',
  /** Überspringen: a group, or the selected transactions. */
  skip: 'Ü',
  /** Übersprungene zurückholen. */
  unskip: 'Z',
  /** Nie gruppieren: E ("Ni̲e"), since G went to "Geprüft" (Vincent, 2026-12-16). */
  neverGroup: 'E',
  /** Ändern: a hand-entered transaction; "Name ändern" of a category (Auswertung). */
  edit: 'Ä',
  /** Verschieben: a category, below another parent (its screen in Auswertung). */
  move: 'C',
  /** Zusammenführen: a category into another one (its screen in Auswertung); rules of one category ("Bereinigen"). */
  merge: 'U',
  /**
   * Löschen: the selected rules (their bar), and inside the dialogs for transactions (Manuell, a rule, the
   * lists "Regel" and "Virtuell", a category). The transactions' bar has none (Vincent, 2026-12-08).
   */
  delete: 'L',
  /** CSV importieren, and "Importieren" when matches are asked (P since 2026-12-08). */
  importCsv: 'P',
  /**
   * Virtuell: transactions entered by hand. "+ Virtuell" adds one; in selection mode the bar's "Virtuell" lists the
   * selected ones to change or delete them, and "+ Virtuell" gives up the key (like "Überspringen").
   */
  virtual: 'V',
  /**
   * Geprüft (Vincent, 2026-12-08): the selection bar's action for the marked transactions; with no selection it checks the
   * focused row (TxTable), like a tap on its symbol. G since 2026-12-16 (Vincent: "Das G steht nicht für Geprüft"; F before).
   */
  checked: 'G',
  /** Bereinigen: in Regeln, the rules that do nothing, are superfluous or could become one (Vincent, 2026-12-09). */
  cleanup: 'I',
  /** Namen vorschlagen: in Regeln for the selected rules, in the rule editor for its Name (Vincent, 2026-12-08). */
  suggestName: 'O',
  /** Filtern nach …: the menu of a cell or a details field (Vincent, 2026-12-17). */
  filterFrom: 'F',
  /**
   * Aufteilen (Vincent, 2026-12-20): the selection bar's action for one marked transaction. Every letter of the word was
   * taken, so X, shown "Aufteilen (X)".
   */
  split: 'X',
  /** "+ Anteil" in "Aufteilen": none of its letters was free, so J. */
  addPart: 'J',
  save: 'S',
  /** Fertig: closes "Bedingung ändern". */
  finish: 'T',
  undo: 'Control+Z',
  /**
   * The dialog's primary button (with its own letter). "Übernehmen" (Vincent, 2026-12-21) has only this: plain Enter
   * while nothing that takes Enter has the focus, Ctrl+Enter from everywhere.
   */
  primary: 'Control+Enter',
} as const;

/** A primary button: Ctrl+Enter and its own letter. */
export const primary = (letter: string): string => `${KEY.primary} ${letter}`;
