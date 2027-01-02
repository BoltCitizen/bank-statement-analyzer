import { ChartView } from './chartview.svelte';
import { DataFolder, deviceIdFor, type Windows } from './folder';
import { loadScreen, type Screen } from './screen';
import { FsAccessStore, folderAccessSupported } from './store/fsaccess';
import type { FileStore } from './store/types';
import { getLocal, setLocal } from './local';
import { previewImport, resolveOpen, type ImportPreview } from './importer';
import { FormatError } from './dkb/statement';
import { isIncome, virtualTransactions, type Transaction } from './transactions';
import type { State, TxState } from './log/merge';
import type { NewEntry, RuleSplitPart, VirtualEntry } from './log/types';
import { dates } from './dates.svelte';
import { CATEGORY_SEP, canonicalCategory, categoryKey, joinCategory, normalizeName, parentOf } from './names';
import { knownCategoriesOf, numbersOf, usedVorgaenge } from './categorynumbers';
import type { Reopened } from './reopen';
import { nestedWith, noVorgangIn, vorgangLevel, type Vorgang } from './vorgang';
import { mergePlan, within } from './catmerge';
import { lockedNodes } from './catsearch';
import { CHECKED_NO, CHECKED_YES, barTurnsOn, canCheck, checkLines, checkStateOf, movedChecks, type CheckState } from './checked';
import { planMigration, type MigrationPlan } from './migration';
import { followUpEdits } from './followups';
import { CSV_FOLDER_ERROR, findCsv } from './store/csvguard';
import type { RuleEntry } from './log/types';
import { compileRules, type CompiledRule, type Effective } from './rules/apply';
import { effectiveOf, transactionsOf, wholesOf } from './rules/followup';
import { mapRuleCategories, numberParts, ruleCategories, ruleLine } from './rules/split';
import { findCleanups, type CleanupInput, type Finding } from './rules/cleanup';
import { manualCovered, type Covered } from './rules/covered';
import { DEFAULT_SUGGEST_MIN, exclusionKey, suggestRules, type RuleSuggestion } from './suggest';
import { ruleNameSuggestion, whenLabel } from './rules/chips';
import { moveTo, type Where } from './order';
import { evaluate } from './rules/evaluate';
import type { Node } from './rules/ast';
import { DEFAULT_GROUP_SETTINGS, suggestCondition, type GroupColumn, type GroupMode, type GroupSettings } from './group';
import { RULE_FIELD, RULE_FIELDS, activeRuleFilters, nextRuleSort, type RuleFilters, type RuleKey, type RuleSort } from './ruletable';
import { listTable, type ListTable } from './listtable';
import { UNCATEGORIZED } from './stats';
import { CpiFormatError, mergeCpi, parseCpiCsv, type Cpi } from './cpi';
import { COLUMN, COLUMNS, DEFAULT_VIEW, MAIN_LIST, MANUAL, activeFilters, fieldFilter, noteParts, noteText, normalizeView, setFilter, sortBy, sortChoices, withFilter, type SortLevel, type NotePart, type NoteSource, type ColumnKey, type Filter, type RowContext, type TableList, type TableView } from './table';

/** The field "Bearbeiten" opens with the focus in: the bar's action that opened it. */
export type EditFocus = 'window' | 'category' | 'comment' | 'followUp';

/** The touched own fields of virtual transactions in "Bearbeiten" and "Aufteilen"; cents without sign. */
export interface VirtualEdit {
  income?: boolean;
  cents?: number;
  /** ISO date. */
  date?: string;
  party?: string;
  purpose?: string;
}

/** What "Speichern" in "Bearbeiten" changes (App.editMany); undefined leaves each its own. */
/** One part as "Aufteilen" saves it; category and comment undefined: unchanged. */
export interface SplitInput {
  id?: string;
  cents: number;
  category?: string | null;
  vorgang?: boolean;
  comment?: string;
}

export interface EditInput {
  ids: string[];
  category?: string | null;
  vorgang?: boolean;
  comment?: string;
  followUp?: string;
  checked?: boolean;
  virtual?: VirtualEdit;
}

/** A virtual one's own fields; cents with sign (VirtualEdit's income decides it). */
function virtualTotal(t: Transaction, v: VirtualEdit): number {
  const income = v.income ?? isIncome(t);
  return (v.cents ?? Math.abs(t.amountCents)) * (income ? 1 : -1);
}

/**
 * The new line of a virtual one whose own fields `v` touches, or null when nothing changes. `commentEdited`: the
 * Kommentar of its own line moves to the transaction's own (merge.ts).
 */
function virtualLine(st: State, id: string, v: VirtualEdit, commentEdited = false): NewEntry | null {
  const cur = st.virtual.get(id);
  const tx = cur ? virtualTransactions([cur])[0] : undefined;
  if (!cur || !tx) return null;
  const total = virtualTotal(tx, v);
  const cells = virtualCells(v.date ?? tx.date, total, v.party ?? (tx.amountCents < 0 ? tx.payee : tx.payer), v.purpose ?? tx.purpose);
  // At 0 € the Richtung is its own field (VirtualEntry.income).
  const income = total === 0 && (v.income ?? isIncome(tx));
  const moved = commentEdited && !!cur.comment?.trim();
  if (JSON.stringify(cur.cells) === JSON.stringify(cells) && !!cur.income === income && !moved && !cur.expected) return null;
  const { id: _i, device: _d, seq: _s, ts: _t, action: _a, v: _v, expected: _e, income: _in, ...rest } = cur;
  return { ...rest, cells, comment: moved ? '' : cur.comment, ...(income ? { income: true } : {}) };
}

/** The line that deletes a virtual transaction. */
function deletedLine(v: VirtualEntry): NewEntry {
  const { id: _i, device: _d, seq: _s, ts: _t, action: _a, ...rest } = v;
  return { ...rest, deleted: true };
}

/** The cells of a virtual transaction, as a statement row has them. */
function virtualCells(date: string, cents: number, party: string, purpose: string): Record<string, string> {
  const [y, m, d] = date.split('-');
  return {
    Buchungsdatum: `${d}.${m}.${y}`,
    Verwendungszweck: purpose.trim(),
    'Betrag (€)': (cents / 100).toFixed(2).replace('.', ','),
    [cents < 0 ? 'Zahlungsempfänger*in' : 'Zahlungspflichtige*r']: party.trim(),
  };
}

/** Result line of the last import, shown in the import box. */
export interface ImportResult {
  name: string;
  added: number;
  known: number;
  relinked: number;
  missing: number;
  duplicateFile: boolean;
  /** Closed Vorgänge its new transactions opened again, through rules (reopen.ts). */
  reopened: Reopened[];
}

/** Where "Kategorie wählen" was left: the open level and the text typed below it. */
export interface SearchState {
  node: string[];
  text: string;
  /** The level is still the one of the category now set, not one that was opened: typing then finds everywhere. */
  start?: boolean;
}

export type Phase = 'loading' | 'unsupported' | 'pick' | 'permission' | 'device' | 'ready';
export type View = 'start' | 'categorize' | 'rules' | 'stats' | 'charts' | 'settings' | 'neverGroup' | 'neverSuggest';
const VIEWS: readonly string[] = ['start', 'categorize', 'rules', 'stats', 'charts', 'settings', 'neverGroup', 'neverSuggest'] satisfies View[];
/**
 * The main views, switched by the tabs; any other view is a sub-page (Einstellungen and its pages "Nie gruppieren",
 * "Nie vorschlagen", Vincent 2026-12-11) with a back arrow and no tabs.
 */
export const MAIN_VIEWS: readonly View[] = ['start', 'categorize', 'stats', 'charts', 'rules'];
export const isMainView = (v: View): boolean => MAIN_VIEWS.includes(v);
/** A view kept in the browser's history, or the start view for one the app no longer has (e.g. "Erstattungen"). */
export function viewOf(v: unknown): View {
  return typeof v === 'string' && VIEWS.includes(v) ? (v as View) : 'start';
}
/** The lists sorted by dragging: the category tree in Kategorien, Regeln, the columns under "Tabelle". */
export type SortList = 'categories' | 'rules' | 'columns';

/** Where the app keeps "who am I and which folder" between starts. Replaced by a test double in e2e builds. */
export interface Local {
  getFolder(): Promise<FileSystemDirectoryHandle | undefined>;
  setFolder(h: FileSystemDirectoryHandle): Promise<void>;
  getDevice(): Promise<string | undefined>;
  setDevice(id: string): Promise<void>;
  getSeq(): Promise<number | undefined>;
  setSeq(seq: number): Promise<void>;
  /** Runs with no other window of the app reading or writing the log. */
  alone<T>(run: () => Promise<T>): Promise<T>;
}

export const browserLocal: Local = {
  getFolder: () => getLocal('folder'),
  setFolder: (h) => setLocal('folder', h),
  getDevice: () => getLocal('device'),
  setDevice: (id) => setLocal('device', id),
  getSeq: () => getLocal('seq'),
  setSeq: (seq) => setLocal('seq', seq),
  alone: async (run) => await navigator.locks.request('bsa.log', run),
};

