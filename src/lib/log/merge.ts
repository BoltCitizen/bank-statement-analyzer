import type { TableView } from '../table';
import { LOG_FORMAT, NUMBERS_FORMAT, type SplitPart, type CategorizeEntry, type ImportEntry, type LogEntry, type RuleEntry, type VirtualEntry } from './types';
import { formatOf, upgradeAll } from './format';
import { unifySpellings } from './spelling';
import { categoryKey } from '../names';
import type { Vorgang } from '../vorgang';
import { buildTransactions, type Transaction } from '../transactions';
import { exclusionKey } from '../suggest';
import { DEFAULT_GROUP_SETTINGS, groupColumnsOf, ignoreKey, pythonGroupSettings, pythonIgnored, type GroupSettings } from '../group';

export interface LogProblem {
  file: string;
  line: number;
  message: string;
}

/**
 * Parses one device log. A broken line is reported, never dropped silently. Lines stay as written (older formats are
 * upgraded only for merging, so this device's own file is written back unchanged); lines of a newer format (a newer app
 * on another device) are counted in "newer" and kept out.
 */
export function parseLog(file: string, text: string): { entries: LogEntry[]; problems: LogProblem[]; newer: number } {
  const entries: LogEntry[] = [];
  const problems: LogProblem[] = [];
  let newer = 0;
  const lines = text.split('\n');
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    try {
      const e = JSON.parse(line) as LogEntry;
      if (typeof e.id !== 'string' || typeof e.device !== 'string' || typeof e.seq !== 'number' || typeof e.ts !== 'string') {
        throw new Error('Pflichtfelder fehlen');
      }
      const v = formatOf(e);
      if (Number.isNaN(v)) throw new Error('Formatversion ungültig');
      if (v > LOG_FORMAT) newer++;
      else entries.push(e);
    } catch (err) {
      problems.push({ file, line: i + 1, message: err instanceof Error ? err.message : String(err) });
    }
  });
  return { entries, problems, newer };
}

/** Total order over all devices: time, then device, then seq. Same input → same order on every device. */
export function compareEntries(a: LogEntry, b: LogEntry): number {
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
  if (a.device !== b.device) return a.device < b.device ? -1 : 1;
  return a.seq - b.seq;
}

export interface TxState {
  category: string | null;
  /** The entry that set the current category. */
  by: string;
  /** Set when two devices changed this transaction without seeing each other's change. The later one won. */
  conflict: { winner: string; loser: string; loserCategory: string | null } | null;
}

export interface State {
  devices: Map<string, string>;
  /** Manual categorization per transaction id. */
  tx: Map<string, TxState>;
  /** All imported transactions by id. */
  transactions: Map<string, Transaction>;
  /** Hashes of imported files. */
  files: Set<string>;
  /**
   * Each statement import: the local day it ran and the statement's "Zeitraum" (if the file has one).
   * From and up to which day the bookings are complete is derived from them (stats.ts, dataStart and lastFullDay).
   */
  imported: { day: string; from: string | null; to: string | null }[];
  /** Current rules in order (deleted ones left out). */
  rules: RuleEntry[];
  /** When each rule was first written ("Angelegt" in the rule table). */
  ruleCreated: Map<string, string>;
  /** Open follow-up note per transaction id (done ones are left out). */
  followUps: Map<string, string>;
  /** Due date of an open follow-up. */
  followUpDue: Map<string, string>;
  /** Rule notes already given, as ruleNoteKey(tx, rule), also done ones: a rule's note never comes back. */
  ruleNotes: Set<string>;
  /** Comment per transaction id (from the categorization). */
  comments: Map<string, string>;
  /**
   * "Geprüft": the category each checked transaction was checked with (null: none). A follow-up set after the check
   * takes it back, so it is left out then (Vincent, 2026-12-08: "ein Follow-up nimmt auch die Validierung zurück"). A
   * step that changes the category writes its own line taking it back (checked.ts checkRepairs); one with another
   * category that no step took back yet counts as not checked.
   */
  checks: Map<string, string | null>;
  virtual: Map<string, VirtualEntry>;
  /** "Aufteilen": the parts of each split transaction (by its id). */
  splits: Map<string, SplitPart[]>;
  migrated: boolean;
  /** Note per category. */
  categoryNotes: Map<string, string>;
  /** Stored number of a category on its level, by categoryKey (null = taken away). */
  numbers: Map<string, number | null>;
  /** Vorgänge: categoryKey → the category as its line wrote it and whether it is closed (archive.ts). */
  vorgaenge: Map<string, Vorgang>;
  /** Categories in use as the lines older than format 3 leave them: they keep the automatic numbers of then. */
  legacyCategories: string[];
  /** Fragments never suggested for rules, as exclusionKey(field, value). */
  exclusions: Set<string>;
  /** Words and values never used for grouping, by ignoreKey(column, value). */
  groupIgnored: Map<string, { column: string; value: string }>;
  /** How "Kategorisieren" groups: the Python app's settings.json, then "Gruppieren nach". */
  groupSettings: GroupSettings;
  /** Imported consumer price index values, oldest import first. */
  cpi: Record<string, number>[];
  /** Newest stored layout of the transactions table, or null. */
  view: TableView | null;
  /** Actions that are taken back. */
  undone: Set<string>;
}

