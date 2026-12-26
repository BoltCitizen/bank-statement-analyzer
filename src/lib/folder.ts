import type { FileStore } from './store/types';
import { mergeLogs, parseLog, type LogProblem, type State } from './log/merge';
import { lastNumbers, newCategoryNumbers, numberRepairs } from './categorynumbers';
import { changesCategories, checkRepairs } from './checked';
import { changeRepairs } from './repairs';
import { LOG_FORMAT, type ImportEntry, type LogEntry, type NewEntry } from './log/types';
import { NEWER_FORMAT } from './log/format';
import { reopenEntries, reopenedBy, type Reopened } from './reopen';
import { ruleFollowUps, sameCategories } from './rules/followup';

export const LOG_DIR = 'log';

/** File names that Cryptomator, pCloud or the OS create when two versions of a file collide. */
const CONFLICT_COPY = /(\(\d+\)|conflict|konflikt|kopie|copy)/i;

export function isConflictCopy(name: string): boolean {
  return CONFLICT_COPY.test(name.replace(/\.jsonl$/i, ''));
}

/** Device ids are file names: lower case a–z, 0–9 and "-". */
export function deviceIdFor(name: string): string {
  const id = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return id || 'geraet';
}

const OWN_READ_ATTEMPTS = 6;
const OWN_READ_RETRY_MS = 1000;
export const NEWER_WRITE = 'Im Datenordner sind Daten einer neueren App-Version. Bitte die App aktualisieren, bis dahin speichert sie nichts.';
export const OWN_STALE = 'Die eigene Log-Datei ist noch nicht aktuell. Bitte in ein paar Sekunden neu öffnen.';

export const OTHER_WINDOW = 'Ein anderes Fenster hat gerade gespeichert. Bitte noch einmal versuchen.';
export const OTHER_DEVICE = 'Ein anderes Fenster läuft als anderes Gerät. Bitte neu laden.';

/**
 * What the app's windows in this browser share. All of them write the same log as a whole file from memory, so a window
 * that hasn't seen another one's lines would write over them: each write happens alone and only on the newest lines.
 */
export interface Windows {
  /** Runs with no other window reading or writing the log. */
  alone<T>(run: () => Promise<T>): Promise<T>;
  /** The device this browser is now, and the highest seq any of its windows wrote. */
  last(): Promise<{ device: string | undefined; seq: number }>;
  wrote(seq: number): Promise<void>;
}

export interface FolderProblem {
  message: string;
}

export interface LoadResult {
  state: State;
  /** Broken log lines and sync conflict copies. Shown as errors; nothing is merged from conflict copies. */
  problems: FolderProblem[];
  ownSeq: number;
}

/** The data folder as one device sees it. This device writes only log/<device>.jsonl. */
export class DataFolder {
  private seq = 0;
  private entries: LogEntry[][] = [];
  private own: LogEntry[] = [];
  state: State = mergeLogs([]);
  problems: FolderProblem[] = [];
  /** Some log has lines of a newer format: nothing is written until the app is updated, so they are never lost. */
  newer = false;
  /** Actions of this session, newest last, that "Rückgängig" can take back. */
  private undoStack: string[] = [];
  /** The app's other windows, once this one is set up (App.use); null: none can write this log. */
  windows: Windows | null = null;