export class App {
  phase = $state<Phase>('loading');
  view = $state<View>('start');
  folderName = $state('');
  device = $state('');
  deviceName = $state('');
  knownDevices = $state<{ id: string; name: string }[]>([]);
  errors = $state<string[]>([]);
  canUndo = $state(false);
  busy = $state(false);
  /** Snapshot for the views, newest first. Replaced (not mutated) after every change. */
  transactions = $state.raw<Transaction[]>([]);
  /** The transactions rules match: a rule's parts as their whole one (rules/followup.ts wholesOf). */
  wholes = $state.raw<Transaction[]>([]);
  /** The parts of each whole transaction a rule splits, by its id. */
  ruleParts = $state.raw<Map<string, Transaction[]>>(new Map());
  /** Each statement import: its local day and its "Zeitraum" (for "Letzte" and "Endet" in Kategorien). */
  imported = $state.raw<{ day: string; from: string | null; to: string | null }[]>([]);
  categories = $state.raw<Map<string, TxState>>(new Map());
  /** An import waiting for the user to resolve unclear matches. */
  pendingImport = $state.raw<ImportPreview | null>(null);
  lastImport = $state.raw<ImportResult | null>(null);
  /** Transaction whose category is being chosen. */
  picking = $state<string | null>(null);
  /**
   * "Bearbeiten" (Vincent, 2026-12-17): the one window for the marked ones (Kategorie, Kommentar, Nachverfolgen, Geprüft,
   * and the own fields of virtual ones). The bar's "Bearbeiten" opens it with no field focused ('window'), "Manuell",
   * "Kommentar" and "Nachverfolgen" with the focus in their field;
   */
  editing = $state.raw<{ ids: string[]; focus: EditFocus } | null>(null);
  /**
   * "Aufteilen" (Vincent, 2026-12-20): the window that splits one transaction into parts, or changes or ends the split of
   * the one a marked part belongs to; tx is the split one's id.
   */
  splitting = $state.raw<{ tx: string; category?: string; level?: string[] } | null>(null);
  /**
   * The category search as its own screen for a form (rule editor): what is set now and who takes the pick. With vorgang
   * it offers "Neuer Vorgang", and onpick learns that the new category is to be an open Vorgang. resume opens it where it
   * was left; onpick gets that place too. Without resume it opens at the level of current, else of at: the category
   * that applies now without being set here (from a rule).
   */
  pickCategory = $state.raw<{ current: string | null | undefined; at?: string; allowNone?: boolean; noneLabel?: string; title?: string; archived?: boolean; allowNew?: boolean; levels?: boolean; vorgang?: boolean; resume?: SearchState; onpick: (category: string | null, vorgang?: boolean, state?: SearchState) => void } | null>(null);
  /** Set by the open category search: goes up one level, false at the top (the back gesture then closes it). */
  categoryUp: (() => boolean) | null = null;
  /**
   * Set by the "Manuell" dialog: after a category was chosen, the back gesture goes back to "Kategorie wählen" once, as
   * it was left (Vincent, 2026-12-10); false when it has nowhere to go back to (the gesture then closes the dialog).
   */
  manualBack: (() => boolean) | null = null;
  /** The rule editor's "Bedingung ändern" is open as its own screen (for the back gesture). */
  editingChip = $state(false);
  /** The rule editor's "Aufteilung" is open (RuleSplitDialog); the back gesture closes it. */
  ruleSplitting = $state(false);
  /** "Kategorisieren": transactions skipped for this session (never stored, no effect on statistics). */
  skipped = $state.raw<Set<string>>(new Set());
  /** "Kategorisieren": which group comes first. */
  groupMode = $state<GroupMode>('volume');
  /** Columns, first group and word lengths for grouping (Python settings.json, "Gruppieren nach"). */
  groupSettings = $state.raw<GroupSettings>(DEFAULT_GROUP_SETTINGS);
  /** The stored first group last put into groupMode; a choice in "Zuerst" stays until it changes. */
  private storedMode: GroupMode = 'volume';
  /** Words and values never used for grouping, by ignoreKey. */
  groupIgnored = $state.raw<Map<string, { column: string; value: string }>>(new Map());
  /** "Nie vorschlagen": fragments never proposed for rules, as exclusionKey(field, value) (listed in Einstellungen). */
  exclusions = $state.raw<Set<string>>(new Set());
  /** All categories in use, sorted. */
  knownCategories = $state.raw<string[]>([]);
  /** Number of every category and level ("1.2"): their order by Name, never shown (categorynumbers.ts). */
  categoryNumbers = $state.raw<Map<string, string>>(new Map());
  /** Vorgänge by categoryKey, as their line wrote them, open or closed (vorgang.ts). */
  vorgaenge = $state.raw<Map<string, Vorgang>>(new Map());
  /** Category per transaction after manual choices and rules. */
  effective = $state.raw<Map<string, Effective>>(new Map());
  /**
   * The rule that split each part of a rule split, also when the part has no category or a manual one (Vincent,
   * 2026-12-20: R reaches it), and the rule of each whole one a rule splits (a rule's previews list the wholes, Vincent
   * 2026-12-20: "die Originalumsätze, nicht die aufgeteilten").
   */
  partRules = $derived(
    new Map(this.transactions.flatMap((t) => (t.part?.rule ? [[t.id, t.part.rule.rule] as const, [t.part.of, t.part.rule.rule] as const] : []))),
  );
  rules = $state.raw<CompiledRule[]>([]);
  /** A planned migration from the Python app, shown with its report until taken over or closed. */
  pendingMigration = $state.raw<MigrationPlan | null>(null);
  migrated = $state(false);
  /** Notes per category, from the Python app (snapshot). */
  categoryNotes = $state.raw<Map<string, string>>(new Map());
  /** Rule open in the editor: an id, or "" for a new rule. */
  editingRule = $state<string | null>(null);
  /** Prefill for a new rule (from a suggestion). */
  ruleDraft = $state.raw<{ when: string; category: string; comment?: string; ids?: string[] } | null>(null);
  /** Open follow-ups and their due dates (snapshots). */
  followUps = $state.raw<Map<string, string>>(new Map());
  followUpDue = $state.raw<Map<string, string>>(new Map());
  /** "Geprüft": the transactions checked with the category they have now (checked.ts); the rest are not. */
  checked = $state.raw<Set<string>>(new Set());
  /**
   * "Geprüft" taps not written yet, shown at once: a tap has to be quick (Vincent, 2026-12-08: "dass man einfach einmal
   * anklickt"), so taps don't wait for each other; their steps are written one after another (DataFolder.record).
   */
  pendingChecks = $state.raw<Map<string, boolean>>(new Map());
  /** Rules the app proposes from manual categorizations; none counts before "Übernehmen". */
  /** Selected rules in selection mode (long press), or null outside it. */
  selection = $state.raw<Set<string> | null>(null);
  /**
   * A list for the selected transactions, from the selection bar (Vincent, 2026-12-08): the rules that decide them,
   * the ones categorized by hand, or the ones entered by hand. Each is changed or deleted there.
   */
  /**
   * The selection's list "Regel" or "Virtuell" for these transactions. "Regel" lists the rules deciding them, or the
   * rules given (Bereinigen: the rules covering marked manual categorizations, Vincent 2026-12-09).
   */
  listing = $state.raw<{ kind: 'rules'; ids: string[]; rules?: string[] } | null>(null);
  /** Transactions each rule decides (manual choices and earlier rules win). */
  ruleCounts = $state.raw<Map<string, number>>(new Map());
  /** All notes per transaction, each with its source (column "Kommentar"). */
  notes = $state.raw<Map<string, NotePart[]>>(new Map());
  /** Each rule's label in the column "Regel": its Name, or its condition when it has none. */
  ruleNames = $state.raw<Map<string, string>>(new Map());
  /** Each rule's number: its place in the order, from 1 (Vincent, 2026-12-08). Derived, never stored. */
  ruleNumbers = $state.raw<Map<string, number>>(new Map());
  /** When each rule was first written (the rule table's column "Angelegt"). */
  ruleCreated = $state.raw<Map<string, string>>(new Map());
  /** The rule whose transactions are open on their own screen (the count button at the end of its row, Vincent 2026-12-09). */
  /** A rule's transactions on their own screen: its id, or a proposal of Bereinigen's "Regel möglich". */
  ruleTxOpen = $state<string | RuleSuggestion | null>(null);
  /** "Bereinigen" is open (from Regeln, Vincent 2026-12-09). */
  cleaning = $state(false);
  /** "Zusammenführen": the rules the open editor merges into the first of them (Vincent, 2026-12-09). */
  mergeDraft = $state.raw<string[] | null>(null);
  /** The search in Regeln and its chip "Ohne Name"; kept for the session, never stored. */
  ruleQuery = $state('');
  ruleNoName = $state(false);
  /**
   * How every rule table is sorted (Vincent, 2026-12-29), like the transaction lists share one sorting; empty = the rules'
   * order. For the session, never stored: only the view, the rules keep the order they apply in.
   */
  ruleSort = $state.raw<RuleSort>([]);
  /** Each rule table's filters, by its name; for the session, like the filters of every list but Umsätze. */
  ruleFilters = $state.raw<Record<string, RuleFilters>>({});
  /** What every list shows for a transaction's Kategorie, Regel and Kommentar: one place for all of them. */
  readonly rowContext: RowContext = {
    category: (t) => this.effective.get(t.id)?.category ?? '',
    rule: (t) => this.ruleLabel(t.id),
    comment: (t) => noteText(this.notes.get(t.id) ?? []),
    notes: (t) => this.notes.get(t.id) ?? [],
    checked: (t) => (this.checkState(t.id) === 'yes' ? CHECKED_YES : CHECKED_NO),
    vorgang: (path) => this.vorgaenge.has(categoryKey(path)),
  };

  /**
   * "Geprüft" of a transaction as shown: a tap not written yet counts already; an open follow-up locks it; without a
   * category there is nothing to check (Vincent, 2026-12-11).
   */
  checkState(tx: string): CheckState {
    if (this.followUps.has(tx)) return 'locked';
    if (!this.effective.get(tx)?.category) return 'uncategorized';
    const pending = this.pendingChecks.get(tx);
    if (pending !== undefined) return pending ? 'yes' : 'no';
    return this.checked.has(tx) ? 'yes' : 'no';
  }

  /** The column "Regel" (Vincent, 2026-12-07): the rule that gave the category, "Manuell" (which wins over any rule), or "". */
  ruleLabel(tx: string): string {
    const e = this.effective.get(tx);
    // A whole one a rule splits (in a rule's previews) shows that rule.
    const split = this.ruleParts.has(tx) ? this.partRules.get(tx) : undefined;
    if (split) return this.ruleNames.get(split) ?? split;
    if (!e) return '';
    return e.rule ? (this.ruleNames.get(e.rule) ?? e.rule) : MANUAL;
  }
  /** Consumer price index: bundled values with imported ones on top. */
  cpi = $state.raw<Cpi>(mergeCpi([]));
  /** Layout of the transactions table. Changes show at once and are written shortly after. */
  tableView = $state.raw<TableView>(DEFAULT_VIEW);
  /** Layer "Tabelle" (columns and sorting) is open, for this list and its rows. */
  tableOpen = $state.raw<TableList | null>(null);
  /** Each shown list's "An Bildschirm anpassen", registered by its TxTable (it measures its own columns); false: doesn't fit. */
  readonly fitters = new Map<string, () => boolean>();
  /**
   * Column whose filter is being edited, in this list. `sort`: the phone's screen of a column header (Vincent,
   * 2026-12-11), its sorting above its filter.
   */
  filtering = $state.raw<(TableList & { key: ColumnKey | RuleKey; sort?: boolean }) | null>(null);
  /**
   * The list the user last worked in (a row pressed or opened, TxTable): where "Filtern nach …" from the details filters.
   */
  activeList: TableList | null = null;
  /**
   * The menu of a cell or a details field (Vincent, 2026-12-17: right-click on the PC, a long press on a details field):
   * "Filtern nach …" opens that column's filter in that list, filled in from the field (fieldFilter).
   */
  fieldMenu = $state.raw<{ x: number; y: number; key: ColumnKey | RuleKey; /** The row: a transaction, or a rule in a rule table. */ tx: string; list: TableList; sources?: NoteSource[]; fromDetails?: boolean } | null>(null);
  /** The phone's screen "Aktive Filter" of this list (Vincent, 2026-12-16), opened by "Filter · N" in its head row. */
  filtersOpen = $state.raw<TableList | null>(null);
  /** Kategorien: the category whose bookings are shown on their own screen (its row key, see Stats.svelte). */
  statOpen = $state<string | null>(null);
  /** The category screens statOpen was opened from (openStatFrom), the last one on top: closing returns there. */
  statBack = $state.raw<string[]>([]);
  /** "Name ändern": the category whose Name is being changed (from its screen in Kategorien). */
  renamingCategory = $state<string | null>(null);
  /** "Verschieben": the category being put under another parent (from its screen in Kategorien). */
  movingCategory = $state<string | null>(null);
  /** "Zusammenführen": the category being merged into another one (from its screen in Kategorien). */
  mergingCategory = $state<string | null>(null);
  /** Kategorien: where ‹ › stand; kept until the app closes, also over a reload (Vincent, 2026-12-08 and 2026-12-26). */
  periodStep = $state(0);
  /** Kategorien: the screen "Zeitraum" is open (Vincent, 2026-12-08: the period is chosen on its own screen). */
  periodOpen = $state(false);
  /** Diagramme: the chosen categories, their colours and how the chart shows them (Vincent, 2027-01-02). */
  readonly charts = new ChartView();
  /** Diagramme under 1000 px: the screen "Kategorien wählen" is open. */
  chartCategories = $state(false);
  /**
   * The list in the mode "Reihenfolge" (Vincent, 2026-12-08): only then do its rows have the grip, on the left. The back
   * gesture and Escape end it, like the selection.
   */
  sorting = $state<SortList | null>(null);
  /**
   * Filters per list. Every list has the same table (Vincent, 2026-12-07) but filters its own rows:
   * Umsätze ("tx") keeps its filters in the stored view, the other lists for this session.
   */
  listFilters = $state.raw<Record<string, TableView['filters']>>({});
  /**
   * What is typed in each list's search over all fields (Vincent, 2026-12-26). For this session only: never written to the
   * data folder or remembered over a reload (it can hold names from the bookings).
   */
  listSearch = $state.raw<Record<string, string>>({});
  private viewTimer: ReturnType<typeof setTimeout> | null = null;
  private writtenView = '';