/** The local calendar day of an ISO time. */
function localDay(ts: string): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function mergeLogs(logs: LogEntry[][]): State {
  // Older lines are read as the current format; the files keep them as they are.
  const raw = logs.flat();
  const upgraded = upgradeAll(raw);
  const older = new Set<LogEntry>();
  raw.forEach((e, i) => formatOf(e) < NUMBERS_FORMAT && older.add(upgraded[i]!));
  const sorted = upgraded.sort(compareEntries);
  const undone = new Set<string>();
  for (const e of sorted) if (e.type === 'undo') undone.add(e.undoes);
  // One spelling per category level (spelling.ts); an older line stays older.
  const all = unifySpellings(sorted, undone);
  all.forEach((e, i) => older.has(sorted[i]!) && older.add(e));

  const devices = new Map<string, string>();
  const tx = new Map<string, TxState>();
  const imports: ImportEntry[] = [];
  const rules = new Map<string, RuleEntry>();
  const ruleCreated = new Map<string, string>();
  const followUps = new Map<string, string>();
  const followUpDue = new Map<string, string>();
  const ruleNotes = new Set<string>();
  const comments = new Map<string, string>();
  const checks = new Map<string, string | null>();
  const virtual = new Map<string, VirtualEntry>();
  const splits = new Map<string, SplitPart[]>();
  let migrated = false;
  const exclusions = new Set<string>();
  const groupIgnored = new Map<string, { column: string; value: string }>();
  const categoryNotes = new Map<string, string>();
  const numbers = new Map<string, number | null>();
  const vorgaenge = new Map<string, Vorgang>();
  // The categories the older lines alone give (manual ones and those of the rules), for their numbers.
  const olderTx = new Map<string, string | null>();
  const olderRules = new Map<string, RuleEntry>();
  let view: TableView | null = null;
  let groupSettings = DEFAULT_GROUP_SETTINGS;
  const cpi: Record<string, number>[] = [];
  // The last categorization per tx, including undone ones, to judge "prev".
  for (const e of all) {
    if (e.type === 'device') {
      devices.set(e.device, e.name);
      continue;
    }
    if (undone.has(e.action)) continue;
    if (e.type === 'import') imports.push(e);
    else if (e.type === 'categorize') {
      applyCategorize(tx, e);
      applyComment(comments, e.tx, e.comment);
      if (older.has(e)) olderTx.set(e.tx, e.category);
    } else if (e.type === 'rule') {
      rules.set(e.rule, e);
      if (!ruleCreated.has(e.rule)) ruleCreated.set(e.rule, e.ts);
      if (older.has(e)) olderRules.set(e.rule, e);
    } else if (e.type === 'categoryNumber') numbers.set(categoryKey(e.category), e.n);
    else if (e.type === 'categoryVorgang') {
      if (e.state) vorgaenge.set(categoryKey(e.category), { category: e.category, closed: e.state === 'closed' });
      else vorgaenge.delete(categoryKey(e.category));
    }
    else if (e.type === 'comment') applyComment(comments, e.tx, e.comment);
    else if (e.type === 'check') {
      if (e.checked) checks.set(e.tx, e.category ?? null);
      else checks.delete(e.tx);
    } else if (e.type === 'followup') {
      if (e.rule) ruleNotes.add(ruleNoteKey(e.tx, e.rule));
      // A new follow-up takes "Geprüft" back; closing it (done) and taking the note away don't bring it back.
      if (e.note !== null && !e.done) checks.delete(e.tx);
      followUpDue.delete(e.tx);
      if (e.note === null || e.done) followUps.delete(e.tx);
      else {
        followUps.set(e.tx, e.note);
        if (e.due) followUpDue.set(e.tx, e.due);
      }
    } else if (e.type === 'virtual') virtual.set(e.vid, e);
    else if (e.type === 'split') {
      if (e.parts?.length) splits.set(e.tx, e.parts);
      else splits.delete(e.tx);
    }
    else if (e.type === 'migration') {
      migrated = true;
      // The Python app's grouping state, also for migrations from before the app used it.
      if (e.files['settings.json'] !== undefined) groupSettings = pythonGroupSettings(e.files['settings.json'], groupSettings);
      const ignored = e.files['ignored_volume_entries.csv'];
      if (ignored !== undefined) for (const g of pythonIgnored(ignored).known) groupIgnored.set(ignoreKey(g.column, g.value), g);
    } else if (e.type === 'groupColumns') groupSettings = { ...groupSettings, columns: groupColumnsOf(e.columns) };
    else if (e.type === 'ruleSettings') groupSettings = { ...groupSettings, ruleUmsatztyp: e.umsatztyp === true };
    else if (e.type === 'view') view = e.table;
    else if (e.type === 'cpi') cpi.push(e.values);
    else if (e.type === 'categoryNote') {
      if (e.note) categoryNotes.set(e.category, e.note);
      else categoryNotes.delete(e.category);
    } else if (e.type === 'groupIgnore') {
      if (e.deleted) groupIgnored.delete(ignoreKey(e.column, e.value));
      else groupIgnored.set(ignoreKey(e.column, e.value), { column: e.column, value: e.value });
    } else if (e.type === 'exclusion') {
      if (e.deleted) exclusions.delete(exclusionKey(e.field, e.value));
      else exclusions.add(exclusionKey(e.field, e.value));
    }
  }
  const legacy = new Set<string>();
  for (const c of olderTx.values()) if (c) legacy.add(c);
  for (const r of olderRules.values()) if (!r.deleted) legacy.add(r.category);
  const ordered = [...rules.values()]
    .filter((r) => !r.deleted)
    .sort((a, b) => a.pos - b.pos || (a.rule < b.rule ? -1 : 1));
  // A virtual transaction's Kommentar written in its own line (before 2026-12-17) is part of its own Kommentar; with one
  // from "Manuell" both show, joined, until the next save makes them one (Vincent, 2026-12-17, Frage 10 A).
  for (const [vid, v] of virtual) {
    const vc = v.deleted ? "" : (v.comment ?? "").trim();
    if (!vc) continue;
    const mc = comments.get(vid)?.trim();
    comments.set(vid, mc && mc !== vc ? `${vc} · ${mc}` : vc);
  }
  return { devices, tx, undone, transactions: buildTransactions(imports), files: new Set(imports.map((i) => i.file)), imported: imports.map((i) => ({ day: localDay(i.ts), from: i.from, to: i.to })), rules: ordered, ruleCreated, followUps, followUpDue, ruleNotes, comments, checks, virtual, splits, migrated, exclusions, groupIgnored, groupSettings, categoryNotes, numbers, vorgaenge, legacyCategories: [...legacy], view, cpi };
}

