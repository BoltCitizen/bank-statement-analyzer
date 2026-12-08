import { parseCsv } from './dkb/csv';
import { idForKey, rowKeys } from './dkb/identity';
import { COLUMNS, parseAmount, parseDate, type RawRow } from './dkb/statement';
import { sha256 } from './hash';
import type { State } from './log/merge';
import type { ImportedRow, NewEntry } from './log/types';
import { normalizeCategory } from './names';
import { normalizeCondition } from './rules/parse';
import { parseRulesToml, type TomlRule } from './rules/toml';
import { pythonIgnored } from './group';

/** A state file the user picked from the Python app's state/ folder. */
export interface PickedFile {
  name: string;
  bytes: Uint8Array;
}

export interface MigrationPlan {
  entries: NewEntry[];
  /** What is taken over, one line each. */
  summary: string[];
  /** Entries that are left out; they don't stop the migration. */
  skipped: string[];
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

const REQUIRED = ['manual_categories.csv', 'rules.toml'];

/** Whether a picked file is one of the Python app's state files (by name). */
export function isStateFile(name: string): boolean {
  return (STATE_FILES as readonly string[]).includes(name.split('/').pop()!);
}

type Table = Record<string, string>[];

function readTable(text: string): Table {
  const rows = parseCsv(text, ',').filter((r) => r.some((c) => c !== ''));
  const head = rows[0] ?? [];
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/**
 * Every category named in the Python app's state files (kept with the migration), as written there: rules, manual
 * categories, category notes. The log format upgrade takes their spelling (log/format.ts).
 */
export function pythonCategories(files: Record<string, string>): string[] {
  const out: string[] = [];
  try {
    if (files['rules.toml']) for (const r of parseRulesToml(files['rules.toml'])) out.push(r.category);
  } catch {
    // An unreadable rules.toml was refused by the migration; nothing to take from it.
  }
  for (const name of ['manual_categories.csv', 'category_results.csv']) {
    if (files[name]) for (const r of readTable(files[name])) if (r['category']) out.push(r['category']);
  }
  return out;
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
 * Plans the one-time migration of the Python app's state files. Statements are
 * not part of it: they are imported with "Importieren" first, which also keeps
 * each row's Python uid, so the state files find their transactions. Nothing
 * is written.
 */
export async function planMigration(
  files: PickedFile[],
  state: State,
): Promise<MigrationPlan> {
  const differences: string[] = [];
  const summary: string[] = [];
  const skipped: string[] = [];
  const stop = (d: string[]): MigrationPlan => ({ entries: [], summary: [], skipped: [], differences: d });
  if (state.migrated) return stop(['Die Python-App wurde schon übernommen.']);

  const texts = new Map<string, string>();
  for (const f of files) {
    const base = f.name.split('/').pop()!;
    if (!isStateFile(base)) {
      differences.push(
        base.toLowerCase().endsWith('.csv')
          ? `${base} ist keine Zustandsdatei. Auszüge bitte über „Importieren“ einlesen.`
          : `Unbekannte Datei: ${base}`,
      );
    } else {
      if (texts.has(base)) differences.push(`${base} wurde zweimal gewählt.`);
      texts.set(base, new TextDecoder('utf-8').decode(f.bytes));
    }
  }
  for (const r of REQUIRED) if (!texts.has(r)) differences.push(`${r} fehlt.`);
  if (differences.length) return stop(differences);

  // Every Python uid → transaction id, from the statements imported in the app.
  const entries: NewEntry[] = [];
  const byUid = new Map<string, string>();
  const byKey = new Map<string, string>();
  for (const t of state.transactions.values()) {
    for (const u of t.uids) byUid.set(u, t.id);
    for (const k of t.keys) byKey.set(k, t.id);
  }

  // 1. Manual categories and follow-ups whose transaction isn't imported: take them from their stored columns.
  const manual = readTable(texts.get('manual_categories.csv')!);
  const followUps = texts.has('follow_up.csv') ? readTable(texts.get('follow_up.csv')!) : [];
  const virtualUids = new Set(texts.has('virtual_transactions.csv') ? readTable(texts.get('virtual_transactions.csv')!).map((r) => r['uid'] ?? '') : []);
  const extraRows: { uid: string; row: RawRow; cells: string[] }[] = [];
  for (const [file, table] of [['manual_categories.csv', manual], ['follow_up.csv', followUps]] as const) {
    for (const r of table) {
      const uid = r['uid'] ?? '';
      if (!uid || byUid.has(uid) || virtualUids.has(uid) || extraRows.some((x) => x.uid === uid)) continue;
      const what = file === 'follow_up.csv' ? `Nachverfolgung „${r['fu_comment'] ?? ''}“` : `Kategorie „${normalizeCategory(r['category'] ?? '')}“`;
      if (!hasColumns(r)) {
        skipped.push(`${what}: Buchung nicht gefunden. Den Auszug mit dieser Buchung zuerst importieren.`);
        continue;
      }
      const cells = cellsOf(r);
      const row = Object.fromEntries(COLUMNS.map((c, j) => [c, cells[j]!])) as RawRow;
      try {
        parseDate(row['Buchungsdatum']);
        parseAmount(row['Betrag (€)']);
      } catch {
        skipped.push(`${what}: Buchung ohne lesbares Datum oder ohne Betrag.`);
        continue;
      }
      extraRows.push({ uid, row, cells });
    }
  }
  if (extraRows.length) {
    const extraKeys = rowKeys(extraRows.map((x) => x.row));
    const rows: ImportedRow[] = [];
    for (let i = 0; i < extraRows.length; i++) {
      const key = extraKeys[i]!;
      const known = byKey.get(key);
      if (known) {
        byUid.set(extraRows[i]!.uid, known); // imported in the app under another uid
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
        name: 'Python-App (Buchungen aus den Zustandsdateien)',
        format: 'dkb-giro-2023',
        account: '',
        from: null,
        to: null,
        columns: [...COLUMNS],
        rows,
        relinked: [],
        booked: [],
      });
      summary.push(`${rows.length} Buchungen aus den Python-Dateien übernommen, die noch nicht importiert waren.`);
    }
  }

  // 2. Manual categories (beat rules) with their comments.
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

  // 3. Follow-up notes.
  let notes = 0;
  for (const r of followUps) {
    const tx = byUid.get(r['uid'] ?? '');
    const note = r['fu_comment'] ?? '';
    if (!tx || !note) continue;
    entries.push({ type: 'followup', tx, note, migrated: true });
    notes++;
  }

  // 4. Virtual transactions, and their manual categories (uids V1, V2, …).
  const virtual = texts.has('virtual_transactions.csv') ? readTable(texts.get('virtual_transactions.csv')!) : [];
  const vidOf = new Map<string, string>();
  for (const r of virtual) {
    const cells = Object.fromEntries(COLUMNS.map((c) => [c, r[c] ?? ''])) as RawRow;
    try {
      parseDate(cells['Buchungsdatum']);
      parseAmount(cells['Betrag (€)']);
    } catch {
      skipped.push(`Virtuelle Buchung ${r['uid']}: kein lesbares Datum oder kein Betrag.`);
      continue;
    }
    const vid = `v${(await sha256(`${r['uid']}\u001f${cellsOf(r).join('\u001f')}`)).slice(0, 16)}`;
    vidOf.set(r['uid'] ?? '', vid);
    entries.push({ type: 'virtual', vid, cells, comment: r['vta_comment'] ?? '', migrated: true });
  }
  for (const r of manual) {
    const vid = vidOf.get(r['uid'] ?? '');
    const category = normalizeCategory(r['category'] ?? '');
    if (vid && category) {
      entries.push({ type: 'categorize', tx: vid, category, prev: null, comment: r['mc_comment'] || undefined, migrated: true });
      categorized++;
    }
  }
  summary.push(`${categorized} manuelle Kategorien übernommen.`);
  if (followUps.length) summary.push(`${notes} Nachverfolgungen übernommen.`);
  if (vidOf.size) summary.push(`${vidOf.size} virtuelle Buchungen übernommen.`);

  // 5. Rules, in their order, after any rules the app already has.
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

  // Optional: the notes the user wrote per category in category_results.csv. The sums themselves the app computes.
  if (texts.has('category_results.csv')) {
    let n = 0;
    for (const r of readTable(texts.get('category_results.csv')!)) {
      const note = (r['user_notes'] ?? '').trim();
      const category = normalizeCategory(r['category'] ?? '');
      if (!note || !category) continue;
      entries.push({ type: 'categoryNote', category, note, migrated: true });
      n++;
    }
    if (n) summary.push(`${n} Notizen zu Kategorien übernommen.`);
  }
  // Words and values the Python app never used for grouping, and its grouping settings:
  // the app reads both from the stored files (log/merge.ts), so nothing is written for them here.
  if (texts.has('ignored_volume_entries.csv')) {
    const { known, unknown } = pythonIgnored(texts.get('ignored_volume_entries.csv')!);
    for (const u of unknown) skipped.push(`Nie gruppieren: ${u.column} „${u.value}“ (Spalte gibt es in der App nicht)`);
    if (known.length) summary.push(`${known.length} Einträge „Nie gruppieren“ übernommen.`);
  }
  if (texts.has('settings.json')) summary.push('settings.json: Spalten zum Gruppieren, erste Gruppe und Mindestlängen übernommen; die Anzeige der Konsole hat keine Wirkung.');

  // 6. The state files themselves, unchanged, with the report.
  entries.push({ type: 'migration', files: Object.fromEntries(texts), report: [...summary, ...skipped.map((x) => `Nicht übernommen: ${x}`)] });
  return { entries, summary, skipped, differences };
}
