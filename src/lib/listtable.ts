import type { OrderContext } from './catsearch';
import {
  choiceCounts,
  choiceValues,
  noteValues,
  textValues,
  withLevel,
  withoutOwn,
  type AnySortLevel,
  type FieldDef,
  type Filter,
  type Kind,
  type NoteSource,
} from './table';

/** A column as the shared screens name it. */
export interface Head {
  key: string;
  label: string;
  kind: Kind;
  always?: boolean;
  /** Its filter lists notes with their sources (Kommentar of the transactions). */
  isNote: boolean;
}

/** One column's values to choose from in its filter: only of the rows the other filters leave (Vincent, 2026-12-18: "wie in Excel"). */
export interface ColumnValues {
  texts(): { text: string; n: number }[];
  notes(sources: NoteSource[]): { text: string; n: number; sources: NoteSource[] }[];
  choices(): string[];
  counts(): Map<string, number>;
  /** The first and the newest date, for "Erster/Letzter verfügbarer Tag" in the calendar. */
  dates(): { first?: string; last?: string };
}

/**
 * A list's sorting and filters, whatever its rows are (transactions or rules; Vincent, 2026-12-29: rules sort and filter
 * like the transactions): what the column heads, their screen, the filter chips, "Aktive Filter" and "Tabelle" work with,
 * so there is one of each for both kinds of list. Made by `app.listTable`.
 */
export interface ListTable {
  heads: Head[];
  head(key: string): Head;
  filters(): Partial<Record<string, Filter>>;
  setFilter(key: string, f: Filter | null): void;
  active(): { def: Head; filter: Filter }[];
  sort(): AnySortLevel[];
  setSort(sort: AnySortLevel[]): void;
  /** A click on a head: the column's next way of sorting; `add` (Shift) as a further level. */
  cycle(key: string, add: boolean): void;
  /** The order without any sorting, where that is a choice of its own (the rules' order). */
  natural?: string;
  values(key: string): ColumnValues;
}

interface Source<T, C> {
  fields: FieldDef<T, C>[];
  rows: T[];
  ctx: C;
  filters(): Partial<Record<string, Filter>>;
  setFilter(key: string, f: Filter | null): void;
  active(): { def: FieldDef<T, C>; filter: Filter }[];
  sort(): AnySortLevel[];
  setSort(sort: AnySortLevel[]): void;
  cycle(key: string, add: boolean): void;
  natural?: string;
  date(row: T): string;
}

const headOf = <T, C>(f: FieldDef<T, C>): Head => ({ key: f.key, label: f.label, kind: f.kind, always: f.always, isNote: !!f.notes });

export function listTable<T, C extends OrderContext | null>(s: Source<T, C>): ListTable {
  const heads = s.fields.map(headOf);
  return {
    heads,
    head: (key) => heads.find((h) => h.key === key)!,
    filters: s.filters,
    setFilter: s.setFilter,
    active: () => s.active().map((a) => ({ def: headOf(a.def), filter: a.filter })),
    sort: s.sort,
    setSort: s.setSort,
    cycle: s.cycle,
    natural: s.natural,
    values(key) {
      const def = s.fields.find((f) => f.key === key)!;
      const pool = withoutOwn(s.rows, s.active(), s.ctx, key);
      return {
        texts: () => textValues(def, pool, s.ctx),
        notes: (sources) => noteValues(pool, (t) => def.notes?.(t, s.ctx) ?? [], sources),
        choices: () => choiceValues(def, pool, s.ctx),
        counts: () => choiceCounts(def, pool, s.ctx),
        dates: () => {
          const all = s.rows.map(s.date).filter(Boolean).sort();
          return { first: all[0], last: all.at(-1) };
        },
      };
    },
  };
}

/** One level as the only one: "Sortieren" on a column's screen. */
export const only = (key: string, c: { desc: boolean; abs: boolean }): AnySortLevel[] => withLevel<AnySortLevel>([], c.abs ? { key, desc: c.desc, abs: true } : { key, desc: c.desc }, false);
