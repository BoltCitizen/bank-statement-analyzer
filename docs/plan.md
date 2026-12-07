# Bank Statement Analyzer – Plan Web-App

As of 2026-11-26 · Vincent. Started from the plan doc in claude.ai; this file is the current version.

## Goal and decisions

The frozen Python console app gets rebuilt as an offline web app. It runs from a static page, and all data lives as files in the Cryptomator vault. The feasibility test passed. It covered creating a file, overwriting it without "(1)" copies, reopening it after a restart, and a round trip from phone to laptop and back. That test used single files, not a folder.

| Topic | Decision |
| --- | --- |
| Phone | Vanadium on GrapheneOS; files through the Cryptomator Android 3.0 document provider |
| Laptop | Brave with the File System Access flag on; Chromium as fallback; vault mounted by Cryptomator desktop |
| Sync | pCloud, through the vault |
| Server | None. No app-level encryption, because the vault already encrypts |
| UI | German; App-Präferenzen applies in full |
| Python app | Frozen: only blocking fixes until the migration is done |
| Stack | Svelte + TypeScript + Vite; Vitest and Playwright; fonts and all code bundled |
| Implementation | A Claude Code project with a coordinator (beta), working in a new GitHub repo; cloud threads build and merge their own PRs once tests pass |

## Scope and stages

The first release is built in five stages. The phone is usable for daily categorizing after stage 1. Each stage ships on its own and uses the data files of the stages before it unchanged.

