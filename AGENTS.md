# AGENTS.md

Rules for anyone (human or agent) working in this repo.

## What this is

Bank Statement Analyzer: an offline web app for DKB bank statements. It replaces a Python console app ("Agent Scope"). It is a static site on GitHub Pages; all data lives as files in a folder the user picks (a Cryptomator vault synced by pCloud). The plan is `docs/plan.md`; keep it up to date when a decision changes it.

- `src/`: the app (Svelte + TypeScript + Vite).
- `tests/unit/`: Vitest unit tests. `tests/e2e/`: Playwright browser tests.
- `lab/`: feasibility tests, published unchanged under `/lab/`. Each lab page is self-contained.
- `docs/plan.md`: the plan.

## Privacy

- Synthetic data only. Never look for, ask for, upload, open or commit real bank data, IBANs or names.
- Test data is generated or hand-written and obviously fake (e.g. `DE00 0000 …`, "Muster GmbH").
- The app makes no network calls except loading itself. No analytics, no telemetry, no error reporting.
- The Python app is read only in its own folder, read-only.
- The app never asks for, opens or works in a folder that holds CSV files (bank data). Statements and Python state files come in only through the file picker, one file at a time; a data folder with any `.csv` in it is refused. Never add a folder picker (`webkitdirectory`, `showDirectoryPicker`) for anything but the data folder.

## Data folder

- Each device writes only its own `log/<device>.jsonl`, always as a whole file from memory (no append).
- **Log format (Vincent, 2026-12-07):** every written line gets `v: LOG_FORMAT` (`src/lib/log/types.ts`). Adding an optional field needs no new format; when the meaning of an existing field or line changes, raise `LOG_FORMAT` and add the step from the old format to `UPGRADES` in `src/lib/log/format.ts`, with a unit test. Never rewrite old lines in the files. Discuss any persistence change with Vincent first, with the exact lines (synthetic data).
- Never read your own writes back. In the Cryptomator vault on Android a read right after a write can fail, be empty or show old content for about 5 s (folder test, 2026-11-27). The browser remembers the last seq it wrote; a re-read of the own log that is behind it is stale and must not be written over.

## UI