  constructor(
    readonly store: FileStore,
    readonly device: string,
    private readonly now: () => Date = () => new Date(),
    private readonly wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Highest seq in this device's log as far as this session knows. */
  get ownSeq(): number {
    return this.seq;
  }

  get logPath(): string {
    return `${LOG_DIR}/${this.device}.jsonl`;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  /** Lists all device ids that have a log, without conflict copies. */
  static async devices(store: FileStore): Promise<string[]> {
    return (await store.list(LOG_DIR))
      .filter((e) => e.kind === 'file' && e.name.endsWith('.jsonl') && !isConflictCopy(e.name))
      .map((e) => e.name.slice(0, -'.jsonl'.length));
  }

  /**
   * Reads all logs. expectSeq is the highest seq this device is known to have
   * written (remembered in the browser): a re-read of its own log that is
   * behind it is stale, so it is read again for a few seconds and then refused,
   * because writing on top of a stale copy would lose entries.
   */
  async load(opts: { expectSeq?: number } = {}): Promise<LoadResult> {
    const problems: FolderProblem[] = [];
    const logs: LogEntry[][] = [];
    let own: LogEntry[] = [];
    let newer = false;
    for (const e of await this.store.list(LOG_DIR)) {
      if (e.kind !== 'file' || !e.name.endsWith('.jsonl')) continue;
      if (isConflictCopy(e.name)) {
        problems.push({ message: `Konfliktkopie gefunden: ${LOG_DIR}/${e.name}. Sie wird nicht übernommen.` });
        continue;
      }
      const isOwn = e.name === `${this.device}.jsonl`;
      const parsed = isOwn
        ? await this.readOwn(Math.max(opts.expectSeq ?? 0, this.seq))
        : parseLog(`${LOG_DIR}/${e.name}`, (await this.store.read(`${LOG_DIR}/${e.name}`)) ?? '');
      problems.push(...parsed.problems.map(describe));
      if (parsed.newer) {
        newer = true;
        problems.push({ message: NEWER_FORMAT(`${LOG_DIR}/${e.name}`, parsed.newer) });
      }
      logs.push(parsed.entries);
      if (isOwn) own = parsed.entries;
    }
    if (!own.length && (opts.expectSeq ?? 0) > this.seq) {
      throw new Error(OWN_STALE);
    }
    // Our own log: what we wrote this session beats a re-read, which may be stale.
    const fileSeq = own.reduce((m, x) => Math.max(m, x.seq), 0);
    const memSeq = this.own.reduce((m, x) => Math.max(m, x.seq), 0);
    if (memSeq > fileSeq) {
      const i = logs.indexOf(own);
      if (i >= 0) logs[i] = this.own;
      else logs.push(this.own);
      own = this.own;
    }
    this.newer = newer;
    this.entries = logs;
    this.own = own;
    this.seq = own.reduce((m, e) => Math.max(m, e.seq), 0);
    this.state = mergeLogs(this.entries);
    this.problems = problems;
    return { state: this.state, problems, ownSeq: this.seq };
  }

  private async readOwn(expect: number): Promise<{ entries: LogEntry[]; problems: LogProblem[]; newer: number }> {
    for (let attempt = 1; ; attempt++) {
      const parsed = parseLog(this.logPath, (await this.store.read(this.logPath)) ?? '');
      const seq = parsed.entries.reduce((m, x) => Math.max(m, x.seq), 0);
      // What this session wrote itself is known in memory; only a gap before that matters.
      if (seq >= expect || this.seq >= expect) return parsed;
      if (attempt >= OWN_READ_ATTEMPTS) throw new Error(OWN_STALE);
      await this.wait(OWN_READ_RETRY_MS);
    }
  }

  /** Writes one user action (one or more entries) to this device's log. */
  private build(newEntries: NewEntry[]): { written: LogEntry[]; seq: number; action: string } {
    // Never earlier than anything this device has seen, so a change made after
    // seeing another device's change also sorts after it, even with a clock behind.
    const latest = this.entries.flat().reduce((m, e) => Math.max(m, Date.parse(e.ts)), 0);
    const ts = new Date(Math.max(this.now().getTime(), latest + 1)).toISOString();
    const action = `${this.device}:${this.seq + 1}`;
    let seq = this.seq;
    const written: LogEntry[] = newEntries.map((n) => {
      seq += 1;
      return { ...n, id: `${this.device}:${seq}`, device: this.device, seq, ts, action, v: LOG_FORMAT } as LogEntry;
    });
    return { written, seq, action };
  }

  /** The state as it would be after these entries, without writing anything. */
  preview(newEntries: NewEntry[]): State {
    return this.merged(this.build(newEntries).written);
  }

  /** The state of every log with these lines added to this device's own. */
  private merged(written: LogEntry[]): State {
    const others = this.entries.filter((l) => l !== this.own);
    return mergeLogs([...others, [...this.own, ...written]]);
  }

  /** Writes run one after another, so two writes never build on the same seq. */
  private queue: Promise<unknown> = Promise.resolve();

  record(newEntries: NewEntry[], opts: { undoable?: boolean } = {}): Promise<string> {
    return this.next(async () => {
      if (await this.behind()) throw new Error(OTHER_WINDOW);
      const action = await this.write(newEntries, opts);
      await this.windows?.wrote(this.seq);
      return action;
    });
  }

  /**
   * Takes over what another window of this browser wrote meanwhile; true when there was something. Called before a
   * step is worked out, so it builds on the newest state and never writes over the other window's lines.
   */
  catchUp(): Promise<boolean> {
    return this.next(async () => {
      const seq = await this.behind();
      if (!seq) return false;
      await this.load({ expectSeq: seq });
      return true;
    });
  }

  private next<T>(step: () => Promise<T>): Promise<T> {
    const run = this.queue.then(() => (this.windows ? this.windows.alone(step) : step()));
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** The seq another window wrote that this one hasn't seen, or 0. */
  private async behind(): Promise<number> {
    if (!this.windows) return 0;
    const { device, seq } = await this.windows.last();
    if (device !== this.device) throw new Error(OTHER_DEVICE);
    return seq > this.seq ? seq : 0;
  }

  private async write(newEntries: NewEntry[], opts: { undoable?: boolean }): Promise<string> {
    if (this.newer) throw new Error(NEWER_WRITE);
    const undoable = opts.undoable !== false;
    // A rule's Nachverfolgen comes with the step that makes the rule categorize a transaction (rules/followup.ts).
    const notes = undoable ? ruleFollowUps(this.state, () => this.preview(newEntries), newEntries) : [];
    // "Geprüft" stays gone once its category changed (Vincent, 2026-12-12): a step that can change a category takes back
    // the checks older lines left with another category first, and those it ends itself after its lines (checked.ts).
    const repairChecks = undoable && changesCategories(newEntries);
    // The numbers as the tree shows them come first, so the step's own numbers fit them (categorynumbers.ts).
    const steps = [...(undoable ? numberRepairs(this.state) : []), ...(repairChecks ? checkRepairs(this.state) : []), ...newEntries];
    // A category the step starts to use gets its fixed number with it (Vincent, 2026-12-08, categorynumbers.ts).
    const lines = [...steps, ...newCategoryNumbers(this.state, steps), ...notes];
    let { written, seq, action } = this.build(lastNumbers(lines));
    let state = this.merged(written);
    // A category the step leaves without uses is gone: the numbers after it on its level close up, in the same step;
    // and every check whose category the step changed goes with it.
    // What a step takes out of the lists takes along what was set on it, and a checked transaction it changes loses its
    // check (repairs.ts, Vincent 2026-12-20).
    const closing = [...(undoable ? numberRepairs(state) : []), ...(repairChecks ? [...checkRepairs(state), ...changeRepairs(this.state, state)] : [])];
    if (closing.length) {
      ({ written, seq, action } = this.build(lastNumbers([...lines, ...closing])));
      const before = state;
      state = this.merged(written);
      // Number and check lines change no category, so the categories just worked out still hold.
      if (!changesCategories(closing)) sameCategories(before, state);
    }
    // A step that changes no category ("Geprüft" taps, notes, numbers) keeps the categories of the state before.
    if (!changesCategories([...lines, ...closing])) sameCategories(this.state, state);
    const next = [...this.own, ...written];
    // Whole file from memory: no append, no read-back of our own file.
    await this.store.write(this.logPath, next.map((e) => JSON.stringify(e) + '\n').join(''));
    this.seq = seq;
    const i = this.entries.indexOf(this.own);
    this.own = next;
    if (i >= 0) this.entries[i] = this.own;
    else this.entries.push(this.own);
    this.state = state;
    if (opts.undoable !== false) this.undoStack.push(action);
    return action;
  }

  /** Sets up this device: writes its name as the first entry of its log. */
  async register(name: string): Promise<void> {
    await this.record([{ type: 'device', name }], { undoable: false });
  }

  /** "Rückgängig": takes back the newest action of this session. */
  async undo(): Promise<string | null> {
    // Steps still being written ("Geprüft" taps are written one after another, without waiting) come first.
    await this.queue;
    const action = this.undoStack.pop();
    if (!action) return null;
    await this.record([{ type: 'undo', undoes: action }], { undoable: false });
    return action;
  }

  /**
   * Writes a planned import (see importer.ts) as one undoable action. Closed Vorgänge that rules put its new
   * transactions into open again in the same step (reopen.ts); they are returned, so the app can say so.
   */
  async import(plan: Omit<ImportEntry, 'id' | 'device' | 'seq' | 'ts' | 'action'>): Promise<Reopened[]> {
    const closed = [...this.state.vorgaenge.values()].some((v) => v.closed);
    const reopened = closed ? reopenedBy(this.preview([plan]), new Set(plan.rows.map((r) => r.id))) : [];
    await this.record([plan, ...reopenEntries(reopened)]);
    return reopened;
  }

  /** Adds or changes a rule (when must already be canonical). */
  async setRule(r: { rule: string; when: string; category: string; comment: string; pos: number; deleted?: boolean }): Promise<void> {
    await this.record([{ type: 'rule', ...r }]);
  }

  /** Manual categorization; null clears it. */
  async categorize(tx: string, category: string | null): Promise<void> {
    const prev = this.state.tx.get(tx)?.by ?? null;
    await this.record([{ type: 'categorize', tx, category, prev }]);
  }
}

function describe(p: LogProblem): FolderProblem {
  return { message: `${p.file}, Zeile ${p.line}: nicht lesbar (${p.message}).` };
}
