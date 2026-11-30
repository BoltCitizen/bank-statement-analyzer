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
3. **Rule suggestions.** The app proposes rules from manual categorizations. A proposal only takes effect after "Übernehmen". Shown in "Regeln" above the rules: for each category, the conditions that cover its manual categorizations no rule covers yet, from the most stable field (Mandatsreferenz, Gläubiger-ID, IBAN, party, then a word of the purpose). A suggestion never touches a transaction categorized differently by hand and must do more than repeat one manual choice. "Übernehmen" adds it at the end of the rules, a tap opens it prefilled in the editor, "Nie vorschlagen" excludes the fragment (the Python app's exclusions are migrated).
4. **Follow-up and virtual transactions.** Mark transactions to follow up. Add transactions that are not on the statement, such as cash or an expected booking. In the transaction layer: "Nachverfolgen" with a note and an optional date ("Bis"), shown with ⚑ in the list until "Erledigt"; a chip "Nachverfolgen · N" filters the open ones. "+ Umsatz" adds a transaction by hand (direction, amount, date, party, purpose, note, "Erwartet"); expected ones show ≈. "Mit Buchung verknüpfen" lists real bookings in the same direction within 60 days, closest amount first; the hand-entered one then disappears and its manual category and follow-up go to the booking if it has none. Hand-entered transactions are deleted through selection mode; statement bookings can't be deleted. Rules and statistics include hand-entered transactions.
5. **Reimbursement tracking.** Group expenses with the reimbursements they should bring (business trips: employer; health costs: insurer), and show what is still open. View "Erstattungen": cases with name, open amount (≈ while open) and Offen / Erledigt, plus the total still open. The case form adds expenses and reimbursements by search (chips with trash to remove; a transaction belongs to one case at most), an optional expected amount (empty = the expenses in full) and "Abgeschlossen". A case is done when nothing is open or it is closed by hand. Deleting works through selection mode.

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
| Virtual transaction | Log entry with its own ID | Marked with "≈" while it is expected rather than booked; can later be linked to the real booking |
| Reimbursement case | Log entry grouping expense IDs and reimbursement IDs | Shows the expected amount, the received amount and the difference; open until the difference is 0 or closed by hand |

## Migration of the Python app

The migration is one-time and runs in the web app. Afterwards the Python app is no longer used to edit. Two apps writing the same data would bring back the conflicts the file layout avoids.

1. Pick the Python state files and the statement one by one in the app. Nothing is copied into the vault.
2. The web app reads them and writes one log entry per item (categorization, rule, re-link), each marked as migrated.
3. An import report compares the number of transactions, the number of categorized transactions and the total per category against the Python app. It stops on any difference.
4. Rehearse first with synthetic CSVs and state files that the Python app itself produced, then run it once on the real vault.

How it works in the app: Settings → "Python-App". Files are picked one by one, never a folder: "Zustandsdateien" for every file in the Agent Scope `state/` folder and `workspace/category_results.csv`, "Auszug" for the statement the Python app had loaded (it sits in the separate User Scope folder), and optionally "Ältere Auszüge" for its `previous_input/`. Picks add up, so files from different folders work; "Prüfen" builds the report. The app shows the report (bookings in the statement, categorized bookings, count and total per category, Python vs. app) and enables "Übernehmen" only without any difference. Manual categories and follow-ups whose booking is not in the statement are imported from their stored columns; a legacy follow-up without columns is filled from the older statements, and one that matches nothing there stops the migration. The notes per category in `category_results.csv` become category notes, shown when the category is opened in Statistik. Per-category time windows and the console-only files (`ignored_volume_entries.csv`, `settings.json`) are kept in the migration entry but have no effect. Categories get the enforced spelling. Rules keep their ids and order and go after any rules the app already has. The state files are kept unchanged in the migration entry. The whole migration is one step that "Rückgängig" takes back, and it runs only once.

The state file formats, the rule language and the re-link logic are described in the Agent Scope findings (read 2026-11-30). Old transactions are matched by recomputing the Python uid (sha256 over all 12 columns as `name\0value\x1f`, NaN-like cells as empty) for every imported row of the current format.

## Hosting and safe updates

The app is a static page on GitHub Pages. The biggest remaining risk is someone taking over the GitHub account: a malicious update could read everything the app can open. Account security is therefore the main protection. The update gate below only narrows the risk.

- **Account:** 2FA with a hardware key or TOTP, branch protection on the main branch, and no third-party GitHub Actions with write rights.
- **Code:** no CDN and no third-party scripts at runtime. Dependencies are bundled and pinned in the repo. A Content Security Policy allows only the page's own origin and no outgoing connections.
- **No silent updates:** a service worker caches the app. A new version is downloaded but only activated after a tap on "Aktualisieren", which shows the version and its changes. Limit: browsers run a new service worker's install code before that tap, so this gate doesn't protect against a compromised account.
- **Version visible:** Settings show the version and commit, so phone and laptop can be compared. The version is the commit count of `main`; the update bar lists the latest commit subjects as its changes.
- **Repo:** a public repo is fine, since it contains no data. GitHub Pages from a private repo needs a paid plan.

## UI rules

App-Präferenzen applies in full, and the UI is German. The rules below shape this app the most. Where a rule had to be adapted to this app, that is marked as a proposal.

- **Rückgängig:** a fixed button in the header, no confirmation messages, errors only at the bottom. Deleting works through selection mode (long press).
- **Rules:** conditions are entered as a chip line with UND / ODER / NICHT, not as free text. Category names get the enforced spelling. Rules are listed in the order they apply (the first match decides) with the number of transactions each one decides; moving and deleting work through selection mode (long press).
- **Explicit over automatic:** rules never overwrite a manual categorization, and the app never groups transactions into reimbursement cases by itself.
- **Rule suggestions** (proposal): they follow the pattern for Claude's suggestions. They appear prefilled and editable and only count after "Übernehmen", even though the app, not Claude, makes them.
- **Estimated values** (virtual or expected transactions, open reimbursements) are marked with "≈".
- **Lists:** name, the key number (amount, in the middle and large) and the status, in three columns. Dates show the year only when it isn't the current one.
- **Phone:** bottom bar with at most 5 views, settings as a gear at the top right, buttons 56 px, text at least 16 px.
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
- [ ] Names of the views in the bottom bar. For now: "Umsätze" and "Regeln" (Claude, 2026-11-30); later stages add theirs.
- [x] Does the Android document provider keep folder access after a phone restart without asking again? Yes (2026-11-27): the stored folder handle had permission without a prompt after a restart.
