import { parseCsv } from './dkb/csv';
import { idForKey, legacyUid, rowKeys } from './dkb/identity';
import { COLUMNS, FormatError, decodeStatement, parseAmount, parseDate, parseStatement, type RawRow } from './dkb/statement';
import { sha256 } from './hash';
import { previewImport } from './importer';
import type { State } from './log/merge';
import type { ImportedRow, NewEntry } from './log/types';
import { normalizeCategory } from './names';
import { compileRules, effectiveCategories } from './rules/apply';
import { normalizeCondition } from './rules/parse';
import { parseRulesToml, type TomlRule } from './rules/toml';
import type { Transaction } from './transactions';

/** A file the user picked from the Python app's folder. */
export interface PickedFile {
  name: string;
  bytes: Uint8Array;
}

export interface MigrationLine {
  label: string;
  python: string;
  app: string;
  ok: boolean;
}

export interface MigrationPlan {
  entries: NewEntry[];
  /** Comparison with the Python app's category_results.csv. */
  lines: MigrationLine[];
  /** What was taken over, one line each. */
  summary: string[];
  /** Anything that stops the migration. Empty = it can be taken over. */
  differences: string[];
}

/** The Python app's state files the migration understands; other files are refused. */
const STATE_FILES = [
  'manual_categories.csv',
  'follow_up.csv',
  'virtual_transactions.csv',
  'rules.toml',
  'category_results.csv',
  'ignored_volume_entries.csv',
  'suggestion_exclusions.csv',
  'settings.json',
] as const;

const REQUIRED = ['manual_categories.csv', 'rules.toml', 'category_results.csv'];

export type MigrationFileKind = 'state' | 'input' | 'previous';

/**
 * Which picked file the migration reads. A picked folder gives paths like
 * "<folder>/state/rules.toml": only <folder>/input/*.csv, <folder>/previous_input/*.csv,
 * <folder>/state/<state file> and <folder>/workspace/category_results.csv count;
 * everything else in the folder is left alone. Single files are taken by name.
 */
export function migrationFileKind(path: string): MigrationFileKind | null {
  const parts = path.split('/');
  const base = parts.at(-1)!;
  const csv = base.toLowerCase().endsWith('.csv');
  if (parts.length === 1) return (STATE_FILES as readonly string[]).includes(base) ? 'state' : csv ? 'input' : null;
  if (parts.length !== 3) return null;
  const dir = parts[1];
  if (dir === 'state' && (STATE_FILES as readonly string[]).includes(base) && base !== 'category_results.csv') return 'state';
  if (dir === 'workspace' && base === 'category_results.csv') return 'state';
  if (dir === 'input' && csv) return 'input';
  if (dir === 'previous_input' && csv) return 'previous';
  return null;
}

type Table = Record<string, string>[];