/** Key of one rule's note on one transaction. */
export function ruleNoteKey(tx: string, rule: string): string {
  return `${rule}\n${tx}`;
}

function applyCategorize(tx: Map<string, TxState>, e: CategorizeEntry): void {
  const cur = tx.get(e.tx);
  let conflict = cur?.conflict ?? null;
  if (cur && e.prev === cur.by) {
    conflict = null; // the writer saw the current state: a deliberate change, also resolves a conflict
  } else if (cur && deviceOf(cur.by) !== e.device) {
    conflict = { winner: e.id, loser: cur.by, loserCategory: cur.category };
  }
  tx.set(e.tx, { category: e.category, by: e.id, conflict });
}

/**
 * The transaction's own Kommentar (format 5: "comment" lines; before, the manual categorization's, whose lines without a
 * category read as `comment: ""` since format.ts). `comment: ""` takes it away (Vincent, 2026-12-09: it could not be
 * emptied); a categorize line without the field keeps the one before, as lines of every format did.
 */
function applyComment(comments: Map<string, string>, tx: string, comment: string | undefined): void {
  if (comment === '') comments.delete(tx);
  else if (comment) comments.set(tx, comment);
}

function deviceOf(id: string): string {
  return id.slice(0, id.lastIndexOf(':'));
}