1. **Import and categorize.** Import DKB CSVs, keep the transaction identity stable, apply rules, categorize by hand, and migrate the Python app's state. Migration is in this stage on purpose: without it, the phone would start empty and the two apps would drift apart.
2. **Statistics.** Totals per category and period, derived from the data only and never stored. View "Statistik": Monat, Jahr or Alles (stepping with Davor / Danach; opens on the month of the newest booking), income, expenses and balance, then a category tree (parents add up their children) with the total and Ø per month; uncategorized splits into income and expenses. The average divides by calendar months, the running period only up to today, "Alles" from the first to the last booking. Opening a category lists its bookings; a tap changes the category.
3. **Rule suggestions.** Removed from the UI (Vincent, 2026-12-01: the "Vorschläge" section in Regeln is gone; Kategorisieren covers this need). The logic in `src/lib/suggest.ts` and the "Nie vorschlagen" exclusions stay: Kategorisieren uses the exclusions for its rule proposal. What it did: the app proposes rules from manual categorizations. A proposal only takes effect after "Übernehmen". Shown in "Regeln" above the rules: for each category, the conditions that cover its manual categorizations no rule covers yet, from the most stable field (Mandatsreferenz, Gläubiger-ID, IBAN, party, then a word of the purpose). A suggestion never touches a transaction categorized differently by hand and must do more than repeat one manual choice. "Übernehmen" adds it at the end of the rules, a tap opens it prefilled in the editor, "Nie vorschlagen" excludes the fragment (the Python app's exclusions are migrated).
4. **Follow-up and virtual transactions.** Mark transactions to follow up. Add transactions that are not on the statement, such as cash (virtual transactions, like the Python app's). In the transaction layer: "Nachverfolgen" with a note and an optional date ("Bis"), shown with ⚑ in the list until "Erledigt"; a chip "Nachverfolgen · N" filters the open ones. "+ Virtuell" (named by Vincent, 2026-11-30) adds a virtual transaction (direction, amount, date, party, purpose, note). "Erwartet" (≈) and "Mit Buchung verknüpfen" were removed on Vincent's choice (2026-11-30); old entries with them show as plain virtual transactions, linked ones stay hidden. The filter "Herkunft" (Auszug / Virtuell) lists the virtual ones to manage them. Hand-entered transactions are deleted through selection mode; statement bookings can't be deleted. Rules and statistics include hand-entered transactions.
5. **Reimbursement tracking.** Group expenses with the reimbursements they should bring (business trips: employer; health costs: insurer), and show what is still open. View "Erstattungen": cases with name, open amount (≈ while open) and Offen / Erledigt, plus the total still open. The case form adds expenses and reimbursements by search (chips with trash to remove; a transaction belongs to one case at most), an optional expected amount (empty = the expenses in full) and "Abgeschlossen". A case is done when nothing is open or it is closed by hand. Deleting works through selection mode.

**Fast categorizing ("Kategorisieren", Vincent, 2026-11-30):** the Python app's "Categorization" workflow as its own main view (nav: Umsätze, Kategorisieren, Statistik, Erstattungen, Regeln). Of the transactions without category and without open follow-up it shows one group at a time, formed like the Python app: every word (2+ characters, numbers 3+ digits, casefolded) of payer, payee and purpose, and every whole IBAN, Gläubiger-ID, Mandats- or Kundenreferenz; the one with the largest total wins ("Modus", Vincent 2026-12-01: Größte Summe (absolute amounts, default), Größte Einnahmen, Größte Ausgaben, Meiste Umsätze). The start screen shows no rule (Vincent, 2026-12-07: like the Python app). The Gruppe box shows the group's criterion and figures, with only "Überspringen" and "Nie gruppieren" (Vincent, 2026-12-07: no other buttons; they concern the group, not the entries). Everything else starts from the list: "Alle markieren" on the list or a tap selects, then the selection bar; "Regel erstellen" opens the rule editor with the condition prefilled from the chosen ones like the Python app (every value all its transactions share as "is", every shared word run as "contains", joined with AND, without "Nie vorschlagen" fragments; Vincent chose this over the group word alone, 2026-11-30). The editor is the one dialog for rules: the editable condition, "Betroffene Umsätze (N)" (collapsed by default, Vincent 2026-12-07; the count and how many have no category yet show in the head, a tap opens the shared table with all of them), category and comment, "Speichern". "Kategorie" in the bar categorizes the selected ones by hand (one step); "Überspringen" (until the app closes, never stored), "Nie gruppieren" (stored; listed and removable in Einstellungen). A tap selects transactions; "Regel erstellen" for them opens the editor with the same suggestion from just those. Then the next group comes. In Umsätze, long press selects any transactions for one category ("Löschen" only when all selected are hand-entered).

### Next stages (Vincent, 2026-11-30)

Built in this order after the first release. Open points are listed under "Open questions"; a stage with an open point waits for Vincent's answer.

6. **Statistik as a tree.** The category list becomes a tree, top to bottom and indented, like every multi-level hierarchy in App-Präferenzen (not left to right: that doesn't fit the phone's width; Claude, 2026-11-30). Each category with sub-categories has ▸ / ▾ to show or hide them; the state is remembered per device. A tap on the row lists its bookings. Besides Monat, Jahr and Alles, a fourth choice "Zeitraum" takes exact dates Von–Bis; Davor / Danach then move by the length of that period. On the phone Ø/Monat stands under the name, so names keep their width. Built 2026-11-30.
7. **Statistik export.** Exports the whole tree (period, mode, income, expenses, balance, then every category with its level, path, total, Ø per month and count; in real values when "Real" is on) as CSV, ODS and XLSX (Vincent, 2026-11-30). Built 2026-11-30. CSV in UTF-8 with semicolons and decimal commas, so LibreOffice and Excel open it directly. ODS and XLSX are written by the app itself (a small store-only zip writer, no library). The file is saved through the browser's download.
8. **Inflation.** An optional switch "Real" in Statistik shows amounts in prices of a reference month (default: the newest month of the index), using the Destatis consumer price index (VPI, 2020 = 100, monthly), bundled in the app (Vincent, 2026-11-30). The app never fetches it. Source is the Bundesbank series BBDP1.M.DE.N.VPI.C.A00000.I20.A (Destatis data; the GENESIS API needs an account); values the Bundesbank marks as its own estimate are left out. New values come in two ways: a monthly scheduled task refreshes the bundled file (`scripts/update-cpi.mjs`) and merges it, which may ship on its own (Vincent's wish), and the user can import that series' CSV under "?" in Statistik (stored as a log entry "cpi"; a later import wins per month). The "Real" button names the newest index month. Months after that use the newest index and are marked "≈". Built 2026-11-30.
9. **Gruppen.** Seeing and managing groups and their totals. Today a group exists only in Kategorisieren: uncategorized transactions that share a word or a value, computed, never stored, gone once categorized; its total shows in its head. What Vincent means is open.
10. **Regeln clearer.** The Regeln view is hard to understand. Changes open.
11. **Bereinigen.** The app finds, by itself, (a) manual categorizations that a rule already gives the same category, (b) rules whose transactions an earlier rule with the same category already decides, and (c) rules with the same category that can become one ("A ODER B") without changing any transaction's category. They are listed and only removed or merged after an explicit action (App-Präferenzen: never remove automatically); the whole clean-up is one step for "Rückgängig". A manual categorization that differs from the rule is an exception and is never offered. Details open.
12. **Remove the Python migration** (Vincent, 2026-11-30: the import from Python can go). Waits until Vincent confirms that a new run of the fixed migration worked (2026-11-30: "Nie gruppieren" from ignored_volume_entries.csv did not take effect). Removes Einstellungen → "Python-App", the migration code and its tests; migration entries already in the logs keep working. The "Nie gruppieren" entries, their merging and their list in Einstellungen stay, because Kategorisieren uses them. Ships with the next bigger update, not on its own.

Not in scope: other banks, multi-user, any server or cloud API.

## Architecture and file layout

Each device writes only its own files. That way pCloud never has two versions of one file to reconcile. The app code comes from a static page (GitHub Pages) and is cached for offline use. The data never leaves the vault, and the page makes no network calls except loading itself.

Data flow: GitHub Pages (app code only) → phone (Vanadium) and laptop (Brave), each running offline → each reads all files and writes only its own through Cryptomator (Android document provider / desktop mount) → pCloud syncs the encrypted vault files.

**Vault layout** (one app folder in the vault; folder access confirmed by the folder test):

| Path | Written by | Content |
| --- | --- | --- |
| `log/<device>.jsonl` | That device only | Append-only list of changes: categorization, rule edit, follow-up, virtual transaction, reimbursement link, undo |

- **Device names:** the first entry of each device's log holds its name. There is no shared `devices.json`, so no file is written by two devices. The browser remembers which log is its own.
- **Current state = all CSVs + all logs merged by time.** Nothing derived is stored, which follows App-Präferenzen (keep external data in the original, compute derived values).
- **Two devices change the same transaction before syncing:** the later change wins, and the transaction is marked so the conflict is visible. It is never resolved silently. Each change records which change it replaced, so a conflict is only marked when the writer had not seen the other device's change. A new entry's time is never earlier than the newest entry its device has read, so a clock that is behind can't reorder a deliberate change.
- **No CSV folders (Vincent, 2026-11-30):** the app never works in a folder that holds CSV files. A data folder with any `.csv` in it (checked by name, up to 4 levels deep, nothing opened) is refused, and a remembered one stops opening. Bank CSVs only ever come in through the file picker, one file at a time.
- **Import (Vincent, 2026-11-30):** statements are imported only by picking a file in the app; there is no import folder, so a changed or deleted file in the vault can't change the data. The import copies each new row, raw cells unchanged, into the importing device's log, with the file's hash, its format and its header. From then on the source file doesn't matter. The same file again is recognized by its hash.
- **Size:** at about 200 transactions a month, the logs grow by roughly 1 MB a year including the copied rows (estimate). No compaction is needed in the first release.
- **Sync conflict copies** that Cryptomator or pCloud create anyway get detected and reported with an error; they are not merged automatically.
- **Undo** (fixed "Rückgängig" button) appends an undo entry to the log; nothing is deleted from it.
- **Fallback if folder access fails on the phone:** one file per device (phone and laptop), each picked once on both devices. Each device still writes only its own file.

## Data model

A transaction gets its ID once, at first import, and keeps it. Everything else refers to that ID, never to the bank's fields. That way a field DKB reformats can't break categorizations again.

**Formats:** the format is recognized from the header line. Each known DKB format has its own entry (current format; the format before 2023 from public descriptions, not yet checked against a real file). An unknown header, a wrong column count, an unreadable date or amount, or a file that isn't text is refused as a whole, with the reason and the header shown; nothing is imported from it. Files are read as UTF-8, or as Windows-1252 if they aren't valid UTF-8.

**Identity on import:**

1. Map the row onto the current DKB columns, normalize it (date, amount, whitespace and case) and build a fingerprint from date, amount, counterparty (payee of an expense, payer of an income) and purpose. Status, value date, references and the other party are left out, because they change or not every format has them. Rows that are identical on the same day get an occurrence number, so two identical coffees stay two transactions. So the same booking from two overlapping files, or from two formats, is one transaction.
2. The fingerprint matches an existing transaction → known, nothing is stored. A pending booking that is now booked is marked booked.
3. No match, but an existing transaction in the file's period with the same date and amount is no longer in the file, and its IBAN or purpose agree (several: narrowed by IBAN, then Kundenreferenz, like the Python app) → re-link to its ID and store the new row with the old key.
4. Several candidates, or only a weak match → the user picks ("Zuordnen"); the app never guesses.
5. No match → new transaction. Its ID is derived from its first key, so two devices importing the same file before syncing produce the same IDs.

The result line says how many rows are new, already known, re-linked, and how many transactions of the period the file no longer lists.

| Entity | Stored as | Rule |
| --- | --- | --- |
| Transaction | Imported row (raw cells) in the importing device's log | The bank data stays unchanged; corrections are separate log entries |
| Category | Name in log entries | Normalized spelling per App-Präferenzen (e.g. "Lebensmittel", "Öpnv-Abo") |
| Rule | Log entry: condition chips → category | A manual categorization always beats a rule; a rule never overwrites it |
| Follow-up | Log entry on a transaction: note + optional date | Shown until it is marked done |
| Virtual transaction | Log entry with its own ID | Button "+ Virtuell"; marked "Virtuell" in the Kommentar column; filter "Herkunft" (Auszug / Virtuell) |
| Table view | Log entry "view": column order and visibility, sort levels, filters | The newest one wins on every device; written about 1 s after a change; not a step for "Rückgängig" |
| Reimbursement case | Log entry grouping expense IDs and reimbursement IDs | Shows the expected amount, the received amount and the difference; open until the difference is 0 or closed by hand |

## Migration of the Python app

The migration is one-time and runs in the web app. Afterwards the Python app is no longer used to edit. Two apps writing the same data would bring back the conflicts the file layout avoids.

1. Import every statement CSV with "Importieren", as usual. Each imported row keeps its Python uid.
2. Settings → "Python-App" → "Zustandsdateien wählen": pick the files in the Agent Scope `state/` folder (`manual_categories.csv` and `rules.toml` are required, the rest optional; `workspace/category_results.csv` optionally, only for its notes per category). Files only, never a folder, nothing copied into the vault.
3. The app shows what it takes over and lists what it leaves out, then writes everything as one step on "Übernehmen". It stops only on real errors (missing required file, a statement picked as state file, an unreadable rule, a transaction already categorized differently, already migrated).

Details: the sums per category are not compared with the Python app; the web app computes them itself (Vincent, 2026-11-30). Manual categories and follow-ups whose transaction isn't imported are taken from their stored columns; one without columns is listed under "Nicht übernommen" with the hint to import that statement first. The notes per category become category notes, shown when the category is opened in Statistik. The words and values never grouped (`ignored_volume_entries.csv`) become "Nie gruppieren" entries. From `settings.json` only what affects categorizing is used: the active columns (groups come only from them; changeable in Einstellungen under "Gruppieren nach"), the first group shown and the minimum word lengths for groups and rule proposals. Its console layout (width, gaps, display limit, order, filters) has no effect (Vincent, 2026-11-30). Both files are read from the stored migration entry, so migrations made before the app used them apply them too. Per-category time windows have no effect. Categories get the enforced spelling. Rules keep their ids and order and go after any rules the app already has. The state files are kept unchanged in the migration entry. The whole migration is one step that "Rückgängig" takes back, and it runs only once. After Vincent confirms it worked, the migration feature is removed.

The state file formats, the rule language and the re-link logic are described in the Agent Scope findings (read 2026-11-30). Old transactions are matched by recomputing the Python uid (sha256 over all 12 columns as `name\0value\x1f`, NaN-like cells as empty) for every imported row of the current format.

## Hosting and safe updates

The app is a static page on GitHub Pages. The biggest remaining risk is someone taking over the GitHub account: a malicious update could read everything the app can open. Account security is therefore the main protection. The update gate below only narrows the risk.

- **Account:** 2FA with a hardware key or TOTP, branch protection on the main branch, and no third-party GitHub Actions with write rights.
- **Code:** no CDN and no third-party scripts at runtime. Dependencies are bundled and pinned in the repo. A Content Security Policy allows only the page's own origin and no outgoing connections.
- **No silent updates:** a service worker caches the app. A new version is downloaded but only activated after a tap on "Aktualisieren", which shows the version and its changes. Limit: browsers run a new service worker's install code before that tap, so this gate doesn't protect against a compromised account.
- **Version visible:** Settings show the version and commit, so phone and laptop can be compared. The version is the commit count of `main`; the update bar lists the latest commit subjects as its changes.
- **Repo:** a public repo is fine, since it contains no data. GitHub Pages from a private repo needs a paid plan.

## UI rules

**Terminology (Vincent, 2026-12-01), one word per thing, everywhere:** Kategorie · manuell (a category set by hand, no rule: "Manuell kategorisieren", "4 manuell") · Regel · Kriterium (a rule's condition, and what a group's transactions share) · Gruppe · Überspringen (set a group aside until the app closes) · Nie gruppieren (the criterion never forms a group again) · Name (a rule's own name, the Python app's rule_comment, stored as `comment`; shown in Regeln) · Kommentar of a rule (its own field since 2026-12-07, stored as `note`; the Kommentar column shows "Regel: …" with it, or with the Name when it is empty). Both stand in the box "Regel"; Nachverfolgen for the affected transactions stands in "Betroffene Umsätze". No ⓘ icons (Vincent, 2026-12-07): the UI is self-explanatory through its labels; an explanation is added only where Vincent asks for one. Where a label needed an ⓘ, the label is changed instead ("Summe ohne Vorzeichen" instead of "Summe absolut" with ⓘ).

App-Präferenzen applies in full, and the UI is German. The rules below shape this app the most.

- **Alle Listen gleich (Vincent, 2026-12-07, a core rule):** every list of transactions, wherever it stands (Umsätze, Kategorisieren, Statistik, the rule editor's "Betroffene Umsätze", the Erstattung form), is the one shared component (`src/ui/TxTable.svelte`) with the same layout and the same functions: the columns, order and sorting from "Tabelle", a table with headers everywhere (the phone too, since 2026-12-07: it scrolls sideways when the columns don't fit, "man wischt einfach rüber", no sticky column), the Material list pattern (a tap opens the "Umsatz" details, a long press or "Alle markieren" at the head of the list starts selection mode, in it a tap toggles, ✕ ends it; no double tap), "Alle markieren" selects every shown row. The head row of a list holds, in one row, "Alle", the list's own chips (Umsätze: Nachverfolgen and the active filters) and the "Tabelle" button; nothing stacks (Vincent, 2026-12-07). A selected row is shown by colour only (secondary container plus a bar on its left edge), never by a check box. Actions on the selection come from the selection bar (Kategorie, Regel erstellen, Nachverfolgen with one note for all selected (no date there, like the Python app; the Details dialog keeps "Bis"), Details, Überspringen, Löschen); inside a dialog the list shows and selects, and the dialog's own buttons act on the selection (Erstattung: "Entfernen"). Never a second kind of transaction list. Where a rule had to be adapted to this app, that is marked as a proposal.

- **Rückgängig:** a fixed button in the header, no confirmation messages, errors only at the bottom. Deleting works through selection mode (long press).
- **Rules:** conditions are entered as a chip line with UND / ODER / NICHT, not as free text. Category names get the enforced spelling. Rules are listed in the order they apply (the first match decides) with the number of transactions each one decides; moving and deleting work through selection mode (long press).
- **Explicit over automatic:** rules never overwrite a manual categorization, and the app never groups transactions into reimbursement cases by itself.
- **Tapping (Vincent, 2026-12-07, Material):** outside selection mode a tap opens the "Umsatz" details dialog; a long press, or the "Alle markieren" check box at the head of every list (tri-state: all, some, none), starts selection mode; in it a tap toggles the row and ✕ in the bar ends it. The bar itself has the count and ✕; its actions: Kategorie, Regel erstellen, Nachverfolgen, and under "Mehr": Details (one transaction), Überspringen (Kategorisieren), Löschen (hand-entered only).
- **Kategorie, Kommentar, Nachverfolgen (Vincent, 2026-12-07):** a manual category is set only through "Kategorie" in the bar, never from the "Umsatz" details (they show category, Kommentar and Nachverfolgen read-only, with "Erledigt" and "Ändern" for a virtual one). The "Kategorie" dialog and the rule editor each have optional fields Kommentar and Nachverfolgen, saved with the category or rule as one step, because afterwards the transactions leave Kategorisieren.
- **Material first (Vincent, 2026-12-07):** when a requested behaviour isn't Material 3, Claude says so before building it and offers the Material way.
- **Kategorisieren boxes:** Info and Gruppe fold to their head line (arrow at the right, state remembered with the table layout); folded, Info shows the count without category and Gruppe shows the count and the criterion; the buttons Überspringen and Nie gruppieren stay. Folded, a box is one 48 px line with a title-medium heading, and boxes sit 8 px apart on the phone.
- **Vertical room on the phone comes first (Vincent, 2026-12-07):** anything above a list (heads, folded boxes, bars) is as flat as a 48 px touch target allows; details fold away rather than stay visible.
- **Sub-steps are full screens (Vincent, 2026-12-07; also for App-Präferenzen):** a sub-menu or sub-dialog opens as its own screen on the phone (a centred dialog on the laptop; the rule editor fills the whole window there too, in the full width, Vincent, 2026-12-07), never inline inside the main view or another dialog, because inline parts make one lose one's place while scrolling. This holds for choosing a category (also from the rule editor), the "Umsatz" details (which open above any list, also "Betroffene Umsätze" in the rule editor), a column's filter and "Tabelle". "Bedingung ändern" (a chip's field, comparison and values) is such a screen above the rule editor since 2026-12-07; the Nachverfolgen fields inside the "Umsatz" details stay inline (Vincent's choice).
- **Keyboard in the category search:** the field has the keyboard when the screen opens; a tap on a level chip or a category puts the keyboard away until the field is tapped again.
- **Kategorie wählen oder anlegen (Vincent, 2026-12-07):** one search field everywhere a category is chosen (Kategorie dialog, rule editor, as its own screen). Typing searches the full paths, tolerant of case, umlauts and small typos; ">" goes one level deeper, and the next level is offered from the existing children ("Ebene" chips). "Neu anlegen: …" appears only when nothing matches exactly, with the levels that would be new marked; a known category a typo away is shown first as "Meintest du …?", and Enter never creates while such a near miss exists. Enter or Tab takes the best match.
- **Rule suggestion from chosen transactions:** a shared run of words is one "contains" with the text as written; where one example writes the run differently ("AB-CD 1234" against "AB CD 1234"), the longest runs that every example holds as the same text are used ("AB", "CD 1234"), never a bare split into single words (Vincent, 2026-12-07).
- **Chip line (rule editor):** the suggestion list lies over the content below the line instead of pushing it, so a tap elsewhere hits what was under the finger. one input element for the whole line, placed between the chips (flex order), so deleting or moving never closes the phone keyboard; a tap on a chip's left or right half places the cursor before or after it and opens the chip; a tap on free space places the cursor at the nearest gap of that row.
- **"Betroffene Umsätze"** means only the transactions a rule matches, shown in the rule editor; the group's list in Kategorisieren is "Umsätze der Gruppe" (Vincent, 2026-12-07).
- **Regeln list:** every rule has a trash icon on its right that deletes just that rule (Vincent, 2026-12-01); selection mode deletes or moves several. Both are one step for "Rückgängig".
- **Estimated values** (pending bookings, open reimbursements) are marked with "≈".
- **Lists:** transactions are always the shared table (see above); other lists (Regeln, Erstattungen) show name, the key number (amount, in the middle and large) and the status, in three columns. Dates show the year only when it isn't the current one.
- **Amounts:** income in a quiet green (own colour token, light and dark), expenses in the text colour.
- **Umsätze table:** uses the full window width. On wide windows a table with headers: a header click sorts by that column only (again: turns its direction), Shift-click adds it as the next level (up to 3); headers move by drag and drop; the right edge of a header drags its width, a double-click there fits it to the content, "Spaltenbreiten zurücksetzen" under "Tabelle" goes back to the defaults; a funnel per header opens that column's filter. The amount can be sorted by its absolute value: a click on its header goes ↓, ↑, |↓|, |↑| (Vincent, 2026-11-30), and "Absolut" under "Tabelle" does the same on the phone. "Spalten, Sortierung und Filter zurücksetzen" under "Tabelle" leaves the widths alone; they have their own button. The phone shows the same table with its own choice and order of columns (kept separately for compact windows under 600 px, Vincent, 2026-12-07; default: the same columns as the laptop) and scrolls sideways when they don't fit; sorting, filters, shown columns and their order are set under "Tabelle" (the columns icon at the head of every list, part of the shared table). Active filters show as chips above the list, with a trash icon to remove them. Filters: text contains every word; amount positive or negative and from–to (absolute value); date from–to; category (a parent also matches its sub-categories), Umsatztyp, Status and Herkunft (Auszug or Virtuell) from the values in use, with "Ohne".
- **Kommentar column:** all notes of a transaction in one column, one line each, merged like the Python app: "Virtuell: …", then "Kategorie: …" (note of the manual categorization) or else "Regel: …" (comment of the deciding rule), then "⚑ date · note" for an open follow-up.
- **Phone:** bottom bar with at most 5 views, settings as a gear at the top right, buttons 40 px and chips 32 px with a 48 px touch target (Material sizes; Vincent, 2026-12-07, replaces "buttons 56 px": the padding wasted room), inputs 56 px, text one step smaller than on the laptop within the Material 3 type scale (body and labels 14 px, inputs 16 px; Vincent, 2026-12-07, replaces "at least 16 px").
- **On opening** (proposal): there is no server, so the vault files are the confirmed state. The app shows data only after it has read them.

## Testing and workflow

All tests run on synthetic data only. Real bank data never enters the repo, Claude or any project.

- **Synthetic DKB CSVs:** a generator covers the formats the Python parser accepts, plus the known traps: a reformatted field, identical rows on the same day, umlauts and encoding, and header changes.
- **Unit tests:** identity and re-link, merging the device logs (including a conflict), rules, undo, and migration against the import report.
- **Browser tests:** run in Chromium with the file layer replaced by a test double. The real phone is checked by Vincent as he goes, so there are no "check on the phone" todos.
- **Workflow:** a coordinator project in Claude Code splits each stage into threads. Every thread opens a pull request and merges it once tests pass (Vincent, 2026-11-26: as hands-off as possible).
- **Todos carry no version numbers;** the build assigns the version.

## Open questions

- [x] Does folder access work in Vanadium with the Cryptomator vault? Yes (folder test in `lab/folder-test/`, 2026-11-27): listing, creating, writing, overwriting without "(1)" copies and subfolders all work, and the laptop (Brave, mounted vault) sees the phone's files after pCloud sync. Catch: in the vault, a read right after a write returns an error, an empty file or the old content for up to about 5 s. So the app never reads back its own writes; it keeps what it wrote in memory.
- [x] Read the Python app (Agent Scope) for the state file formats, the rule language and the re-link logic (2026-11-30).
- [x] Tech stack: Svelte + TypeScript + Vite, tests with Vitest and Playwright (Vincent, 2026-11-26).
- [ ] Python app after migration: read-only or retired?
- [ ] Possible later: "Regex-Regelvorschläge", rule proposals with regex conditions like the Python app's `use_regex_suggestions`. Not now (Vincent, 2026-11-30).
- [x] Statistik export: CSV, ODS and XLSX (Vincent, 2026-11-30).
- [x] Inflation: optional real-value view with the VPI bundled, refreshed monthly by a scheduled task, and importable by hand (Vincent, 2026-11-30).
- [ ] Gruppen: a list of all open Kategorisieren groups with totals, or stored groups of their own across categories?
- [ ] Regeln: which changes make the view clear (column heads, rule number, help, a tap on the count lists the rule's transactions)?
- [ ] Bereinigen: one "Alle übernehmen" or each item on its own?
- [x] Kategorisieren, Vincent's feedback (2026-11-30, built the same day): every view uses the full window width (no 720 px cap); section headings are headline-small (24 px); no text under 16 px (changed 2026-12-07: on the phone one step smaller, see Phone); the count sits in an "Info" box with the figures; separate boxes Gruppe (criterion, Umsätze, Summe, Kleinster, Größter) · Umsätze der Gruppe · Regel (criterion prefilled, category, comment). On windows from 1000 px Gruppe and Regel stand left, Betroffene Umsätze right.
- [ ] Todo (Vincent, 2026-12-01): check the whole app for Material 3 conformance (type hierarchy, labels vs. values). Not done yet; bundle with a bigger update.
- [ ] Names of the views in the bottom bar. For now: "Umsätze" and "Regeln" (Claude, 2026-11-30); later stages add theirs.
- [x] Does the Android document provider keep folder access after a phone restart without asking again? Yes (2026-11-27): the stored folder handle had permission without a prompt after a restart.