function readTable(text: string): Table {
  const rows = parseCsv(text, ',').filter((r) => r.some((c) => c !== ''));
  const head = rows[0] ?? [];
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

function cellsOf(r: Record<string, string>): string[] {
  return COLUMNS.map((c) => r[c] ?? '');
}

function hasColumns(r: Record<string, string>): boolean {
  return COLUMNS.every((c) => c in r);
}

function eur(cents: number): string {
  const s = (Math.abs(cents) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${cents < 0 ? '−' : ''}${s} €`;
}

/**
 * Plans the one-time migration of the Python app's state. Nothing is written:
 * the plan is checked against the Python app's category_results.csv, and any
 * difference stops it. preview(entries) must return the state as it would be
 * after writing the entries (DataFolder.preview).
 */
export async function planMigration(
  files: PickedFile[],
  state: State,
  preview: (entries: NewEntry[]) => State,
): Promise<MigrationPlan> {
  const differences: string[] = [];
  const summary: string[] = [];
  if (state.migrated) {
    return { entries: [], lines: [], summary, differences: ['Die Python-App wurde schon übernommen.'] };
  }

  // Sort the picked files: one statement CSV, known state files, nothing else.
  const texts = new Map<string, string>();
  const statements: PickedFile[] = [];
  const previous: PickedFile[] = [];
  for (const f of files) {
    const base = f.name.split('/').pop()!;
    const kind = migrationFileKind(f.name);
    if (kind === 'state') {
      if (texts.has(base)) differences.push(`${base} wurde zweimal gewählt.`);
      texts.set(base, new TextDecoder('utf-8').decode(f.bytes));
    } else if (kind === 'input') statements.push(f);
    else if (kind === 'previous') previous.push(f);
    else if (!f.name.includes('/')) differences.push(`Unbekannte Datei: ${base}`);
  }
  for (const r of REQUIRED) if (!texts.has(r)) differences.push(`${r} fehlt.`);
  if (statements.length !== 1) differences.push(`Genau ein Auszug (der aus input/ der Python-App) wird gebraucht, gewählt: ${statements.length}.`);
  if (differences.length) return { entries: [], lines: [], summary, differences };

  // 1. The statement the Python app had loaded, imported like any other file.
  const stFile = statements[0]!;
  let st;
  try {
    st = parseStatement(decodeStatement(stFile.bytes));
  } catch (e) {
    const msg = e instanceof FormatError ? e.message : String(e);
    return { entries: [], lines: [], summary, differences: [`${stFile.name}: ${msg}`] };
  }
  if (st.format !== 'dkb-giro-2023') {
    differences.push(`${stFile.name}: Die Python-App liest nur das aktuelle DKB-Format.`);
    return { entries: [], lines: [], summary, differences };
  }
  const imp = await previewImport(stFile.bytes, stFile.name.split('/').pop()!, state.transactions, state.files);
  if (imp.open.length) {
    differences.push(`${imp.open.length} Buchungen im Auszug sind nicht eindeutig zuzuordnen. Bitte den Auszug zuerst normal importieren.`);
    return { entries: [], lines: [], summary, differences };
  }
  const entries: NewEntry[] = [];
  const p = imp.plan;
  if (!imp.duplicateFile && (p.rows.length || p.relinked.length || p.booked.length)) entries.push(p);

  // Transactions after the import, and every Python uid → transaction id.
  let after = preview(entries);
  const byUid = new Map<string, string>();
  for (const t of after.transactions.values()) for (const u of t.uids) byUid.set(u, t.id);
  // Rows imported before by another format carry no uid: add the uid of the statement's own rows by key.
  const keys = rowKeys(st.rows);
  const byKey = new Map<string, string>();
  for (const t of after.transactions.values()) for (const k of t.keys) byKey.set(k, t.id);
  const statementIds = new Set<string>();
  for (let i = 0; i < st.rows.length; i++) {
    const id = byKey.get(keys[i]!);
    if (!id) continue;
    statementIds.add(id);
    byUid.set(await legacyUid(st.rows[i]!), id);
  }

  // 2. Manual categories and follow-ups whose transaction is not in the statement: import them from their stored columns.
  const manual = readTable(texts.get('manual_categories.csv')!);
  const followUps = texts.has('follow_up.csv') ? readTable(texts.get('follow_up.csv')!) : [];
  const extraRows: { uid: string; row: RawRow; cells: string[] }[] = [];
  const lost: string[] = [];
  // Older statements (previous_input/): only to fill in entries that carry no columns, as the Python app does.
  const older = new Map<string, RawRow>();
  for (const f of previous) {
    try {
      const pst = parseStatement(decodeStatement(f.bytes));
      if (pst.format !== 'dkb-giro-2023') continue;
      for (const row of pst.rows) older.set(await legacyUid(row), row);
    } catch {
      summary.push(`${f.name.split('/').pop()}: nicht lesbar, übergangen.`);
    }
  }
  for (const [file, table] of [['manual_categories.csv', manual], ['follow_up.csv', followUps]] as const) {
    for (const r of table) {
      const uid = r['uid'] ?? '';
      if (!uid || byUid.has(uid) || extraRows.some((x) => x.uid === uid)) continue;
      const old = older.get(uid);
      if (!hasColumns(r) && !old) {
        lost.push(`${file}: Eintrag ${uid.slice(0, 8)}… passt zu keiner Buchung und hat keine Buchungsdaten.`);
        continue;
      }
      const cells = hasColumns(r) ? cellsOf(r) : COLUMNS.map((c) => old![c]);
      const row = Object.fromEntries(COLUMNS.map((c, j) => [c, cells[j]!])) as RawRow;
      try {
        parseDate(row['Buchungsdatum']);
        parseAmount(row['Betrag (€)']);
      } catch {
        lost.push(`${file}: Eintrag ${uid.slice(0, 8)}… hat kein lesbares Datum oder keinen Betrag.`);
        continue;
      }
      extraRows.push({ uid, row, cells });
    }
  }
  differences.push(...lost);
  if (extraRows.length) {
    const extraKeys = rowKeys(extraRows.map((x) => x.row));
    const rows: ImportedRow[] = [];
    for (let i = 0; i < extraRows.length; i++) {
      const key = extraKeys[i]!;
      const known = byKey.get(key);
      if (known) {
        byUid.set(extraRows[i]!.uid, known); // already imported in the app under another uid
        continue;
      }
      const id = await idForKey(key);
      rows.push({ id, key, cells: extraRows[i]!.cells, uid: extraRows[i]!.uid });
      byUid.set(extraRows[i]!.uid, id);
    }
    if (rows.length) {
      entries.push({
        type: 'import',
        file: `python:${await sha256(rows.map((r) => r.uid).join('\n'))}`,
        name: 'Python-App (Buchungen außerhalb des Auszugs)',
        format: 'dkb-giro-2023',
        account: st.account,
        from: null,
        to: null,
        columns: [...COLUMNS],
        rows,
        relinked: [],
        booked: [],
      });
      summary.push(`${rows.length} Buchungen außerhalb des Auszugs aus den Python-Dateien übernommen.`);
    }
  }

  // 3. Manual categories (beat rules) with their comments.
  let categorized = 0;
  for (const r of manual) {
    const tx = byUid.get(r['uid'] ?? '');
    const category = normalizeCategory(r['category'] ?? '');
    if (!tx || !category) continue;
    const cur = state.tx.get(tx);
    if (cur?.category && cur.category !== category) {
      differences.push(`In der App schon anders kategorisiert: „${cur.category}“ statt „${category}“.`);
      continue;
    }
    if (cur?.category === category) continue;
    entries.push({ type: 'categorize', tx, category, prev: cur?.by ?? null, comment: r['mc_comment'] || undefined, migrated: true });
    categorized++;
  }
  summary.push(`${categorized} manuelle Kategorien übernommen.`);

  // 4. Follow-up notes.
  let notes = 0;
  for (const r of followUps) {
    const tx = byUid.get(r['uid'] ?? '');
    const note = r['fu_comment'] ?? '';
    if (!tx || !note) continue;
    entries.push({ type: 'followup', tx, note, migrated: true });
    notes++;
  }
  if (followUps.length) summary.push(`${notes} Nachverfolgungen übernommen.`);

  // 5. Virtual transactions.
  const virtual = texts.has('virtual_transactions.csv') ? readTable(texts.get('virtual_transactions.csv')!) : [];
  const virtualTx: Transaction[] = [];
  const vidOf = new Map<string, string>();
  for (const r of virtual) {
    const cells = Object.fromEntries(COLUMNS.map((c) => [c, r[c] ?? ''])) as RawRow;
    const vid = `v${(await sha256(`${r['uid']}\u001f${cellsOf(r).join('\u001f')}`)).slice(0, 16)}`;
    let date: string;
    let cents: number;
    try {
      date = parseDate(cells['Buchungsdatum']);
      cents = parseAmount(cells['Betrag (€)']);
    } catch {
      differences.push(`virtual_transactions.csv: ${r['uid']} hat kein lesbares Datum oder keinen Betrag.`);
      continue;
    }
    vidOf.set(r['uid'] ?? '', vid);
    entries.push({ type: 'virtual', vid, cells, comment: r['vta_comment'] ?? '', migrated: true });
    virtualTx.push({
      id: vid, keys: [], date, amountCents: cents, payer: cells['Zahlungspflichtige*r'], payee: cells['Zahlungsempfänger*in'],
      purpose: cells['Verwendungszweck'], pending: false, row: cells, uids: [], files: [],
    });
  }
  // Manual categories of virtual transactions (uids V1, V2, …).
  for (const r of manual) {
    const vid = vidOf.get(r['uid'] ?? '');
    const category = normalizeCategory(r['category'] ?? '');
    if (vid && category) {
      entries.push({ type: 'categorize', tx: vid, category, prev: null, comment: r['mc_comment'] || undefined, migrated: true });
      categorized++;
    }
  }
  if (virtual.length) summary.push(`${virtualTx.length} virtuelle Buchungen übernommen.`);

  // 6. Rules, in their order, after any rules the app already has.
  let toml: TomlRule[];
  try {
    toml = parseRulesToml(texts.get('rules.toml')!);
  } catch (e) {
    differences.push((e as Error).message);
    toml = [];
  }
  const start = state.rules.reduce((m, r) => Math.max(m, r.pos + 1), 0);
  const appRuleIds = new Set(state.rules.map((r) => r.rule));
  toml.forEach((r, i) => {
    let when: string;
    try {
      when = normalizeCondition(r.when);
    } catch (e) {
      differences.push(`Regel ${r.id}: ${(e as Error).message}`);
      return;
    }
    if (appRuleIds.has(r.id)) differences.push(`Regel ${r.id} gibt es in der App schon.`);
    entries.push({ type: 'rule', rule: r.id, when, category: normalizeCategory(r.category), comment: r.rule_comment ?? '', pos: start + i, migrated: true });
  });
  summary.push(`${toml.length} Regeln übernommen.`);

  // Fragments the Python app never suggested for rules.
  if (texts.has('suggestion_exclusions.csv')) {
    const ex = readTable(texts.get('suggestion_exclusions.csv')!).filter((r) => r['field'] && r['value']);
    for (const r of ex) entries.push({ type: 'exclusion', field: r['field']!, value: r['value']!, migrated: true });
    if (ex.length) summary.push(`${ex.length} Ausschlüsse für Regelvorschläge übernommen.`);
  }

  // Notes the user wrote per category in category_results.csv.
  const resultRows = readTable(texts.get('category_results.csv')!);
  let notes2 = 0;
  for (const r of resultRows) {
    const note = (r['user_notes'] ?? '').trim();
    const category = normalizeCategory(r['category'] ?? '');
    if (!note || !category) continue;
    entries.push({ type: 'categoryNote', category, note, migrated: true });
    notes2++;
  }
  if (notes2) summary.push(`${notes2} Notizen zu Kategorien übernommen.`);
  if (resultRows.some((r) => r['user_window_start'] || r['user_window_end'])) {
    summary.push('Zeitfenster je Kategorie gibt es in der App nicht; die Statistik wählt den Zeitraum oben.');
  }
  const kept = ['ignored_volume_entries.csv', 'settings.json'].filter((f) => texts.has(f));
  if (kept.length) summary.push(`${kept.join(' und ')}: aufbewahrt, in der App ohne Wirkung (Anzeige der Konsole).`);

  // 7. The state files themselves, unchanged.
  const report = [...summary];
  entries.push({ type: 'migration', files: Object.fromEntries(texts), report });

  // Compare with category_results.csv: count and total per category, over the statement's and the virtual transactions.
  after = preview(entries);
  const scope = [...[...statementIds].map((id) => after.transactions.get(id)!).filter(Boolean), ...virtualTx];
  const comments = new Map(after.comments);
  for (const v of virtualTx) {
    const c = after.virtual.get(v.id)?.comment;
    if (c && !comments.has(v.id)) comments.set(v.id, c);
  }
  const effective = effectiveCategories(scope, after.tx, compileRules(after.rules), { comments, followUps: after.followUps });
  const ours = new Map<string, { count: number; cents: number; dates: string[] }>();
  for (const t of scope) {
    const e = effective.get(t.id);
    if (!e) continue;
    const o = ours.get(e.category) ?? { count: 0, cents: 0, dates: [] };
    o.count++;
    o.cents += t.amountCents;
    o.dates.push(t.date);
    ours.set(e.category, o);
  }

  const results = readTable(texts.get('category_results.csv')!);
  const python = new Map<string, { count: number; cents: number; start: string; end: string }>();
  for (const r of results) {
    if (r['node_type'] !== 'leaf' || r['exists'] !== 'x') continue;
    const count = Number(r['transaction_count']);
    const sum = Number(r['total_sum']);
    if (!Number.isFinite(count) || !Number.isFinite(sum)) continue; // stale category ("N/A")
    const name = normalizeCategory(r['category'] ?? '');
    const p0 = python.get(name) ?? { count: 0, cents: 0, start: '', end: '' };
    p0.count += count;
    p0.cents += Math.round(sum * 100);
    p0.start = r['user_window_start'] || '';
    p0.end = r['user_window_end'] || '';
    python.set(name, p0);
  }

  const lines: MigrationLine[] = [];
  const statementCount = st.rows.length;
  lines.push({ label: 'Buchungen im Auszug', python: String(statementCount), app: String(statementIds.size), ok: statementCount === statementIds.size });
  const pyCategorized = [...python.values()].reduce((s, x) => s + x.count, 0);
  const appCategorized = [...ours.values()].reduce((s, x) => s + x.count, 0);
  lines.push({ label: 'Kategorisierte Buchungen', python: String(pyCategorized), app: String(appCategorized), ok: pyCategorized === appCategorized });
  const names = [...new Set([...python.keys(), ...ours.keys()])].sort((a, b) => a.localeCompare(b, 'de'));
  for (const name of names) {
    const py = python.get(name);
    const o = ours.get(name);
    let count = o?.count ?? 0;
    let cents = o?.cents ?? 0;
    if (py && (py.start || py.end) && o) {
      // The user had limited this category to a window in the Python app.
      const inWindow = o.dates.map((d) => (!py.start || d >= py.start) && (!py.end || d <= py.end));
      count = inWindow.filter(Boolean).length;
      cents = scope.filter((t) => effective.get(t.id)?.category === name).reduce((s, t, i) => s + (inWindow[i] ? t.amountCents : 0), 0);
    }
    const ok = !!py && py.count === count && py.cents === cents;
    lines.push({
      label: name,
      python: py ? `${py.count} · ${eur(py.cents)}` : '–',
      app: o ? `${count} · ${eur(cents)}` : '–',
      ok,
    });
  }
  for (const l of lines) if (!l.ok) differences.push(`Abweichung bei „${l.label}“: Python ${l.python}, App ${l.app}.`);
  report.push(...lines.map((l) => `${l.ok ? '✓' : '✗'} ${l.label}: Python ${l.python}, App ${l.app}`));

  return { entries, lines, summary, differences };
}