  private store: FileStore | null = null;
  private handle: FileSystemDirectoryHandle | null = null;
  folder: DataFolder | null = null;

  constructor(
    private readonly local: Local = browserLocal,
    /** Test builds pass a ready store instead of a picked folder. */
    private readonly testStore: { store: FileStore; name: string } | null = null,
  ) {}

  async start(): Promise<void> {
    try {
      if (this.testStore) return await this.useStore(this.testStore.store, this.testStore.name);
      if (!folderAccessSupported()) return void (this.phase = 'unsupported');
      const handle = await this.local.getFolder();
      if (!handle) return void (this.phase = 'pick');
      this.handle = handle;
      this.folderName = handle.name;
      if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') {
        await this.useStore(new FsAccessStore(handle), handle.name);
      } else {
        this.phase = 'permission';
      }
    } catch (e) {
      this.fail(e);
    }
  }

  /** "Ordner wählen" (also "Ordner wechseln"). */
  async pickFolder(): Promise<void> {
    try {
      const handle = await window.showDirectoryPicker({ id: 'bsa-data', mode: 'readwrite' });
      // Refused before anything is remembered, so the current folder stays in use.
      const csv = await findCsv(new FsAccessStore(handle));
      if (csv) return void (this.errors = [...this.errors, CSV_FOLDER_ERROR(csv)]);
      await this.local.setFolder(handle);
      this.handle = handle;
      this.view = 'start';
      this.restored = true; // another folder opens at the start
      await this.useStore(new FsAccessStore(handle), handle.name);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      this.fail(e);
    }
  }

  /** "Zugriff erlauben": the browser asks again after a restart if it doesn't keep the permission. */
  async allowAccess(): Promise<void> {
    if (!this.handle) return;
    try {
      if ((await this.handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
        this.errors = [...this.errors, 'Kein Zugriff auf den Ordner.'];
        return;
      }
      await this.useStore(new FsAccessStore(this.handle), this.handle.name);
    } catch (e) {
      this.fail(e);
    }
  }

  private async useStore(store: FileStore, name: string): Promise<void> {
    this.phase = 'loading';
    const csv = await findCsv(store);
    if (csv) {
      this.store = null;
      this.errors = [...this.errors, CSV_FOLDER_ERROR(csv)];
      this.phase = 'pick';
      return;
    }
    this.store = store;
    this.folderName = name;
    const ids = await DataFolder.devices(store);
    const device = await this.local.getDevice();
    if (device && ids.includes(device)) return await this.open(device);
    // Names of the devices already in this folder, so this one can continue as one of them.
    const probe = new DataFolder(store, '');
    await probe.load();
    this.knownDevices = ids.map((id) => ({ id, name: probe.state.devices.get(id) ?? id }));
    this.phase = 'device';
  }

  /** Sets up this browser as a new device with its own log file. */
  async createDevice(name: string): Promise<void> {
    const clean = name.trim();
    if (!clean) return void (this.errors = [...this.errors, 'Gerätename fehlt.']);
    const id = deviceIdFor(clean);
    if (this.knownDevices.some((d) => d.id === id)) {
      this.errors = [...this.errors, `„${clean}“ gibt es in diesem Ordner schon.`];
      return;
    }
    await this.guard(async () => {
      const f = new DataFolder(this.store!, id);
      await f.load();
      await f.register(clean);
      await this.local.setDevice(id);
      await this.local.setSeq(f.ownSeq);
      // Keep this instance: re-reading the file just written can be stale in the vault.
      this.use(f, []);
    });
  }

  /** Continues as a device that already has a log here (e.g. after clearing browser data). */
  async continueAs(id: string): Promise<void> {
    await this.guard(async () => {
      await this.local.setDevice(id);
      await this.local.setSeq(0); // what this browser wrote before belongs to another device
      await this.open(id);
    });
  }

  private async open(id: string): Promise<void> {
    const f = new DataFolder(this.store!, id);
    const { problems } = await f.load({ expectSeq: (await this.local.getSeq()) ?? 0 });
    this.use(f, problems.map((p) => p.message));
  }

  private use(f: DataFolder, errors: string[]): void {
    this.folder = f;
    this.device = f.device;
    this.deviceName = f.state.devices.get(f.device) ?? f.device;
    this.errors = errors;
    this.tableView = normalizeView(f.state.view);
    dates.yearFirst = !!this.tableView.yearFirst;
    this.writtenView = JSON.stringify(this.tableView);
    f.windows = this.windows;
    this.sync();
    if (!this.restored) this.restore();
    this.restored = true;
    this.phase = 'ready';
  }

  private readonly windows: Windows = {
    alone: (run) => this.local.alone(run),
    last: async () => ({ device: await this.local.getDevice(), seq: (await this.local.getSeq()) ?? 0 }),
    wrote: (seq) => this.local.setSeq(seq),
  };

  private restored = false;
  /**
   * After a reload the window shows the same screen as before (Vincent, 2026-12-26). The browser keeps the history
   * entry over a reload; a fresh start has none and opens Umsätze. What is gone meanwhile (deleted or renamed in another
   * window) isn't reopened. A window with input (Bearbeiten, a rule's editor) isn't either: its input is lost, and an
   * open one would look as if it were kept.
   */
  private restore(): void {
    const s = loadScreen();
    if (s.groupMode) this.groupMode = s.groupMode;
    this.skipped = new Set(s.skipped);
    this.periodStep = s.periodStep ?? 0;
    const entry = history.state as { view?: unknown; layer?: unknown } | null;
    if (!entry) return;
    this.view = viewOf(entry.view ?? s.view);
    if (entry.layer !== 'open') return;
    // A row's key (Stats.svelte): a leading NUL marks the row for a category's own bookings, one level below it.
    const levels = new Set([...this.categoryNumbers.keys()].map(categoryKey));
    const known = (key: string) => {
      const path = key.startsWith('\u0000') ? parentOf(key.slice(1)) : key;
      return path.split(CATEGORY_SEP)[0] === UNCATEGORIZED || levels.has(categoryKey(path));
    };
    if (this.view === 'stats') {
      this.statBack = (s.statBack ?? []).filter(known);
      this.statOpen = s.statOpen && known(s.statOpen) ? s.statOpen : null;
      if (!this.statOpen) this.closeStat();
    }
    this.chartCategories = this.view === 'charts' && !!s.chartCategories;
    this.cleaning = this.view === 'rules' && !!s.cleaning;
    if (s.ruleTxOpen && this.ruleNames.has(s.ruleTxOpen)) this.ruleTxOpen = s.ruleTxOpen;
    if (s.picking && this.txById(s.picking)) this.picking = s.picking;
  }

  /** What restore() needs after a reload (written by App.svelte whenever it changes). */
  get screen(): Screen {
    return {
      view: this.view,
      statOpen: this.statOpen,
      statBack: this.statBack,
      cleaning: this.cleaning,
      chartCategories: this.chartCategories,
      ruleTxOpen: typeof this.ruleTxOpen === 'string' ? this.ruleTxOpen : null,
      // Details above a window that isn't reopened close with it, so back never leads somewhere else.
      picking: this.editingRule === null && !this.listing ? this.picking : null,
      periodStep: this.periodStep,
      groupMode: this.groupMode,
      skipped: [...this.skipped],
    };
  }

  async undo(): Promise<void> {
    await this.guard(async () => {
      await this.folder?.undo();
      await this.saved();
    });
  }

  /** After every write (the folder remembers its seq itself, see Windows.wrote). */
  private async saved(): Promise<void> {
    this.sync();
  }

  private sync(): void {
    this.canUndo = this.folder?.canUndo ?? false;
    const st = this.folder?.state;
    // Shared with the step that wrote this state (rules/followup.ts): its categories are worked out once.
    this.transactions = st ? transactionsOf(st) : [];
    this.wholes = st ? wholesOf(st) : [];
    const byWhole = new Map<string, Transaction[]>();
    for (const t of this.transactions) {
      if (!t.part?.rule) continue;
      const list = byWhole.get(t.part.of);
      if (list) list.push(t);
      else byWhole.set(t.part.of, [t]);
    }
    this.ruleParts = byWhole;
    this.imported = st ? st.imported : [];
    this.categories = st ? new Map(st.tx) : new Map();
    this.followUps = st ? new Map(st.followUps) : new Map();
    this.followUpDue = st ? new Map(st.followUpDue) : new Map();
    this.rules = st ? compileRules(st.rules) : [];
    this.migrated = st?.migrated ?? false;
    this.categoryNotes = st ? new Map(st.categoryNotes) : new Map();
    this.groupIgnored = st ? new Map(st.groupIgnored) : new Map();
    this.exclusions = st ? new Set(st.exclusions) : new Set();
    this.groupSettings = st?.groupSettings ?? DEFAULT_GROUP_SETTINGS;
    if (this.groupSettings.mode !== this.storedMode) this.groupMode = this.storedMode = this.groupSettings.mode;
    this.cpi = mergeCpi(st?.cpi ?? []);
    this.effective = st ? effectiveOf(st) : new Map();
    // Only the rule's Kommentar: its Name has the column "Regel" (Vincent, 2026-12-08: "Regel: HVV" stood in both).
    const ruleComment = new Map(this.rules.map((r) => [r.entry.rule, r.entry.note]));
    this.ruleNames = this.namesOfRules();
    this.ruleNumbers = new Map(this.rules.map((r, i) => [r.entry.rule, i + 1]));
    this.ruleCreated = st ? new Map(st.ruleCreated) : new Map();
    const notes = new Map<string, NotePart[]>();
    for (const t of this.transactions) {
      const eff = this.effective.get(t.id);
      const parts = noteParts({
        comment: st?.comments.get(t.id),
        // A rule's part shows the Kommentar of its place in the split (the rest the rule's own).
        ruleComment: t.part?.rule ? t.part.rule.note || undefined : eff?.rule ? ruleComment.get(eff.rule) : undefined,
        followUp: st?.followUps.get(t.id),
        followUpDue: st?.followUpDue.get(t.id),
      });
      if (parts.length) notes.set(t.id, parts);
    }
    this.notes = notes;
    const counts = new Map<string, number>();
    // A rule split counts once for its rule, as the one whole transaction its previews list, also when its parts have
    // no category from it or a manual one (Vincent, 2026-12-20).
    const counted = new Set<string>();
    for (const t of this.transactions) {
      const r = t.part?.rule?.rule ?? this.effective.get(t.id)?.rule;
      if (!r) continue;
      if (t.part?.rule) {
        if (counted.has(t.part.of)) continue;
        counted.add(t.part.of);
      }
      counts.set(r, (counts.get(r) ?? 0) + 1);
    }
    this.ruleCounts = counts;
    this.knownCategories = st ? knownCategoriesOf(st) : [];
    this.categoryNumbers = st ? numbersOf(st, this.knownCategories) : new Map();
    // Without the marks older steps left on categories no longer in use; the next step deletes them (vorgangRepairs).
    this.vorgaenge = st ? usedVorgaenge(st, this.categoryNumbers) : new Map();
    const checked = new Set<string>();
    for (const [tx, with_] of st?.checks ?? []) if (checkStateOf(with_, this.effective.get(tx)?.category ?? null, false) === 'yes') checked.add(tx);
    this.checked = checked;
  }

  /**
   * A tap on a row's "Geprüft" symbol (or G on the focused row): checks it, or takes the check back (Vincent,
   * 2026-12-08). Locked while a follow-up is open, and without a category. One step; the selection stays as it is.
   */
  toggleCheck(tx: string): void {
    const s = this.checkState(tx);
    if (!canCheck(s)) return;
    void this.writeChecks([tx], s !== 'yes');
  }

  /** What the bar's "Geprüft" does for the marked ones: true checks, false takes back, null: nothing (all locked). */
  checkTurnsOn(ids: Iterable<string>): boolean | null {
    return barTurnsOn(ids, (tx) => this.checkState(tx));
  }

  /** The bar's "Geprüft": checks the marked ones (or takes their checks back, see checkTurnsOn) in one step, and ends the selection. */
  checkSelected(ids: string[]): void {
    const on = this.checkTurnsOn(ids);
    this.selection = null;
    if (on !== null) void this.writeChecks(ids, on);
  }

  /** Writes one "Geprüft" step; shown at once, written after the steps before it. */
  private async writeChecks(ids: Iterable<string>, on: boolean): Promise<void> {
    const f = this.folder;
    if (!f) return;
    const entries = checkLines(ids, on, (tx) => this.checkState(tx), (tx) => this.effective.get(tx)?.category ?? null);
    if (!entries.length) return;
    const txs = entries.map((e) => (e as { tx: string }).tx);
    const pending = new Map(this.pendingChecks);
    for (const tx of txs) pending.set(tx, on);
    this.pendingChecks = pending;
    try {
      await f.catchUp();
      await f.record(entries);
      await this.saved();
    } catch (e) {
      this.fail(e);
    } finally {
      // A later tap on the same row keeps its own pending state until its step is written.
      const next = new Map(this.pendingChecks);
      for (const tx of txs) if (next.get(tx) === on) next.delete(tx);
      this.pendingChecks = next;
    }
  }

  /** The closed Vorgang a category lies in (itself or an Oberkategorie), or null: see vorgang.ts. */
  archivedLevel(path: string | null | undefined): string | null {
    return path ? vorgangLevel(path, this.vorgaenge) : null;
  }

  private nodeCache: { numbers: Map<string, string>; vorgaenge: Map<string, Vorgang>; keys: Set<string> } | null = null;
  /**
   * Keys of the categories shown as a Knoten (Vincent, 2026-12-14): those with sub-categories other than Vorgänge. A
   * category with only Vorgänge below can be chosen and looks like a leaf (his answer to Frage 3: B).
   */
  get categoryNodes(): Set<string> {
    const numbers = this.categoryNumbers;
    const vorgaenge = this.vorgaenge;
    if (this.nodeCache?.numbers !== numbers || this.nodeCache.vorgaenge !== vorgaenge)
      this.nodeCache = { numbers, vorgaenge, keys: lockedNodes(numbers.keys(), (p) => vorgaenge.has(categoryKey(p))) };
    return this.nodeCache.keys;
  }

  /** Whether the category itself is a Vorgang, and which. */
  vorgangState(path: string): 'open' | 'closed' | null {
    const v = this.vorgaenge.get(categoryKey(path));
    return v ? (v.closed ? 'closed' : 'open') : null;
  }

  /** Reads a picked statement. Writes at once unless some rows need the user's choice. */
  async importFile(file: File): Promise<void> {
    await this.guard(async () => {
      const f = this.folder;
      if (!f) return;
      let preview: ImportPreview;
      try {
        preview = await previewImport(new Uint8Array(await file.arrayBuffer()), file.name, f.state.transactions, f.state.files);
      } catch (e) {
        if (e instanceof FormatError) return void (this.errors = [...this.errors, `${file.name}: ${e.message}`]);
        throw e;
      }
      if (preview.duplicateFile) {
        this.lastImport = { name: file.name, added: 0, known: preview.known, relinked: 0, missing: 0, duplicateFile: true, reopened: [] };
        return;
      }
      if (preview.open.length) return void (this.pendingImport = preview);
      await this.commit(preview, []);
    });
  }

  /** Finishes a pending import with the user's choices (a transaction id, or null for "new"). */
  async finishImport(choices: (string | null)[]): Promise<void> {
    const p = this.pendingImport;
    if (!p) return;
    await this.guard(async () => {
      await this.commit(p, choices);
      this.pendingImport = null;
    });
  }

  /** Manual category for one transaction (null = none). One undoable step; closes the picker. */
  async categorize(tx: string, category: string | null): Promise<void> {
    await this.guard(async () => {
      const name = category === null ? null : canonicalCategory(category, this.knownCategories);
      if (name === '') return;
      const cur = this.folder?.state.tx.get(tx);
      this.picking = null;
      if ((cur?.category ?? null) === name && !cur?.conflict) return; // no change, no step
      await this.folder!.categorize(tx, name);
      await this.saved();
    });
  }

  /**
   * "Löschen" in "Bearbeiten": these lose their manual category in one step and a rule or none applies again; their
   * Kommentar stays (format 5). Closes the window and ends the selection, like "Speichern".
   */
  async deleteManual(ids: Iterable<string>): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      this.editing = null;
      this.selection = null;
      const entries: NewEntry[] = [];
      for (const tx of ids) {
        const cur = f.state.tx.get(tx);
        if (cur?.category) entries.push({ type: 'categorize', tx, category: null, prev: cur.by ?? null });
      }
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /**
   * "Speichern" in "Bearbeiten" (Vincent, 2026-12-17): everything the window changed, for all marked ones, as one
   * undoable step. Each field left undefined leaves each its own (it read "Verschiedene" and wasn't edited, or wasn't
   * touched): category (null: "Ohne"; with vorgang it becomes an open Vorgang), comment ("" takes it away, Vincent
   * 2026-12-09), followUp (a text goes to all, "" closes the open ones, followUpEdits), checked (Geprüft on or off for all
   * that can be, worked out on the state after the step, so a new category or follow-up counts) and virtual (the touched
   * own fields of the virtual ones). Closes the window, ends the selection.
   */
  async editMany(e: EditInput): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const st = f.state;
      const name = e.category === undefined || e.category === null ? e.category : canonicalCategory(e.category, this.knownCategories) || undefined;
      const entries: NewEntry[] = [];
      const ids = e.ids;
      const comment = e.comment?.trim();
      if (e.virtual)
        for (const id of ids) {
          const line = virtualLine(st, id, e.virtual, comment !== undefined);
          if (line) entries.push(line);
        }
      if (name !== undefined)
        for (const tx of ids) {
          const cur = st.tx.get(tx);
          if ((cur?.category ?? null) === name && !cur?.conflict) continue;
          if (name === null && !cur?.category) continue;
          entries.push({ type: 'categorize', tx, category: name, prev: cur?.by ?? null });
        }
      if (comment !== undefined)
        for (const tx of ids) {
          const own = st.virtual.get(tx);
          if (own?.comment?.trim()) {
            // Its own line still holds one: it moves to the transaction's own Kommentar (merge.ts), in this step.
            if (!entries.some((x) => x.type === 'virtual' && x.vid === tx)) {
              const { id: _i, device: _d, seq: _s, ts: _t, action: _a, v: _v, ...rest } = own;
              entries.push({ ...rest, comment: '' });
            }
            entries.push({ type: 'comment', tx, comment });
          } else if ((st.comments.get(tx) ?? '') !== comment) entries.push({ type: 'comment', tx, comment });
        }
      entries.push(...followUpEdits(st, ids, e.followUp));
      if (e.vorgang && name) entries.push(...this.newVorgang(name));
      if (e.checked !== undefined) {
        const after = f.preview(entries);
        const eff = effectiveOf(after);
        const cat = (tx: string) => eff.get(tx)?.category ?? null;
        entries.push(...checkLines(ids, e.checked, (tx) => checkStateOf(after.checks.get(tx), cat(tx), after.followUps.has(tx)), cat));
      }
      this.editing = null;
      this.selection = null;
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /** "Überspringen": hides transactions from "Kategorisieren" until the app is closed. Not stored, not a step. */
  skip(ids: Iterable<string>): void {
    this.skipped = new Set([...this.skipped, ...ids]);
    this.selection = null;
  }

  /** "Nie gruppieren": the word or value is never used for a group again (one step). */
  async ignoreGroup(column: string, value: string): Promise<void> {
    await this.guard(async () => {
      await this.folder!.record([{ type: 'groupIgnore', column, value }]);
      await this.saved();
    });
  }

  /** "Gruppieren nach": the columns groups come from (one step). */
  async setGroupColumns(columns: GroupColumn[]): Promise<void> {
    await this.guard(async () => {
      await this.folder!.record([{ type: 'groupColumns', columns }]);
      await this.saved();
    });
  }

  /** Einstellungen → "Neue Regel": proposals with or without the Umsatztyp (one step). */
  async setRuleUmsatztyp(on: boolean): Promise<void> {
    await this.guard(async () => {
      await this.folder!.record([{ type: 'ruleSettings', umsatztyp: on }]);
      await this.saved();
    });
  }

  /** Einstellungen → "Neue Regel": from how many transactions "Regel möglich" proposes a rule; null: the default (one step). */
  async setSuggestMin(n: number | null): Promise<void> {
    if (n === this.groupSettings.suggestMin) return;
    await this.guard(async () => {
      await this.folder!.record([{ type: 'ruleSettings', umsatztyp: this.groupSettings.ruleUmsatztyp, suggestMin: n }]);
      await this.saved();
    });
  }

  /** "Nie gruppieren" (its screen under Einstellungen): takes these criteria back into grouping, one step; ends the selection. */
  async unignoreGroups(keys: Iterable<string>): Promise<void> {
    await this.guard(async () => {
      const entries: NewEntry[] = [];
      for (const k of keys) {
        const g = this.groupIgnored.get(k);
        if (g) entries.push({ type: 'groupIgnore', column: g.column, value: g.value, deleted: true });
      }
      if (!entries.length) return;
      await this.folder!.record(entries);
      this.selection = null;
      await this.saved();
    });
  }

  /** Opens the rule editor for a new rule with this condition; it counts only once saved. */
  newRule(when: string, name = '', ids?: string[]): void {
    this.ruleDraft = { when, category: '', ...(name ? { comment: name } : {}), ...(ids ? { ids } : {}) };
    this.editingRule = '';
  }

  /**
   * A new rule from chosen transactions ("Regel" in the bar, "Neue Regel" in its list): the editor starts with everything they share (Python: examples → suggested condition).
   * From a group, its Kriterium is the suggested Name (Vincent, 2026-12-07). From the list "Regel" (endSelection false)
   * the selection stays, so the list is still there afterwards.
   */
  newRuleFrom(ids: string[], fallback = '', name = '', endSelection = true): void {
    const when = this.conditionFrom(ids) ?? fallback;
    if (endSelection) this.selection = null;
    this.newRule(when, name, ids);
  }

  /** The condition a new rule from these transactions would start with (everything they share), or null if they share nothing. */
  conditionFrom(ids: Iterable<string>): string | null {
    const set = new Set(ids);
    // Also the whole ones a rule splits, marked in a rule's previews.
    const txs = [...this.transactions, ...this.wholes.filter((t) => this.ruleParts.has(t.id))].filter((t) => set.has(t.id));
    return suggestCondition(txs, this.folder?.state.exclusions ?? [], this.groupSettings);
  }

  /** A tap in selection mode: in or out of the selection. Taking the last one out ends the mode (Material; Vincent, 2026-12-07). */
  toggleSelected(id: string): void {
    const next = new Set(this.selection ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selection = next.size ? next : null;
  }

  /**
   * Imports consumer price index values from a Bundesbank CSV picked by the user.
   * Only months that are new or changed are stored; nothing new is no step.
   */
  async importCpi(file: File): Promise<void> {
    await this.guard(async () => {
      let values: Map<string, number>;
      try {
        values = parseCpiCsv(new TextDecoder().decode(await file.arrayBuffer()));
      } catch (e) {
        if (e instanceof CpiFormatError) return void (this.errors = [...this.errors, `${file.name}: ${e.message}`]);
        throw e;
      }
      const changed: Record<string, number> = {};
      for (const [m, v] of values) if (this.cpi.get(m) !== v) changed[m] = v;
      if (!Object.keys(changed).length) return;
      await this.folder!.record([{ type: 'cpi', name: file.name, values: changed }]);
      await this.saved();
    });
  }

  /** Reads the Python app's state files and plans the migration. Writes nothing. */
  async readMigration(files: File[]): Promise<void> {
    await this.guard(async () => {
      const f = this.folder;
      if (!f || !files.length) return;
      const picked = await Promise.all(files.map(async (x) => ({ name: x.name, bytes: new Uint8Array(await x.arrayBuffer()) })));
      this.pendingMigration = await planMigration(picked, f.state);
    });
  }

  /** "Übernehmen": writes the migration as one undoable step. Only without differences. */
  async finishMigration(): Promise<void> {
    const m = this.pendingMigration;
    if (!m || m.differences.length) return;
    await this.guard(async () => {
      await this.folder!.record(m.entries);
      this.pendingMigration = null;
      await this.saved();
    });
  }

  /**
   * The closed Vorgang these categories of a rule would newly lead into, or null (Vincent, 2026-12-08). A rule that led
   * there when it was closed stays (Vincent, 2026-12-26), so `rules` (the one edited, the ones merged into it) keep
   * the categories they have.
   */
  newlyClosed(categories: readonly (string | null | undefined)[], rules: readonly string[]): string | null {
    const had = new Set(this.rules.filter((r) => rules.includes(r.entry.rule)).flatMap((r) => ruleCategories(r.entry).map(categoryKey)));
    for (const c of categories) {
      const level = c && !had.has(categoryKey(c)) ? this.archivedLevel(c) : null;
      if (level) return level;
    }
    return null;
  }

  /**
   * Saves the rule from the editor (rule "" = new). Saving without a change is no step. A new rule goes at the end,
   * or before the rule `before` (Vincent, 2026-12-08: so it decides what that rule decided); the rules from there on
   * move down in the same step. Its Nachverfolgen goes to every transaction it starts to categorize, now and later
   * (DataFolder.write, rules/followup.ts). `selected`: the "Nachverfolgen der Ausgewählten" of a new rule made from
   * transactions (Vincent, 2026-12-09), for those only and in the same step, like the field in "Manuell". `vorgaenge`:
   * the categories made with "Neuer Vorgang", the rule's own and its parts'.
   */
  async saveRule(r: { rule: string; when: string; category: string; comment: string; note: string; followUp: string; split?: RuleSplitPart[]; before?: string | null; merged?: string[]; vorgaenge?: string[]; selected?: { ids: string[]; followUp: string | undefined } }): Promise<void> {
    // No rule is newly led into a closed Vorgang; the editor says so before.
    if (this.newlyClosed([r.category, ...(r.split ?? []).map((p) => p.category)], [r.rule, ...(r.merged ?? [])])) return;
    await this.guard(async () => {
      const f = this.folder!;
      const category = r.category ? canonicalCategory(r.category, this.knownCategories) : '';
      const cur = f.state.rules.find((x) => x.rule === r.rule);
      this.closeRuleEditor();
      const followUp = r.followUp.trim();
      // Every part keeps its own number; a new one gets one no part had (stable part ids, Vincent 2026-12-20).
      const split = numberParts((r.split ?? []).map((p) => (p.category ? { ...p, category: canonicalCategory(p.category, this.knownCategories) } : p)), cur?.split);
      const same = cur && cur.when === r.when && cur.category === category && cur.comment === r.comment && (cur.note ?? '') === r.note && (cur.followUp ?? '') === followUp && JSON.stringify(cur.split ?? []) === JSON.stringify(split);
      // "Zusammenführen" (Vincent, 2026-12-09): the other rules go in the same step, so "Rückgängig" brings all back.
      const merged = f.state.rules.filter((x) => x.rule !== r.rule && r.merged?.includes(x.rule)).map((x): NewEntry => ruleLine(x, { deleted: true }));
      const selected = r.selected ? followUpEdits(f.state, r.selected.ids, r.selected.followUp) : [];
      if (same && !merged.length && !selected.length) return;
      const rule = cur ? cur.rule : `r_${f.device}_${f.ownSeq + 1}`;
      const at = cur || !r.before ? -1 : f.state.rules.findIndex((x) => x.rule === r.before);
      const moved: NewEntry[] = [];
      let pos: number;
      if (cur) pos = cur.pos;
      else if (at < 0) pos = f.state.rules.reduce((m, x) => Math.max(m, x.pos + 1), 0);
      else {
        // The new rule takes the place of `before`; that one and the rules after it move down as far as needed.
        pos = f.state.rules[at]!.pos;
        let next = pos + 1;
        for (const x of f.state.rules.slice(at)) {
          if (x.pos >= next) break;
          moved.push(ruleLine(x, { pos: next }));
          next++;
        }
      }
      const line: NewEntry[] = same ? [] : [{ type: 'rule', rule, when: r.when, category, comment: r.comment, ...(r.note ? { note: r.note } : {}), ...(followUp ? { followUp } : {}), ...(split.length ? { split } : {}), pos }];
      // "Neuer Vorgang" (a category the rule or one of its parts makes new): it becomes an open Vorgang in the same step.
      const vorgang = same ? [] : [...new Set((r.vorgaenge ?? []).map((c) => canonicalCategory(c, this.knownCategories)))].flatMap((c) => this.newVorgang(c));
      await f.record([...line, ...moved, ...merged, ...vorgang, ...selected]);
      await this.saved();
    });
  }

  /** Adds or changes a follow-up note (one step). */
  async setFollowUp(tx: string, note: string, due: string | null): Promise<void> {
    await this.guard(async () => {
      const st = this.folder!.state;
      const clean = note.trim();
      if (!clean) return;
      if (st.followUps.get(tx) === clean && (st.followUpDue.get(tx) ?? null) === due) return;
      await this.folder!.record([{ type: 'followup', tx, note: clean, due }]);
      await this.saved();
    });
  }

  /**
   * "+ Umbuchung" (Vincent, 2026-12-26): "Aufteilen" for a new one, from Start or from a category's screen. That gives
   * its category to the first part, or, for a level that can't be chosen itself, the level "Kategorie wählen" opens at.
   */
  newTransfer(from: { category?: string; level?: string[] } = {}): void {
    this.splitting = { tx: '', ...from };
  }

  /** "Aufteilen" for the one marked transaction: a part opens the split of the one it belongs to. */
  openSplit(id: string): void {
    const t = this.transactions.find((x) => x.id === id);
    if (t) this.splitting = { tx: t.part?.of ?? t.id };
  }

  /**
   * "Speichern" in "Aufteilen" (Vincent, 2026-12-20): the parts in their order, each with its amount and, where the
   * window changed them, its manual category (null: none; vorgang: a new open Vorgang) and Kommentar ("" takes it away),
   * as one step. A part without an id is new and gets one never used before; a part left out ends with the split line.
   * The amounts must add up to the transaction's (the window refuses otherwise). With tx "" it makes a new Umbuchung
   * first: a virtual transaction of 0 €, which only ever comes with its parts. Closes it and ends the selection.
   */
  async saveSplit(tx: string, parts: SplitInput[], virtual?: VirtualEdit): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const st = f.state;
      const seq = f.ownSeq + 1;
      const made = tx ? null : { type: 'virtual' as const, vid: `v_${f.device}_${seq}`, cells: virtualCells(virtual?.date ?? '', 0, '', virtual?.purpose ?? ''), comment: '' };
      if (made && !virtual?.date) return;
      tx ||= made!.vid;
      const whole = made ? { amountCents: 0 } : wholesOf({ ...st, splits: new Map() }).find((t) => t.id === tx);
      // A virtual one's own fields come in the same step (Vincent, 2026-12-20: a part behaves like any transaction, so
      // they stand in "Aufteilung bearbeiten"); the parts then add up to its new amount.
      const total = whole && 'id' in whole && virtual && st.virtual.has(tx) ? virtualTotal(whole, virtual) : whole?.amountCents;
      if (!whole || parts.length < 2 || parts.some((p) => !p.cents) || parts.reduce((a, p) => a + p.cents, 0) !== total) return;
      const withIds = parts.map((p, i) => ({ ...p, id: p.id ?? `s_${f.device}_${seq}_${i + 1}` }));
      const entries: NewEntry[] = made ? [made] : [];
      const own = virtual && st.virtual.has(tx) ? virtualLine(st, tx, virtual) : null;
      if (own) entries.push(own);
      // A rule's split with the same parts stays the rule's: no split line, only what was set on the parts.
      const now = st.splits.get(tx) ?? this.ruleParts.get(tx)?.slice().sort((x, y) => x.part!.n - y.part!.n).map((t) => ({ id: t.id, cents: t.amountCents }));
      const lines = withIds.map((p) => ({ id: p.id, cents: p.cents }));
      if (JSON.stringify(now ?? null) !== JSON.stringify(lines)) entries.push({ type: 'split', tx, parts: lines });
      for (const p of withIds) {
        if (p.category !== undefined) {
          const name = p.category === null ? null : canonicalCategory(p.category, this.knownCategories) || null;
          const cur = st.tx.get(p.id);
          if ((cur?.category ?? null) !== name || cur?.conflict) entries.push({ type: 'categorize', tx: p.id, category: name, prev: cur?.by ?? null });
          if (p.vorgang && name) entries.push(...this.newVorgang(name));
        }
        const comment = p.comment?.trim();
        if (comment !== undefined && (st.comments.get(p.id) ?? '') !== comment) entries.push({ type: 'comment', tx: p.id, comment });
      }
      this.splitting = null;
      this.selection = null;
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /**
   * "Löschen" in "Aufteilen": ends the split; the transaction lists again as one (one step). An Umbuchung goes with all
   * its parts, since it never stands alone (Vincent, 2026-12-26).
   */
  async deleteSplit(tx: string): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      this.splitting = null;
      this.selection = null;
      const entries: NewEntry[] = f.state.splits.has(tx) ? [{ type: 'split', tx, parts: null }] : [];
      const v = f.state.virtual.get(tx);
      if (v && virtualTransactions([v])[0]?.amountCents === 0) entries.push(deletedLine(v));
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /** Deletes transactions entered by hand (statement bookings can't be deleted). */
  async deleteVirtual(ids: Set<string>): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const entries: NewEntry[] = [];
      for (const id of ids) {
        const v = f.state.virtual.get(id);
        if (v) entries.push(deletedLine(v));
      }
      // "Löschen" in "Bearbeiten" when only virtual ones are marked: closes it and ends the selection.
      this.editing = null;
      this.selection = null;
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /** The filters of a list (see listFilters). */
  filtersOf(list: string): TableView['filters'] {
    return list === MAIN_LIST ? this.tableView.filters : (this.listFilters[list] ?? {});
  }

  /** Sets or removes (null) a column filter of a list. */
  setListFilter(list: string, key: ColumnKey, f: Filter | null): void {
    if (list === MAIN_LIST) return this.setTableView(setFilter(this.tableView, key, f));
    this.listFilters = { ...this.listFilters, [list]: setFilter({ ...this.tableView, filters: this.filtersOf(list) }, key, f).filters };
  }

  /** Sorts every rule table; the mode "Reihenfolge" shows the rules' own order, so sorting ends it. */
  setRuleSort(sort: RuleSort): void {
    this.ruleSort = sort;
    if (sort.length && this.sorting === 'rules') this.sorting = null;
  }

  /** A list's sorting and filters for the screens every list shares, transactions or rules (listtable.ts). */
  listTable(l: TableList): ListTable {
    if (l.rules) {
      return listTable({
        fields: RULE_FIELDS,
        rows: l.rules,
        ctx: this.rowContext,
        filters: () => this.ruleFilters[l.list] ?? {},
        setFilter: (key, f) => (this.ruleFilters = { ...this.ruleFilters, [l.list]: withFilter<RuleKey>(this.ruleFilters[l.list] ?? {}, key as RuleKey, f) }),
        active: () => activeRuleFilters(this.ruleFilters[l.list] ?? {}),
        sort: () => this.ruleSort,
        setSort: (sort) => this.setRuleSort(sort as RuleSort),
        cycle: (key, add) => this.setRuleSort(nextRuleSort(this.ruleSort, key as RuleKey, add)),
        natural: 'Reihenfolge der Regeln',
        date: (r) => r.created,
      });
    }
    return listTable({
      fields: COLUMNS,
      rows: l.rows,
      ctx: this.rowContext,
      filters: () => this.filtersOf(l.list),
      setFilter: (key, f) => this.setListFilter(l.list, key as ColumnKey, f),
      active: () => activeFilters(this.tableView, this.filtersOf(l.list)),
      sort: () => this.tableView.sort,
      setSort: (sort) => this.setTableView({ ...this.tableView, sort: sort as SortLevel[] }),
      cycle: (key, add) => {
        const choices = sortChoices(COLUMN.get(key as ColumnKey)!);
        const level = this.tableView.sort.find((s) => s.key === key);
        const i = level ? choices.findIndex((c) => c.desc === level.desc && c.abs === !!level.abs) : -1;
        this.setTableView(sortBy(this.tableView, key as ColumnKey, choices[(i + 1) % choices.length]!, add));
      },
      date: (t) => t.date,
    });
  }

  /** What "Filtern nach …" on a field would filter by; null where there is nothing (an empty text, amount or date). */
  menuFilter(m: NonNullable<App['fieldMenu']>): Filter | null {
    if (m.list.rules) {
      const row = m.list.rules.find((r) => r.id === m.tx);
      const def = RULE_FIELD.get(m.key as RuleKey);
      return row && def ? fieldFilter(def, row, null) : null;
    }
    const t = this.transactions.find((x) => x.id === m.tx);
    const def = COLUMN.get(m.key as ColumnKey);
    return t && def ? fieldFilter(def, t, this.rowContext, m.sources) : null;
  }

  /**
   * "Filtern nach …" (Vincent, 2026-12-17): replaces the column's filter in that list with the field's value and opens the
   * filter, which applies at once like every filter; from the details they close, so the list shows behind it.
   */
  /** Opens the menu of a field, unless it is empty and there is nothing to filter by (an empty text, amount or date). */
  openFieldMenu(m: NonNullable<App['fieldMenu']>): void {
    this.fieldMenu = this.menuFilter(m) ? m : null;
  }

  filterFrom(m: NonNullable<App['fieldMenu']>): void {
    const f = this.menuFilter(m);
    this.fieldMenu = null;
    if (!f) return;
    this.listTable(m.list).setFilter(m.key, f);
    if (m.fromDetails) this.picking = null;
    this.filtering = { ...m.list, key: m.key };
  }

  /** Sets a list's search (see listSearch). */
  setListSearch(list: string, query: string): void {
    this.listSearch = { ...this.listSearch, [list]: query };
  }

  /** Removes every filter of a list. */
  clearListFilters(list: string): void {
    if (list === MAIN_LIST) this.setTableView({ ...this.tableView, filters: {} });
    else this.listFilters = { ...this.listFilters, [list]: {} };
  }

  /** Changes the table layout: shown at once, written to the data folder after a short pause. Not a step for "Rückgängig". */
  setTableView(v: TableView): void {
    this.tableView = v;
    if (this.viewTimer) clearTimeout(this.viewTimer);
    this.viewTimer = setTimeout(() => void this.flushView(), 800);
  }

  /** How every date shows and is typed (Einstellungen, dates.svelte.ts); a view like the table layout, no step for "Rückgängig". */
  setYearFirst(on: boolean): void {
    if (on === dates.yearFirst) return;
    const before = this.ruleNames;
    const conditions = this.rules.map((r) => whenLabel(r.entry.when));
    dates.yearFirst = on;
    this.ruleNames = this.namesOfRules();
    // A rule without a Name goes by its condition, and a date in it now reads differently: the filters of the column
    // "Regel" that name it follow, or they would find nothing.
    const now = new Map([...before].map(([id, name]) => [name, this.ruleNames.get(id) ?? name]));
    const renamed = (filters: TableView['filters']): TableView['filters'] =>
      filters.rule?.kind === 'choice' ? { ...filters, rule: { ...filters.rule, values: filters.rule.values.map((v) => now.get(v) ?? v) } } : filters;
    this.listFilters = Object.fromEntries(Object.entries(this.listFilters).map(([list, f]) => [list, renamed(f)]));
    // The same for conditions ticked in a rule table's filter "Bedingung".
    const reads = new Map(this.rules.map((r, i) => [conditions[i]!, whenLabel(r.entry.when)]));
    this.ruleFilters = Object.fromEntries(
      Object.entries(this.ruleFilters).map(([list, f]) => [list, f.when?.kind === 'text' && f.when.values ? { ...f, when: { ...f.when, values: f.when.values.map((v) => reads.get(v) ?? v) } } : f]),
    );
    const { yearFirst: _, ...rest } = this.tableView;
    this.setTableView({ ...rest, filters: renamed(rest.filters), ...(on ? { yearFirst: true } : {}) });
  }

  /** Each rule's Name, or its condition when it has none. */
  private namesOfRules(): Map<string, string> {
    return new Map(this.rules.map((r) => [r.entry.rule, r.entry.comment || whenLabel(r.entry.when)]));
  }

  /** Writes a changed table layout now (also when the page is hidden). */
  async flushView(): Promise<void> {
    if (this.viewTimer) clearTimeout(this.viewTimer);
    this.viewTimer = null;
    const f = this.folder;
    const json = JSON.stringify(this.tableView);
    if (!f || json === this.writtenView) return;
    this.writtenView = json;
    try {
      if (await f.catchUp()) this.sync();
      await f.record([{ type: 'view', table: this.tableView }], { undoable: false });
    } catch (e) {
      this.writtenView = '';
      this.fail(e);
    }
  }

  closeRuleEditor(): void {
    this.editingRule = null;
    this.editingChip = false;
    this.ruleSplitting = false;
    this.ruleDraft = null;
    this.mergeDraft = null;
  }

  /** What "Bereinigen" looks at: every transaction, manual categories, rules, notes and the categories now. */
  cleanupInput(): CleanupInput {
    const st = this.folder?.state;
    return { transactions: this.transactions, manual: st?.tx ?? new Map(), rules: this.rules, notes: { comments: st?.comments, followUps: st?.followUps }, effective: this.effective };
  }

  /** "Bereinigen" for rules (Vincent, 2026-12-09): what the checks find now (rules/cleanup.ts). */
  cleanups(): Finding[] {
    return findCleanups(this.cleanupInput());
  }

  /**
   * "Zusammenführen" (Vincent, 2026-12-09): the editor opens on the first of these rules in their order, with a box
   * for the ways to merge them; saving keeps that one with the chosen condition and deletes the others, in one step.
   */
  mergeRules(ids: Iterable<string>): void {
    const set = new Set(ids);
    const list = this.rules.filter((r) => set.has(r.entry.rule)).map((r) => r.entry.rule);
    if (list.length < 2) return;
    this.mergeDraft = list;
    this.editingRule = list[0]!;
  }

  /** Deletes rules in one step. From Regeln it ends the selection of rules; from the list "Regeln" of selected transactions, that selection stays. */
  async deleteRules(ids: Set<string>, endSelection = true): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const entries = this.ruleDeleteEntries(ids);
      if (endSelection) this.selection = null;
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /** The lines that delete these rules. */
  private ruleDeleteEntries(ids: Set<string>): NewEntry[] {
    return (this.folder?.state.rules ?? [])
      .filter((r) => ids.has(r.rule))
      .map((x) => ruleLine(x, { deleted: true }));
  }

  /** "Bereinigen", "Manuell wie Regel" (Vincent, 2026-12-09): manual categorizations a rule already gives the same category. */
  coveredManual(): Covered[] {
    const st = this.folder?.state;
    if (!st) return [];
    return manualCovered(this.transactions, st.tx, this.rules, { comments: st.comments, followUps: st.followUps });
  }

  /**
   * "Regel möglich" in Bereinigen (Vincent, 2026-12-10): rules proposed from manual categorizations no rule decides
   * (suggest.ts); none into a closed Vorgang.
   */
  ruleSuggestions(): RuleSuggestion[] {
    const st = this.folder?.state;
    if (!st) return [];
    return suggestRules({
      // No rule decides a part (Vincent, 2026-12-20), so none is proposed from parts.
      transactions: this.transactions.filter((t) => !t.part),
      manual: st.tx,
      rules: this.rules,
      effective: this.effective,
      exclusions: st.exclusions,
      followUps: st.followUps,
      closed: (c) => !!this.archivedLevel(c),
      min: st.groupSettings.suggestMin ?? DEFAULT_SUGGEST_MIN,
    });
  }

  /** The Name a proposal's rule gets: the one a new rule from its transactions would get. */
  suggestionName(s: RuleSuggestion): string {
    const ids = new Set(s.matches);
    return ruleNameSuggestion(s.when, this.transactions.filter((t) => ids.has(t.id))) ?? '';
  }

  /** The editor for a proposal, filled in; it counts only once saved, and goes back to Bereinigen. */
  openSuggestion(s: RuleSuggestion): void {
    this.ruleDraft = { when: s.when, category: s.category, comment: this.suggestionName(s) };
    this.editingRule = '';
  }

  /**
   * "Übernehmen" in Bereinigen: the proposals become rules at the end, in this order, each with its suggested Name, as
   * one step for "Rückgängig". The manual categorizations stay; they show under "Manuell wie Regel" next.
   */
  async adoptSuggestions(list: RuleSuggestion[]): Promise<void> {
    if (!list.length) return;
    await this.guard(async () => {
      const f = this.folder!;
      let pos = f.state.rules.reduce((m, x) => Math.max(m, x.pos + 1), 0);
      const entries: NewEntry[] = list
        .filter((s) => !this.archivedLevel(s.category))
        .map((s, i) => ({ type: 'rule' as const, rule: `r_${f.device}_${f.ownSeq + 1 + i}`, when: s.when, category: canonicalCategory(s.category, this.knownCategories), comment: this.suggestionName(s), pos: pos++ }));
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /** "Nie vorschlagen": these proposals' fragments are never proposed again (also not in a new rule's condition), one step. */
  async neverSuggest(list: RuleSuggestion[]): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const seen = new Set<string>();
      const entries: NewEntry[] = [];
      for (const s of list) {
        const key = exclusionKey(s.field, s.value);
        if (seen.has(key) || f.state.exclusions.has(key)) continue;
        seen.add(key);
        entries.push({ type: 'exclusion', field: s.field, value: s.value.trim() });
      }
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /** "Nie vorschlagen" (its screen under Einstellungen): these fragments may be proposed again, one step; ends the selection. */
  async deleteExclusions(keys: Iterable<string>): Promise<void> {
    await this.guard(async () => {
      const entries: NewEntry[] = [];
      for (const key of keys) {
        if (!this.exclusions.has(key)) continue;
        const i = key.indexOf('\u001f');
        entries.push({ type: 'exclusion', field: key.slice(0, i), value: key.slice(i + 1), deleted: true });
      }
      if (!entries.length) return;
      await this.folder!.record(entries);
      this.selection = null;
      await this.saved();
    });
  }

  /**
   * "Löschen" in Bereinigen: the marked rules and the manual categories of the marked transactions, as one step for
   * "Rückgängig". Follow-ups stay as they are (Vincent, 2026-12-09); a rule that takes over adds its own as always.
   */
  async cleanUp(rules: Set<string>, txs: Set<string>): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const entries = this.ruleDeleteEntries(rules);
      for (const tx of txs) {
        const cur = f.state.tx.get(tx);
        if (cur?.category) entries.push({ type: 'categorize', tx, category: null, prev: cur.by ?? null });
      }
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /**
   * What "Kategorie löschen" takes away: the transactions categorized by hand and the rules giving the category or one
   * of its sub-categories (only: the category itself, for "Ohne Unterkategorie").
   */
  categoryUse(path: string, only = false): { manual: string[]; rules: string[] } {
    const inside = (c: string | null | undefined) => !!c && (c === path || (!only && c.startsWith(path + CATEGORY_SEP)));
    return {
      manual: [...this.categories].filter(([, t]) => inside(t.category)).map(([tx]) => tx),
      rules: this.rules.filter((r) => ruleCategories(r.entry).some(inside)).map((r) => r.entry.rule),
    };
  }

  /**
   * "Kategorie löschen" (Vincent, 2026-12-08, his choice "Zuordnungen entfernen"): the manual categorizations go, the
   * rules giving it are deleted and its Kategorie-Notiz is cleared, all in one undoable step. The transactions are
   * uncategorized again, unless another rule applies.
   */
  async deleteCategory(path: string, only = false): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const use = this.categoryUse(path, only);
      const rules = new Set(use.rules);
      const entries: NewEntry[] = [
        ...use.manual.map((tx): NewEntry => ({ type: 'categorize', tx, category: null, prev: f.state.tx.get(tx)?.by ?? null })),
        ...f.state.rules.filter((r) => rules.has(r.rule)).map((x): NewEntry => ruleLine(x, { deleted: true })),
        ...[...f.state.categoryNotes.keys()].filter((c) => c === path || (!only && c.startsWith(path + CATEGORY_SEP))).map((category): NewEntry => ({ type: 'categoryNote', category, note: '' })),
        // A category made again under the same name later is no Vorgang.
        ...(only ? [] : this.vorgaengeInside(path).map(({ category }): NewEntry => ({ type: 'categoryVorgang', category, state: null }))),
      ];
      this.closeStat();
      this.selection = null;
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /** The Vorgänge at or below path, as their lines wrote them. */
  private vorgaengeInside(path: string): Vorgang[] {
    const key = categoryKey(path);
    return [...this.vorgaenge].filter(([k]) => k === key || k.startsWith(key + CATEGORY_SEP)).map(([, v]) => v);
  }

  /**
   * The Vorgänge above and below a category, in the spelling the tree shows (vorgang.ts nestedWith): they keep it from
   * becoming one (Vincent, 2026-12-26).
   */
  nestedVorgaenge(path: string): { above: string[]; below: string[] } {
    const { above, below } = nestedWith(path, this.vorgaenge);
    const spelled = (c: string) => this.existingCategory(c) ?? c;
    return { above: above.map(spelled), below: below.map(spelled) };
  }

  /**
   * Why no Vorgang at or below path may go to where to puts it, or null: there it would lie in another Vorgang, or
   * another one in it (Vincent, 2026-12-26). Ones nested among themselves from before may move along.
   */
  private nestingProblem(path: string, moved: (c: string) => string | null): string | null {
    const inside = this.vorgaengeInside(path);
    const rest = new Map([...this.vorgaenge].filter(([, v]) => !inside.includes(v)));
    for (const { category } of inside) {
      const next = moved(category);
      if (!next?.includes(CATEGORY_SEP)) continue;
      const above = nestedWith(next, rest).above[0];
      if (above) return `${noVorgangIn(above)}${categoryKey(category) === categoryKey(path) ? '' : `: „${category.split(CATEGORY_SEP).at(-1)}“ ist einer`}.`;
    }
    return null;
  }

  /**
   * Why a category can't be a Vorgang (or stop being one), or null: only a sub-category, not while it is closed, and
   * none in another one or around one (Vincent, 2026-12-26). One that is nested from before can still stop being one.
   */
  vorgangProblem(path: string): string | null {
    if (!path.includes(CATEGORY_SEP)) return 'Nur eine Unterkategorie kann ein Vorgang sein.';
    const closed = this.archivedLevel(path);
    if (closed) return closed === path ? 'Erst „Abgeschlossen“ ausschalten.' : `Abgeschlossen mit „${closed.split(CATEGORY_SEP).at(-1)}“.`;
    if (!this.vorgangState(path)) {
      const { above, below } = this.nestedVorgaenge(path);
      if (above.length) return `${noVorgangIn(above[0]!)}.`;
      if (below.length) return 'Kein Vorgang möglich, solange darunter einer liegt.';
    }
    return null;
  }

  /**
   * Why a category can't be closed, or null (Vincent, 2026-12-08): only a Vorgang, and only once every Vorgang below it
   * is closed ("damit man nicht aus Versehen etwas archiviert, was nicht archiviert sein soll"; its other sub-categories
   * are parts of it and close with it). Rules leading to it or below never block and stay (Vincent, 2026-12-26): a new
   * transaction one of them puts there with an import opens it again (reopen.ts).
   */
  closeProblem(path: string): string | null {
    if (this.vorgangState(path) !== 'open') return 'Nur ein offener Vorgang lässt sich abschließen.';
    if (this.closeBlockers(path).length) return 'Abschließen geht erst, wenn alle Vorgänge darunter abgeschlossen sind.';
    return null;
  }

  /**
   * The open Vorgänge below one that keep it from closing, by name, so its screen can say it at the switch and lead
   * there (Vincent, 2026-12-08: "Abschließen ist ausgegraut. Warum?"). One without bookings, there only through a rule,
   * has nothing to complete and doesn't block (Vincent, 2026-12-26).
   */
  closeBlockers(path: string): string[] {
    const open = this.vorgaengeInside(path).filter((v) => !v.closed && categoryKey(v.category) !== categoryKey(path));
    if (!open.length) return [];
    const booked = [...new Set([...this.effective.values()].map((e) => categoryKey(e.category)))];
    return open.filter(({ category }) => booked.some((k) => within(k, categoryKey(category)))).map((v) => v.category);
  }

  /**
   * Opens another category's screen from this one (a Vorgang below that blocks closing); its back arrow, the back
   * gesture and Escape return here (App-Präferenzen: back leads where one came from).
   */
  openStatFrom(path: string): void {
    if (this.statOpen) this.statBack = [...this.statBack, this.statOpen];
    this.statOpen = path;
  }

  /** Closes a category's screen: back to the one it was opened from, else to the tree. */
  closeStat(): void {
    this.statOpen = this.statBack.at(-1) ?? null;
    this.statBack = this.statBack.slice(0, -1);
  }

  /**
   * The line that makes a category chosen with "Neuer Vorgang" an open Vorgang, saved with it in one step (Vincent,
   * 2026-12-09: a Vorgang below "Falsches Konto › Nats" straight from "Manuell"); none when it is one already or can't be.
   */
  newVorgang(category: string): NewEntry[] {
    if (this.vorgangState(category) || this.vorgangProblem(category)) return [];
    return [{ type: 'categoryVorgang', category, state: 'open' }];
  }

  /**
   * Marks a sub-category as a Vorgang ('open', switch "Vorgang"), closes it ('closed', switch "Abgeschlossen" on), opens
   * it again ("Abgeschlossen" off, 'open') or takes the mark away (null), as one step for "Rückgängig" (Vincent,
   * 2026-12-08). Closing leaves its screen (back to the one it was opened from): closed, it leaves the tree unless
   * "Vorgänge" shows the closed ones.
   */
  async setVorgang(path: string, state: 'open' | 'closed' | null): Promise<void> {
    const now = this.vorgangState(path);
    if (state === now) return;
    if (state === 'closed' ? this.closeProblem(path) : now !== 'closed' && this.vorgangProblem(path)) return;
    if (state === null && now === 'closed') return;
    await this.guard(async () => {
      const f = this.folder!;
      if (state === 'closed') {
        this.closeStat();
        this.selection = null;
      }
      await f.record([{ type: 'categoryVorgang', category: this.vorgaenge.get(categoryKey(path))?.category ?? path, state }]);
      await this.saved();
    });
  }

  /**
   * Why a category can't get this Name, or null. A Name is one level (no "›" or ">"; "·" and "." are fine since 2026-12-16) and not the Name of another
   * category on the same level; only its spelling may change ("Bve" → "BVE"). It may start with a digit ("2026 Urlaub"):
   * categories have no numbers to type since 2026-12-11.
   */
  renameProblem(path: string, name: string): string | null {
    const clean = normalizeName(name);
    if (!clean) return 'Name fehlt.';
    if (/[›>]/.test(clean)) return 'Nur der Name dieser Ebene, ohne „›“ und „>“.';
    return this.takenProblem(path, joinCategory(parentOf(path), clean));
  }

  /** "„X“ gibt es schon." when another category has this path (a new spelling of the same one is fine). */
  private takenProblem(path: string, next: string): string | null {
    if (categoryKey(next) !== categoryKey(path) && [...this.categoryNumbers.keys()].some((c) => categoryKey(c) === categoryKey(next))) return `„${next}“ gibt es schon.`;
    return null;
  }

  /**
   * Why a category can't go below parent ('' = the top level), or null: not into itself, not onto a taken name, and no
   * Vorgang into another one.
   */
  moveProblem(path: string, parent: string): string | null {
    if (parent === path || parent.startsWith(path + CATEGORY_SEP)) return 'Eine Kategorie kann nicht unter sich selbst liegen.';
    const next = joinCategory(parent, path.split(CATEGORY_SEP).at(-1)!);
    const nested = parent === parentOf(path) ? null : this.nestingProblem(path, (c) => next + c.slice(path.length));
    return nested ?? this.takenProblem(path, next);
  }

  /**
   * The lines that give a category a new path (Vincent, 2026-12-08: names keep case and spaces; categories can be renamed
   * and moved). Everything that names it or a sub-category moves along: manual categorizations (with their Kommentar),
   * rules, notes, checks and marks as a Vorgang. A category exists only through its uses, so nothing else is stored.
   */
  private relocation(path: string, next: string): NewEntry[] {
    const f = this.folder!;
    const inside = (c: string | null | undefined) => !!c && (c === path || c.startsWith(path + CATEGORY_SEP));
    const moved = (c: string): string => next + c.slice(path.length);
    const entries: NewEntry[] = [];
    if (next !== path) {
      for (const [tx, t] of f.state.tx) {
        if (!inside(t.category)) continue;
        const comment = f.state.comments.get(tx);
        entries.push({ type: 'categorize', tx, category: moved(t.category!), prev: t.by, ...(comment ? { comment } : {}) });
      }
      for (const x of f.state.rules) {
        if (ruleCategories(x).some(inside)) entries.push(ruleLine(mapRuleCategories(x, (c) => (inside(c) ? moved(c) : c))));
      }
      for (const [category, note] of f.state.categoryNotes) {
        if (inside(category)) entries.push({ type: 'categoryNote', category, note: '' }, { type: 'categoryNote', category: moved(category), note });
      }
      // "Geprüft" holds for the category as it was checked: it moves along, so a rename doesn't count as a change.
      entries.push(...movedChecks(f.state.checks, inside, moved));
      // A Vorgang stays one under its new path, open or closed; the old line is taken back first.
      for (const { category, closed } of this.vorgaengeInside(path)) {
        entries.push({ type: 'categoryVorgang', category, state: null });
        // Only a sub-category stays a Vorgang: one moved to the top level has nothing to count into.
        if (moved(category).includes(CATEGORY_SEP)) entries.push({ type: 'categoryVorgang', category: moved(category), state: closed ? 'closed' : 'open' });
      }
    }
    return entries;
  }

  /** Writes a relocation as one undoable step; the category's screen follows it. */
  private async relocate(path: string, next: string): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const entries = this.relocation(path, next);
      this.renamingCategory = null;
      this.movingCategory = null;
      if (!entries.length) return;
      if (this.statOpen === path) this.statOpen = next;
      await f.record(entries);
      this.charts.follow((c) => (c === path || c.startsWith(path + CATEGORY_SEP) ? next + c.slice(path.length) : c));
      await this.saved();
    });
  }

  /** "Name ändern" of a category: a new Name on its level (see relocation). */
  async renameCategory(path: string, name: string): Promise<void> {
    if (this.renameProblem(path, name)) return;
    await this.relocate(path, joinCategory(parentOf(path), normalizeName(name)));
  }

  /**
   * "Verschieben" of a category (Vincent, 2026-12-08: rebuilding the category tree): below another parent ('' = the
   * top level), with its sub-categories. It keeps its Name (see relocation).
   */
  async moveCategory(path: string, parent: string): Promise<void> {
    if (this.moveProblem(path, parent) || parent === parentOf(path)) return;
    await this.relocate(path, joinCategory(parent, path.split(CATEGORY_SEP).at(-1)!));
  }

  /** A category or level as the numbers spell it, found by key; null if there is none. */
  existingCategory(path: string): string | null {
    const key = categoryKey(path);
    for (const c of this.categoryNumbers.keys()) if (categoryKey(c) === key) return c;
    return null;
  }

  /** Where every category at or below path goes when it is merged into target (see catmerge.ts), by any spelling. */
  private mergeMap(path: string, target: string): { to: (c: string) => string; into: (c: string) => boolean; plan: ReturnType<typeof mergePlan> } {
    const plan = mergePlan(this.categoryNumbers, path, target);
    const byKey = new Map([...plan.paths].map(([c, next]) => [categoryKey(c), next]));
    const into = new Set([...plan.into].map(categoryKey));
    return {
      plan,
      to: (c) => plan.paths.get(c) ?? byKey.get(categoryKey(c)) ?? target + c.slice(path.length),
      into: (c) => into.has(categoryKey(c)),
    };
  }

  /**
   * Why a category can't be merged into target, or null: target exists and lies outside it, and no Vorgang
   * would then lie in another one (as with "Verschieben"). Rules go along, into a closed Vorgang too.
   */
  mergeProblem(path: string, target: string): string | null {
    const key = categoryKey(path);
    const t = categoryKey(target);
    if (t === key || t.startsWith(key + CATEGORY_SEP)) return 'Nicht mit sich selbst oder einer eigenen Unterkategorie.';
    const into = this.existingCategory(target);
    if (!into) return `„${target}“ gibt es nicht.`;
    const { to, into: ends } = this.mergeMap(path, into);
    return this.nestingProblem(path, (c) => (ends(c) ? null : to(c)));
  }

  /**
   * The lines of "Zusammenführen" (Vincent, 2026-12-08): everything that names the category or a sub-category goes to
   * where it goes (catmerge.ts): manual categorizations (with their Kommentar), rules (their place in the order stays),
   * and notes (one that meets a note there goes below it). A Vorgang that comes
   * new stays one, open or closed; one that goes into a category that is there already ends there, as that one keeps
   * what it is. Afterwards nothing names the category, so it is gone. Only existing line types (format 3 stays).
   */
  private mergeEntries(path: string, target: string): NewEntry[] {
    const f = this.folder!;
    const { to, into } = this.mergeMap(path, target);
    const entries: NewEntry[] = [];
    for (const [tx, t] of f.state.tx) {
      if (!within(t.category, path)) continue;
      const comment = f.state.comments.get(tx);
      entries.push({ type: 'categorize', tx, category: to(t.category!), prev: t.by, ...(comment ? { comment } : {}) });
    }
    for (const x of f.state.rules) {
      if (ruleCategories(x).some((c) => within(c, path))) entries.push(ruleLine(mapRuleCategories(x, (c) => (within(c, path) ? to(c) : c))));
    }
    const notes = new Map<string, string>();
    for (const [category, note] of f.state.categoryNotes) {
      if (!within(category, path)) continue;
      entries.push({ type: 'categoryNote', category, note: '' });
      const next = to(category);
      const had = notes.get(next) ?? f.state.categoryNotes.get(next);
      notes.set(next, had && had !== note ? `${had}\n${note}` : note);
    }
    for (const [category, note] of notes) entries.push({ type: 'categoryNote', category, note });
    entries.push(...movedChecks(f.state.checks, (c) => within(c, path), to));
    for (const { category, closed } of this.vorgaengeInside(path)) {
      entries.push({ type: 'categoryVorgang', category, state: null });
      if (!into(category) && to(category).includes(CATEGORY_SEP)) entries.push({ type: 'categoryVorgang', category: to(category), state: closed ? 'closed' : 'open' });
    }
    return entries;
  }

  /** What "Zusammenführen" does to the sub-categories: each one's path afterwards and whether it goes into one that is there. */
  mergedSubcategories(path: string, target: string): { from: string; to: string; into: boolean }[] {
    const into = this.existingCategory(target);
    if (!into || this.mergeProblem(path, target)) return [];
    const { plan } = this.mergeMap(path, into);
    return [...plan.paths].filter(([c]) => c !== path).map(([from, to]) => ({ from, to, into: plan.into.has(from) }));
  }

  /**
   * "Zusammenführen" of a category (Vincent, 2026-12-08: "Geschenke" into "Mischwaren"): everything of it and its
   * sub-categories goes into target, as one step for "Rückgängig" (see mergeEntries). The category's screen follows
   * it to target, unless that one is closed and not shown.
   */
  async mergeCategory(path: string, target: string): Promise<void> {
    if (this.mergeProblem(path, target)) return;
    const into = this.existingCategory(target)!;
    await this.guard(async () => {
      const entries = this.mergeEntries(path, into);
      const { to } = this.mergeMap(path, into);
      this.mergingCategory = null;
      await this.folder!.record(entries);
      this.charts.follow((c) => (c === path || c.startsWith(path + CATEGORY_SEP) ? to(c) : c));
      if (this.statOpen === path) {
        if (this.archivedLevel(into)) this.closeStat();
        else this.statOpen = into;
      }
      await this.saved();
    });
  }

  /**
   * Why a category can't be dropped below parent in Kategorien, or null: as with "Verschieben" (not into itself, not onto a
   * Name the level has). On its own level it has no other place (Vincent, 2026-12-29: always sorted by Name).
   */
  dropProblem(path: string, parent: string): string | null {
    return parent === parentOf(path) ? 'Kategorien stehen immer alphabetisch. Ziehen ändert nur die Oberkategorie.' : this.moveProblem(path, parent);
  }

  /**
   * Moves rules as one block before or after another one (Vincent, 2026-12-08: the grip in Regeln, dragged or with
   * the arrow keys). The first match decides, so this changes what they decide. One step; only the rules whose place
   * changed get a new line.
   */
  async moveRulesTo(ids: ReadonlySet<string>, target: string, where: Where): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const list = moveTo(f.state.rules, (r) => r.rule, ids, target, where);
      const entries = list.map((r, pos) => ({ r, pos })).filter(({ r, pos }) => r.pos !== pos).map(({ r, pos }) => ruleLine(r, { pos: pos }));
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  /**
   * The transactions a condition matches, ignoring other rules and manual choices (as "Betroffene Umsätze" counts them):
   * whole ones, as rules match them, also in a rule's previews (Vincent, 2026-12-20: the originals, not the parts).
   */
  conditionMatches(node: Node): Transaction[] {
    const st = this.folder?.state;
    return this.wholes.filter((t) => evaluate(node, { row: t.row, comment: st?.comments.get(t.id), followUp: st?.followUps.get(t.id) ?? null }));
  }

  /** A transaction by its id: as the lists show it, else the whole one a rule splits (a rule's previews list those). */
  txById(id: string): Transaction | undefined {
    return this.transactions.find((t) => t.id === id) ?? (this.ruleParts.has(id) ? this.wholes.find((t) => t.id === id) : undefined);
  }

  /** The Name "Namen vorschlagen" gives a rule, or null without one (rules/chips.ts ruleNameSuggestion). */
  suggestRuleName(r: CompiledRule): string | null {
    return r.node ? ruleNameSuggestion(r.entry.when, this.conditionMatches(r.node)) : null;
  }

  /**
   * "Namen vorschlagen" for the selected rules (Vincent, 2026-12-08: "für Regeln ohne Namen"): each one without a
   * Name gets its suggestion, in one step; rules with a Name, and those without a suggestion, stay as they are. Ends
   * the selection.
   */
  async nameRules(ids: ReadonlySet<string>): Promise<void> {
    await this.guard(async () => {
      const f = this.folder!;
      const entries: NewEntry[] = [];
      for (const r of this.rules) {
        if (!ids.has(r.entry.rule) || r.entry.comment.trim()) continue;
        const name = this.suggestRuleName(r);
        const cur = f.state.rules.find((x) => x.rule === r.entry.rule);
        if (name && cur) entries.push(ruleLine({ ...cur, comment: name }));
      }
      this.selection = null;
      if (!entries.length) return;
      await f.record(entries);
      await this.saved();
    });
  }

  cancelMigration(): void {
    this.pendingMigration = null;
  }

  cancelImport(): void {
    this.pendingImport = null;
  }

  private async commit(p: ImportPreview, choices: (string | null)[]): Promise<void> {
    const plan = resolveOpen(p.plan, p.open, choices);
    const nothing = !plan.rows.length && !plan.relinked.length && !plan.booked.length;
    let reopened: Reopened[] = [];
    if (!nothing) {
      reopened = await this.folder!.import(plan);
      await this.saved();
    }
    this.lastImport = {
      name: plan.name,
      added: plan.rows.length,
      known: p.known,
      relinked: plan.relinked.length,
      missing: p.missing.filter((t) => !plan.relinked.some((r) => r.id === t.id)).length,
      duplicateFile: false,
      reopened,
    };
  }

  private async guard(run: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      // The step builds on what another window of the app saved meanwhile, instead of writing over it.
      if (await this.folder?.catchUp()) this.sync();
      await run();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
    }
  }

  private fail(e: unknown): void {
    const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    this.errors = [...this.errors, `Fehler: ${msg}`];
    if (this.phase === 'loading') this.phase = this.handle ? 'permission' : 'pick';
  }

  dismissError(i: number): void {
    this.errors = this.errors.filter((_, j) => j !== i);
  }
}