- The UI is German. App-Präferenzen (Vincent's doc in claude.ai) applies in full: Material 3 Expressive, Roboto Flex / Roboto Mono, fixed "Rückgängig" button in the header, no confirmation toasts, errors only at the bottom, explicit over automatic, "≈" for estimated values.
- **Alle Listen gleich (Vincent, 2026-12-07, a core rule):** every list of transactions in the app is the one shared component `src/ui/TxTable.svelte`, with the same layout and the same functions everywhere (Umsätze, Kategorisieren, Auswertung, the rule editor, the Erstattung form). The phone shows the same table with its own column choice (compact windows under 600 px) and scrolls sideways. Every list has the same head row ("Alle", Nachverfolgen, filter chips, count, "Tabelle") and the same headers (sort, drag, width, filter); each list filters its own rows. **A tap marks (Vincent, 2026-12-08, his choice over Material's "a tap opens"):** a tap marks or unmarks the row in every list, the rule editor's "Betroffene Umsätze" too (a long press does the same, as Android makes no tap of it); the details open only from "Details" (the selection bar, or the footer of a dialog holding a list: Erstattung, "Virtuell", the rule editor), on the PC also with a double click on the row (mouse only, never a double tap: every tap would wait for a second one) or Enter. "Details" keeps the selection. Taking the last one out, unchecking "Alle", the back gesture or Escape ends a selection; no bar on top: the count ("3 ausgewählt") replaces "Alle" next to its box; a selected row shows by colour only, never by a check box; actions come from the selection bar. Never build a second transaction list. Lists hold thousands of rows (Vincent has about 5300): `TxTable` builds them in steps (`shown`, `visible`, the `more` marker) and rows use `content-visibility: auto`; never render every row at once, and test list changes with `syntheticCsv(n)` from `tests/e2e/helpers.ts`.
- **Nothing moves on a state change (Vincent, 2026-12-07, a core rule):** starting or ending a selection, opening a bar or showing a count never shifts the page. Bars that come and go lie over the content (fixed) in a place reserved for them; nothing above the content disappears or appears. An E2E test measures it (`tests/e2e/lists.spec.ts`).
- **Details only show (Vincent, 2026-12-07):** "Details" opens the read-only "Umsatz" details: one plain list, field name left and value right, no exceptions; empty fields left out. Every action (Manuell with Kommentar, Regel, Nachverfolgen, Überspringen, Virtuell) starts from the selection and its bar.
- **Löschen only where it is listed (Vincent, 2026-12-08):** the transactions' selection bar has no "Löschen". "Manuell" (`src/ui/BulkCategory.svelte`) sets or deletes the selected ones' category set by hand; "Regel" lists the rules deciding them under "Neue Regel" and "Virtuell" the hand-entered ones (`src/ui/SelectionList.svelte`), selected there like in every list; a rule's editor deletes it too. Every "Löschen" says its effect in the footer before (no question; "Rückgängig" undoes it). One word for it everywhere: "Löschen", never "entfernen" for the same thing. A new rule made from transactions that rules already decide gets "Reihenfolge" in the editor (before one of them, or at the end; `src/lib/rules/conflicts.ts`).
- **No ⓘ icons (Vincent, 2026-12-07):** the UI explains itself through its labels; add an explanation only where Vincent asks for one. Fix the label instead.
- **Material first (Vincent, 2026-12-07):** when Vincent asks for behaviour that isn't Material 3, say so before building it and offer the Material way as a choice; build what he picks.
- **Sizes (Vincent, 2026-12-07):** buttons 40 px, chips 32 px (`.btn`, `.chip` in base.css, touch target 48 px via ::after), inputs 56 px. Don't make them bigger.
- **Phone type (Vincent, 2026-12-07):** on phones text is one step smaller than on the laptop, within the Material 3 type scale (body 14 px, labels 14 px); inputs stay 16 px. The tokens in `src/styles/tokens.css` do this; don't hard-code sizes in components.
- **Sub-steps are full screens (Vincent, 2026-12-07):** on the phone, a sub-menu or sub-dialog (choosing a category, the details of a transaction, a column's filter) opens as its own screen above the one it came from, never inline inside the main view or inside another dialog; the back gesture returns one screen. On the laptop the same screen is a centred dialog, except the rule editor: it fills the whole window on every size (Vincent, 2026-12-07), and its sub-screens are dialogs above it. `src/App.svelte` renders every layer and keeps the history entries.
- **Manual category only through "Manuell" (Vincent, 2026-12-07):** the "Umsatz" details dialog shows the category and never sets one. Choosing a category only marks it; only "Speichern" saves (also in the rule editor). Kommentar and Nachverfolgen can be given together with the category and together with a new rule, because afterwards the transactions leave Kategorisieren.
- **Same purpose, same component (Vincent, 2026-12-07, a core rule):** one shared component, field order, labels and sizes for the same purpose everywhere (e.g. `src/ui/CategoryFields.svelte`: Kategorie, Kommentar, Nachverfolgen in the "Manuell" dialog and the rule editor; `src/ui/RuleList.svelte`: the list of rules in Regeln and in the selection's list "Regel"; `src/ui/SplitHandle.svelte`: the two-pane border in Kategorisieren, Auswertung and the rule editor; `src/ui/DateField.svelte`: every date input; `src/ui/CategoryLayer.svelte`: "Kategorie wählen"; `src/ui/DialogFooter.svelte`: the bottom row of every dialog, what is missing left, the buttons right, the primary one last; `src/ui/reorder.svelte.ts`: the grip ═ of everything sorted by dragging (Regeln, the columns in "Tabelle", the category tree in Auswertung through `TreeReorder`), shown only in the mode "Sortieren" (`src/ui/SortToggle.svelte`, `app.sorting`), on the left of the row; the app's `rowContext` for every `TxTable`). `tests/unit/consistency.test.ts` checks the cheap ones; extend it when a new shared component comes. Before every PR, compare each touched screen with its siblings (other dialogs and lists doing the same thing) at phone and PC width and fix differences in the same PR. Vincent should never have to point out an inconsistency.
- **One icon, one meaning (2026-12-08):** an icon in `src/ui/icons.ts` stands for one thing only (the funnel is the column filter, "rule" the rules, "label" a category set by hand, "list" the Umsätze view, "vorgangOpen" and "vorgangClosed" an open and a closed Vorgang). Check its other uses before giving it to a new button.
- **Where something comes from: its symbol, not a word (Vincent, 2026-12-08):** the Kommentar column marks each note with the symbol of its source (Virtuell, Manuell, Regel, Nachverfolgen: the selection bar's icons, `NOTE_SOURCE` in `src/lib/table.ts`), never "Regel:" or "Kategorie:"; the column "Regel" shows a manual category as the Manuell symbol and "Manuell" in the primary colour, not as a chip (a chip looks tappable). Rules get no colours of their own.
- **Vorgänge (Vincent, 2026-12-08):** a sub-category can be marked as a Vorgang, open or closed (`categoryVorgang` line, `src/lib/vorgang.ts`; in code "archived" means closed): Auswertung shows the kinds its field "Vorgänge" picks and counts the others into their Oberkategorie, the export follows; "Kategorie wählen" offers a closed one only in "Manuell" after the chip "Abgeschlossene", and no rule may lead to one (the editor refuses, "Abschließen" is greyed out while one does). A Vorgang closes only once every Vorgang below it is closed. Every place that shows a category uses `src/ui/CategoryName.svelte`, which leaves the path above as it is and marks the Vorgang with its symbol and colour (open: empty box, `--vorgang-open` red; closed: box with check, `--vorgang-closed` muted green; grey already means "from a rule"); in table cells the path above is shortened first; never print a category path by hand.
- **Keys on the PC (Vincent, 2026-12-07):** every main button gets a letter of its own label: `aria-keyshortcuts` on the button and `<Mn text=… k=… />` for the underline (desktop mnemonic, shown with a mouse only). Same function, same key on every screen: take keys only from `src/lib/shortcuts.ts` (`KEY`), never spell one out in a component, and give a new function a letter that is free there (`tests/unit/shortcuts.test.ts` checks both). Letters are unique within the topmost layer; dialogs' primary button also takes `Control+Enter`. Keys are dispatched in `src/App.svelte` with `src/lib/keys.ts`; list rows handle ↑/↓/Space in `TxTable`. `tests/e2e/keys.spec.ts` checks uniqueness and underlines per screen; add new screens there. Enter in a text field never goes on to the element that gets the focus after its dialog closes (`App.svelte` prevents its default); to focus a field on open use `onMount` + `focus()`, not `autofocus` (Svelte only honours it when nothing had the focus).
- **Dates with dots (Vincent, 2026-12-08):** every date shows as TT.MM.JJJJ, whatever the browser's language. Every date input is `src/ui/DateField.svelte` (typed, also short as "1.4.26", or picked in the app's own calendar `src/ui/DatePicker.svelte` behind its icon; `min`/`max` keep it inside, `first`/`last` offer the first and last day with bookings); never use `type="date"` or the browser's calendar (`tests/unit/consistency.test.ts` checks it).
- **Category names (Vincent, 2026-12-08):** they keep case and spaces as typed ("BVE", "Sport & Gesundheit"); only white space is tidied and each level starts upper case. Comparisons ignore case and treat space, hyphen and underscore alike, and an existing name keeps its spelling (`src/lib/names.ts`). Every category has a number like the Python app's tree ids ("1.2"); typed in "Kategorie wählen" it chooses the category. **Numbers are fixed (Vincent, 2026-12-08):** a new category gets the lowest free number on its level in the step that first saves it (`src/lib/categorynumbers.ts`, added in `DataFolder.write`), and only "Name & Nummer ändern" or "Verschieben" (on the category's screen) and dragging it by its grip in Auswertung change it ("Zusammenführen" numbers the sub-categories that come new below its Zielkategorie, `src/lib/catmerge.ts`); dragging numbers every level it leaves or enters 1, 2, 3 … without gaps (Vincent, 2026-12-08; `dropNumbers`, `app.dropCategory`); never renumber categories otherwise. Renaming and moving share one step (`app.relocation`): every use of the category and its sub-categories moves along; "Zusammenführen" (`app.mergeEntries`) writes the same line types. Read them only through `app.categoryNumbers`.

## Security

- No CDN and no third-party scripts at runtime. Every dependency is pinned exactly (`.npmrc` has `save-exact`) and bundled into the build.
- The Content Security Policy in `index.html` allows only the page's own origin and no outgoing connections. Don't loosen it.
- The service worker never activates a new version on its own. A new version only takes over after the user taps "Aktualisieren", which shows the version and its changes.
- The service worker does not handle requests under `/lab/`.
- GitHub Actions: only GitHub's own actions, pinned by commit SHA, with the smallest permissions.

## How to work

- Work as hands-off as possible and go through the plan's stages in order. Ask only when a decision can't be undone or needs something only Vincent can do (phone tests, GitHub settings).
- Ask open decisions as multiple choice.
- If access or information is missing, say exactly what and stop. Don't guess or work around it.
- Branch from `main`, one pull request per piece of work. Merge it yourself once tests pass.
- Every PR that changes behaviour updates `docs/plan.md` in the same PR (Vincent, 2026-12-07).
- Done means: tests pass (paste the summary line), the build works, and the PR description says in 3 lines or fewer what to check on the phone.
- No version numbers in todos or plans; the build assigns the version.
- Never change repo settings, Pages settings or branch protection, and never force-push. Say exactly what to click instead.
- If a decision would apply to future apps too, propose a generic line for App-Präferenzen.

## Commands

```
npm ci            # install (exact versions from package-lock.json)
npm test          # unit tests
npm run build     # type check + production build to dist/
npm run test:e2e  # browser tests (Chromium) against a test build with an in-memory file layer
node scripts/update-cpi.mjs <csv>  # rewrite the bundled price index from the Bundesbank CSV (monthly task)
```
