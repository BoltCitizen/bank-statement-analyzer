import { describe, expect, it } from 'vitest';
import type { Transaction } from '../../src/lib/transactions';
import { mergeLogs } from '../../src/lib/log/merge';
import type { LogEntry } from '../../src/lib/log/types';
import {
  isActive,
  DEFAULT_VIEW,
  applyView,
  sortBy,
  sortChoices,
  sortsBy,
  gridTemplate,
  setWidth,
  freezeWidths,
  resetWidths,
  widthsOf,
  filterLabel,
  COLUMN,
  choiceCounts,
  choiceValues,
  noteParts,
  notePasses,
  fitWidths,
  isAutoWidth,
  setAutoWidth,
  FIT_FLOOR,
  noteValues,
  otherFiltersPass,
  textValues,
  passes,
  moveColumn,
  normalizeView,
  setFilter,
  placeColumns,
  toggleColumn,
  type RowContext,
  type TableView,
} from '../../src/lib/table';

function tx(id: string, date: string, cents: number, payee: string, category = ''): Transaction & { cat: string } {
  const row = { Buchungsdatum: '', Wertstellung: '', Status: 'Gebucht', 'Zahlungspflichtige*r': '', 'Zahlungsempfänger*in': payee, Verwendungszweck: `Zweck ${id}`, Umsatztyp: '', IBAN: '', 'Betrag (€)': '', 'Gläubiger-ID': '', Mandatsreferenz: '', Kundenreferenz: '' };
  return { id, keys: [], uids: [], files: [], row, date, amountCents: cents, payer: cents > 0 ? payee : '', payee: cents < 0 ? payee : '', purpose: `Zweck ${id}`, pending: false, cat: category } as Transaction & { cat: string };
}
const ctx: RowContext = { category: (t) => (t as Transaction & { cat: string }).cat, rule: () => '', comment: () => '', notes: () => [], checked: (t) => (t.id === 'a' ? 'Ja' : 'Nein') };
const ids = (list: Transaction[]) => list.map((t) => t.id);

const rows = [
  tx('a', '2026-05-01', -1000, 'Zeta', 'Ausgaben › Wohnen'),
  tx('b', '2026-05-01', 5000, 'Alpha', 'Einnahmen'),
  tx('c', '2026-05-03', -200, 'Beta', 'Ausgaben › Essen'),
  tx('d', '2026-04-20', -300, 'Alpha'),
];

describe('sorting', () => {
  it('sorts newest first, then largest amount, by default', () => {
    expect(ids(applyView(rows, DEFAULT_VIEW, ctx))).toEqual(['c', 'b', 'a', 'd']);
  });

  it('sorts by several columns: date, then name', () => {
    const view: TableView = { ...DEFAULT_VIEW, sort: [{ key: 'date', desc: false }, { key: 'party', desc: false }] };
    expect(ids(applyView(rows, view, ctx))).toEqual(['d', 'b', 'a', 'c']);
  });

  it("a header menu's choice sorts by that column only; with Shift it adds a level or changes its own", () => {
    const asc = { desc: false, abs: false };
    const desc = { desc: true, abs: false };
    let v = sortBy(DEFAULT_VIEW, 'party', asc);
    expect(v.sort).toEqual([{ key: 'party', desc: false }]);
    v = sortBy(v, 'date', desc, true);
    expect(v.sort).toEqual([{ key: 'party', desc: false }, { key: 'date', desc: true }]);
    v = sortBy(v, 'date', asc, true);
    expect(v.sort).toEqual([{ key: 'party', desc: false }, { key: 'date', desc: false }]); // in its place
    expect(sortsBy(v, 'date', asc)).toBe(true);
    expect(sortsBy(v, 'date', desc)).toBe(false);
    v = sortBy(v, 'amount', desc, true);
    expect(sortBy(v, 'purpose', asc, true)).toBe(v); // three levels at most
    expect(sortBy(v, 'date', desc).sort).toEqual([{ key: 'date', desc: true }]);
  });

  it('only the amount has the absolute choices', () => {
    expect(sortChoices(COLUMN.get('date')!).map((c) => c.label)).toEqual(['Aufsteigend sortieren', 'Absteigend sortieren']);
    const amount = sortChoices(COLUMN.get('amount')!);
    expect(amount.map((c) => c.short)).toEqual(['Aufsteigend', 'Absteigend', 'Absolut aufsteigend', 'Absolut absteigend']);
    const v = sortBy(DEFAULT_VIEW, 'amount', amount[3]!);
    expect(v.sort).toEqual([{ key: 'amount', desc: true, abs: true }]);
    expect(sortsBy(v, 'amount', amount[1]!)).toBe(false);
    expect(sortsBy(v, 'amount', amount[3]!)).toBe(true);
  });

  it('sorts the amount by its absolute value', () => {
    const v: TableView = { ...DEFAULT_VIEW, sort: [{ key: 'amount', desc: true, abs: true }] };
    expect(ids(applyView(rows, v, ctx))).toEqual(['b', 'a', 'd', 'c']);
    expect(normalizeView(v).sort).toEqual([{ key: 'amount', desc: true, abs: true }]);
  });

  it('puts empty values last in both directions', () => {
    const asc = applyView(rows, { ...DEFAULT_VIEW, sort: [{ key: 'category', desc: false }] }, ctx);
    const desc = applyView(rows, { ...DEFAULT_VIEW, sort: [{ key: 'category', desc: true }] }, ctx);
    expect(ids(asc).at(-1)).toBe('d');
    expect(ids(desc).at(-1)).toBe('d');
  });
});

describe('filters', () => {
  it('"Normal" compares the amount with its sign (Vincent, 2026-12-16)', () => {
    const v = setFilter(DEFAULT_VIEW, 'amount', { kind: 'amount', abs: false, min: 1, max: null });
    expect(ids(applyView(rows, v, ctx))).toEqual(['b']);
    expect(filterLabel(COLUMN.get('amount')!, v.filters.amount!).replace(/\s/g, ' ')).toBe('Betrag: ab 0,01 €');
    const neg = setFilter(DEFAULT_VIEW, 'amount', { kind: 'amount', abs: false, min: null, max: -1 });
    expect(ids(applyView(rows, neg, ctx))).not.toContain('b');
  });

  it('"Absolut" compares the amount without its sign', () => {
    const v = setFilter(DEFAULT_VIEW, 'amount', { kind: 'amount', abs: true, min: 250, max: 1000 });
    expect(ids(applyView(rows, v, ctx)).sort()).toEqual(['a', 'd']);
    expect(filterLabel(COLUMN.get('amount')!, v.filters.amount!).replace(/\s/g, ' ')).toBe('Betrag: absolut, ab 2,50 €, bis 10,00 €');
  });

  it('reads amount filters written with "sign" before 2026-12-16 as the same filter', () => {
    const read = (f: object) => normalizeView({ ...DEFAULT_VIEW, filters: { amount: { kind: 'amount', ...f } as never } }).filters.amount;
    expect(read({ sign: 'all', min: 250, max: 1000 })).toEqual({ kind: 'amount', abs: true, min: 250, max: 1000 });
    expect(read({ sign: 'pos', min: null, max: null })).toEqual({ kind: 'amount', abs: false, min: 1, max: null });
    expect(read({ sign: 'pos', min: 250, max: 1000 })).toEqual({ kind: 'amount', abs: false, min: 250, max: 1000 });
    expect(read({ sign: 'neg', min: null, max: null })).toEqual({ kind: 'amount', abs: false, min: null, max: -1 });
    expect(read({ sign: 'neg', min: 250, max: 1000 })).toEqual({ kind: 'amount', abs: false, min: -1000, max: -250 });
    for (const f of [{ sign: 'pos', min: null, max: null }, { sign: 'neg', min: 250, max: 1000 }, { sign: 'all', min: 250, max: 1000 }]) {
      const old = (t: (typeof rows)[number]) => {
        const n = t.amountCents;
        if (f.sign === 'pos' && !(n > 0)) return false;
        if (f.sign === 'neg' && !(n < 0)) return false;
        return (f.min === null || Math.abs(n) >= f.min) && (f.max === null || Math.abs(n) <= f.max);
      };
      const v = { ...DEFAULT_VIEW, filters: { amount: read(f)! } };
      expect(ids(applyView(rows, v, ctx)).sort()).toEqual(ids(rows.filter(old)).sort());
    }
  });

  it('a category matches its sub-categories; "Ohne" adds uncategorized', () => {
    let v = setFilter(DEFAULT_VIEW, 'category', { kind: 'choice', values: ['Ausgaben'], none: false });
    expect(ids(applyView(rows, v, ctx)).sort()).toEqual(['a', 'c']);
    v = setFilter(DEFAULT_VIEW, 'category', { kind: 'choice', values: ['Einnahmen'], none: true });
    expect(ids(applyView(rows, v, ctx)).sort()).toEqual(['b', 'd']);
  });

  it('text filter: every word, case-insensitive; dates from–to', () => {
    let v = setFilter(DEFAULT_VIEW, 'party', { kind: 'text', text: 'alp' });
    expect(ids(applyView(rows, v, ctx)).sort()).toEqual(['b', 'd']);
    v = setFilter(v, 'date', { kind: 'date', from: '2026-05-01', to: null });
    expect(ids(applyView(rows, v, ctx))).toEqual(['b']);
  });

  it('text columns list their values with counts, most used first; ticked values keep only those (Vincent, 2026-12-18)', () => {
    const def = COLUMN.get('party')!;
    const list = [...rows, tx('e', '2026-05-04', -5, 'alpha')];
    expect(textValues(def, list, ctx)).toEqual([{ text: 'Alpha', n: 3 }, { text: 'Beta', n: 1 }, { text: 'Zeta', n: 1 }]);
    const v = setFilter(DEFAULT_VIEW, 'party', { kind: 'text', text: '', values: ['ALPHA', 'Zeta'] });
    expect(ids(applyView(list, v, ctx)).sort()).toEqual(['a', 'b', 'd', 'e']);
    const both = setFilter(DEFAULT_VIEW, 'party', { kind: 'text', text: 'z', values: ['Alpha', 'Zeta'] });
    expect(ids(applyView(list, both, ctx))).toEqual(['a']);
  });

  it('a column\'s value list holds only the rows the other filters keep, not its own (Excel, Vincent 2026-12-18)', () => {
    let v = setFilter(DEFAULT_VIEW, 'party', { kind: 'text', text: '', values: ['Alpha'] });
    v = setFilter(v, 'amount', { kind: 'amount', abs: false, min: null, max: -1 });
    expect(ids(otherFiltersPass(rows, v, ctx, v.filters, 'party')).sort()).toEqual(['a', 'c', 'd']);
    expect(ids(otherFiltersPass(rows, v, ctx, v.filters, 'amount')).sort()).toEqual(['b', 'd']);
  });

  it('choice values count the rows they keep, a category with its sub-categories', () => {
    const counts = choiceCounts(COLUMN.get('category')!, rows, ctx);
    expect(Object.fromEntries(counts)).toEqual({ Ausgaben: 2, 'Ausgaben › Wohnen': 1, 'Ausgaben › Essen': 1, Einnahmen: 1 });
  });

  it('Art: Bank, Anteil, Umbuchung (Vincent, 2026-12-26), and Virtuell and "Virtuell · Anteil" for older ones (2026-12-20; was "Virtuell" Ja/Nein, before "Herkunft")', () => {
    const part = (id: string, virtual: boolean, total = 900) => ({ ...tx(id, '2026-05-02', 450, 'Bar'), virtual, part: { of: 'x', n: 1, count: 2, total } });
    const list = [...rows, { ...tx('v', '2026-05-02', 900, 'Bar'), virtual: true }, part('p', false), part('q', true), part('u', true, 0)];
    const def = COLUMN.get('source')!;
    expect(def.label).toBe('Art');
    expect(choiceValues(def, list, ctx)).toEqual(['Anteil', 'Bank', 'Umbuchung', 'Virtuell', 'Virtuell · Anteil']);
    const only = (values: string[]) => ids(applyView(list, setFilter(DEFAULT_VIEW, 'source', { kind: 'choice', values, none: false }), ctx));
    expect(only(['Virtuell'])).toEqual(['v']);
    expect(only(['Anteil'])).toEqual(['p']);
    expect(only(['Umbuchung'])).toEqual(['u']);
    expect(only(['Virtuell · Anteil'])).toEqual(['q']);
    expect(only(['Bank'])).toHaveLength(rows.length);
  });

  it('a stored "Herkunft" or "Virtuell" filter becomes the Arten it meant', () => {
    const old = (values: string[]) => normalizeView({ ...DEFAULT_VIEW, filters: { source: { kind: 'choice', values, none: false } } }).filters.source;
    expect(old(['Ja'])).toEqual({ kind: 'choice', values: ['Virtuell', 'Virtuell · Anteil', 'Umbuchung'], none: false });
    expect(old(['Virtuell · Anteil'])).toEqual({ kind: 'choice', values: ['Virtuell · Anteil', 'Umbuchung'], none: false });
    expect(old(['Nein'])).toEqual({ kind: 'choice', values: ['Bank', 'Anteil'], none: false });
    expect(old(['Auszug'])).toEqual({ kind: 'choice', values: ['Bank', 'Anteil'], none: false });
    expect(old(['Virtuell'])).toEqual({ kind: 'choice', values: ['Virtuell'], none: false });
  });

  it('an empty filter is removed', () => {
    const v = setFilter(DEFAULT_VIEW, 'party', { kind: 'text', text: '  ' });
    expect(v.filters).toEqual({});
  });
});

describe('columns', () => {
  it('drag and drop moves a column to the place of another', () => {
    const v = moveColumn(DEFAULT_VIEW, 'amount', 'date');
    expect(v.columns.slice(0, 4).map((c) => c.key)).toEqual(['checked', 'amount', 'date', 'party']);
  });

  it('the grip in "Tabelle" puts a column before or after another; the last shown column stays', () => {
    expect(placeColumns(DEFAULT_VIEW, new Set(['amount']), 'date', 'before').columns.slice(0, 4).map((c) => c.key)).toEqual(['checked', 'amount', 'date', 'party']);
    expect(placeColumns(DEFAULT_VIEW, new Set(['date']), 'party', 'after').columns.slice(0, 4).map((c) => c.key)).toEqual(['checked', 'party', 'date', DEFAULT_VIEW.columns[3]!.key]);
    expect(placeColumns(DEFAULT_VIEW, new Set(['date']), 'date', 'after')).toBe(DEFAULT_VIEW);
    expect(placeColumns(DEFAULT_VIEW, new Set(['date']), 'party', 'before')).toBe(DEFAULT_VIEW);
    let only = DEFAULT_VIEW;
    for (const c of DEFAULT_VIEW.columns) if (c.shown && c.key !== 'date') only = toggleColumn(only, c.key);
    expect(toggleColumn(only, 'date')).toBe(only);
  });

  it('a stored view keeps its order; unknown parts fall back, new columns join hidden ("Geprüft" first and shown)', () => {
    const v = normalizeView({ columns: [{ key: 'amount', shown: true }, { key: 'nope', shown: true }], sort: [{ key: 'amount', desc: false }, { key: 'x' }], filters: { amount: { kind: 'text', text: 'x' } } });
    expect(v.columns.slice(0, 2)).toEqual([{ key: 'checked', shown: true }, { key: 'amount', shown: true }]);
    expect(v.columns.filter((c) => c.shown)).toHaveLength(2);
    expect(v.columns).toHaveLength(DEFAULT_VIEW.columns.length);
    expect(v.sort).toEqual([{ key: 'amount', desc: false }]);
    expect(v.filters).toEqual({});
    expect(normalizeView(null)).toEqual(DEFAULT_VIEW);
  });
});

describe('widths', () => {
  it('a width set by hand is fixed; null goes back to the default', () => {
    const cols = [COLUMN.get('date')!, COLUMN.get('purpose')!];
    let v = setWidth(DEFAULT_VIEW, 'purpose', 20.04);
    expect(gridTemplate(cols, v.widths).template).toBe('8rem 20rem');
    expect(setWidth(v, 'date', 1).widths.date).toBe(3); // never thinner than 3 rem
    v = setWidth(v, 'purpose', null);
    expect(gridTemplate(cols, v.widths).template).toBe('8rem minmax(10rem, 3fr)');
  });

  it('the first change fixes the other columns at their width; phone and laptop keep their own widths', () => {
    let v = freezeWidths(DEFAULT_VIEW, { date: 7.04, purpose: 30.29 });
    expect(v.widths).toEqual({ date: 7, purpose: 30.2 }); // rounded down, so the fixed columns never overflow the window
    v = setWidth(v, 'purpose', 40);
    expect(freezeWidths(v, { purpose: 12 }).widths.purpose).toBe(40); // a set width stays
    const phone = setWidth(v, 'date', 9, true);
    expect(phone.compactWidths).toEqual({ date: 9 });
    expect(widthsOf(phone)).toEqual(v.widths);
    expect(normalizeView(JSON.parse(JSON.stringify(phone))).compactWidths).toEqual({ date: 9 });
    expect(resetWidths(phone, true).compactWidths).toBeUndefined();
    expect(resetWidths(phone).widths).toEqual({});
  });
});

describe('comment column', () => {
  it('lists the notes, each with its source: its own, its rule’s (own symbol, Vincent 2026-12-17), follow-up', () => {
    expect(noteParts({ comment: 'Miete Mai', ruleComment: 'nie', followUp: 'Beleg', followUpDue: '2026-12-15' })).toEqual([
      { source: 'own', text: 'Miete Mai' },
      { source: 'rule', text: 'nie' },
      { source: 'followUp', text: 'Beleg', due: '2026-12-15' },
    ]);
    expect(noteParts({ ruleComment: 'Abo' })).toEqual([{ source: 'rule', text: 'Abo' }]);
    expect(noteParts({ comment: '  ' })).toEqual([]);
    expect(noteParts({ ruleComment: '' })).toEqual([]); // a rule without Kommentar adds nothing (its Name is in "Regel")
    expect(noteParts({})).toEqual([]);
  });

  // Vincent, 2026-12-08: only the follow-ups noted "Nuts"; a short note like "V" must not hit every text with a v.
  const nuts = [{ source: 'followUp' as const, text: 'Nuts' }];
  const v = [{ source: 'followUp' as const, text: 'V' }];
  const ruleNuts = [{ source: 'rule' as const, text: 'Nuts Abo' }, { source: 'followUp' as const, text: 'V' }];
  const base = { kind: 'text' as const, text: '' };
  it('the Kommentar filter narrows by source, ticked notes (exact) and words, only within the chosen sources', () => {
    const fu = { ...base, sources: ['followUp' as const] };
    expect(notePasses(fu, nuts)).toBe(true);
    expect(notePasses(fu, [{ source: 'own', text: 'Nuts' }])).toBe(false);
    expect(notePasses({ ...fu, values: ['nuts'] }, nuts)).toBe(true);
    expect(notePasses({ ...fu, values: ['V'] }, nuts)).toBe(false);
    expect(notePasses({ ...fu, values: ['V'] }, v)).toBe(true);
    expect(notePasses({ ...fu, text: 'nuts' }, ruleNuts)).toBe(false); // "Nuts" only in the rule's note
    expect(notePasses({ ...base, text: 'nuts' }, ruleNuts)).toBe(true); // no source chosen: all notes
    expect(notePasses({ ...base, values: ['Nuts Abo'] }, ruleNuts)).toBe(true);
    const def = COLUMN.get('comment')!;
    const t = tx('n', '2026-01-01', -100, 'X');
    expect(passes(def, fu, t, { ...ctx, notes: () => nuts })).toBe(true);
    expect(passes(def, fu, t, ctx)).toBe(false);
  });

  it('a source set to "ohne" drops every row with a note of it; the rest looks at the other sources', () => {
    const noFu = { ...base, without: ['followUp' as const] };
    expect(isActive(noFu)).toBe(true);
    expect(notePasses(noFu, [])).toBe(true);
    expect(notePasses(noFu, nuts)).toBe(false);
    expect(notePasses(noFu, [{ source: 'own', text: 'Miete' }])).toBe(true);
    const ruleNoFu = { ...noFu, sources: ['rule' as const] }; // "ohne Nachverfolgen, aber mit Regel" (Vincent, 2026-12-17)
    expect(notePasses(ruleNoFu, [{ source: 'rule', text: 'Abo' }])).toBe(true);
    expect(notePasses(ruleNoFu, ruleNuts)).toBe(false);
    expect(notePasses(ruleNoFu, [{ source: 'own', text: 'Miete' }])).toBe(false);
    expect(notePasses({ ...noFu, text: 'v' }, ruleNuts)).toBe(false);
    expect(filterLabel(COLUMN.get('comment')!, ruleNoFu)).toBe('Kommentar: Regel, ohne Nachverfolgen');
    // The evening's "Ohne" becomes "ohne" for its sources, or for all.
    const read = (f: object) => normalizeView({ ...DEFAULT_VIEW, filters: { comment: f } } as never).filters.comment;
    expect(read({ kind: 'text', text: '', none: true })).toEqual({ kind: 'text', text: '', without: ['own', 'rule', 'followUp'] });
    expect(read({ kind: 'text', text: '', sources: ['followUp'], none: true })).toEqual({ kind: 'text', text: '', without: ['followUp'] });
    expect(read({ kind: 'text', text: '', sources: ['manual', 'rule'] })).toEqual({ kind: 'text', text: '', sources: ['own', 'rule'] });
  });

  it('offers the notes of the chosen sources, most used first; the chip names sources, notes and words', () => {
    const notes = new Map([['a', nuts], ['b', nuts], ['c', ruleNuts]]);
    const c = { ...ctx, notes: (t: Transaction) => notes.get(t.id) ?? [] };
    const list = ['a', 'b', 'c'].map((id) => tx(id, '2026-01-01', -1, 'X'));
    expect(noteValues(list, c)).toEqual([{ text: 'Nuts', n: 2, sources: ['followUp'] }, { text: 'Nuts Abo', n: 1, sources: ['rule'] }, { text: 'V', n: 1, sources: ['followUp'] }]);
    expect(noteValues(list, c, ['followUp'])).toEqual([{ text: 'Nuts', n: 2, sources: ['followUp'] }, { text: 'V', n: 1, sources: ['followUp'] }]);
    // One text from several sources: one entry with every source's symbol (Vincent, 2026-12-18).
    const both = new Map<string, { source: 'own' | 'followUp'; text: string }[]>([['a', nuts], ['b', [{ source: 'own' as const, text: 'nuts' }]]]);
    expect(noteValues(list, { ...ctx, notes: (t: Transaction) => both.get(t.id) ?? [] })).toEqual([{ text: 'Nuts', n: 2, sources: ['own', 'followUp'] }]);
    expect(filterLabel(COLUMN.get('comment')!, { kind: 'text', text: 'ab', sources: ['followUp'], values: ['Nuts'] })).toBe('Kommentar: Nachverfolgen, Nuts, „ab“');
  });
});

it('the newest stored view wins in the merged log', () => {
  const base = { device: 'd', action: 'x' };
  const view = (seq: number, ts: string, key: 'date' | 'amount'): LogEntry => ({ ...base, id: `d:${seq}`, seq, ts, action: `d:${seq}`, type: 'view', table: { ...DEFAULT_VIEW, sort: [{ key, desc: true }] } });
  const st = mergeLogs([[view(1, '2026-01-01T00:00:00Z', 'date'), view(2, '2026-01-02T00:00:00Z', 'amount')]]);
  expect(st.view?.sort[0]?.key).toBe('amount');
});

it('"Regel" joins a stored view right after Kategorie, shown where Kategorie is (wide windows only)', () => {
  const cols = [
    { key: 'date' as const, shown: true },
    { key: 'category' as const, shown: true },
    { key: 'comment' as const, shown: true },
  ];
  const v = normalizeView({ columns: cols, compactColumns: cols });
  const checked = { key: 'checked', shown: true };
  expect(v.columns.slice(0, 5)).toEqual([checked, cols[0], cols[1], { key: 'rule', shown: true }, cols[2]]);
  expect(v.compactColumns!.slice(0, 5)).toEqual([checked, cols[0], cols[1], { key: 'rule', shown: false }, cols[2]]);
});

describe('An Bildschirm anpassen', () => {
  // Vincent, 2026-12-08: the shown columns fill the window, with a sensible share each.
  const cols = (['date', 'party', 'purpose', 'amount', 'comment'] as const).map((k) => COLUMN.get(k)!);
  const sum = (w: Partial<Record<string, number>>) => Object.values(w).reduce((a, b) => a! + b!, 0)!;
  it('dates and amounts get what they need; text columns share the rest, short content keeps just its need', () => {
    const r = fitWidths(cols, { date: 7, amount: 8, party: 10, purpose: 60, comment: 5 }, 60);
    expect(r.fits).toBe(true);
    expect(r.widths.date).toBe(7);
    expect(r.widths.amount).toBe(8);
    expect(r.widths.comment).toBe(5); // needs less than its share
    expect(r.widths.party).toBe(10);
    expect(sum(r.widths)).toBeLessThanOrEqual(60);
    expect(sum(r.widths)).toBeGreaterThan(59.5);
    expect(r.widths.purpose).toBeCloseTo(30, 0);
  });
  it('room left over goes to the text columns by their share', () => {
    const r = fitWidths(cols, { date: 7, amount: 8, party: 10, purpose: 10, comment: 5 }, 60);
    expect(r.widths.date).toBe(7);
    expect(sum(r.widths)).toBeGreaterThan(59.5);
    expect(r.widths.purpose! - 10).toBeGreaterThan(r.widths.party! - 10); // purpose grows 3, party 2
  });
  it('too narrow: text columns at their floor, and it says it does not fit', () => {
    const r = fitWidths(cols, { date: 7, amount: 8, party: 20, purpose: 60, comment: 30 }, 25);
    expect(r.fits).toBe(false);
    expect(r.widths.party).toBe(FIT_FLOOR);
    expect(r.widths.date).toBe(7);
  });
});


describe('"Geprüft" (Vincent, 2026-12-08)', () => {
  it('filters by Ja / Nein, together with the other filters', () => {
    const v = setFilter(DEFAULT_VIEW, 'checked', { kind: 'choice', values: ['Nein'], none: false });
    expect(ids(applyView(rows, v, ctx))).toEqual(['c', 'b', 'd']);
    const both = setFilter(v, 'amount', { kind: 'amount', abs: false, min: 1, max: null });
    expect(ids(applyView(rows, both, ctx))).toEqual(['b']);
  });

  it('is the first column, shown on the laptop and the phone', () => {
    expect(DEFAULT_VIEW.columns[0]).toEqual({ key: 'checked', shown: true });
    expect(normalizeView({ ...DEFAULT_VIEW, columns: DEFAULT_VIEW.columns.filter((c) => c.key !== 'checked') }).columns[0]).toEqual({ key: 'checked', shown: true });
  });
});

it('keeps the Datumsformat with the table layout (Vincent, 2026-12-27)', () => {
  expect(normalizeView({ ...DEFAULT_VIEW, yearFirst: true }).yearFirst).toBe(true);
  expect('yearFirst' in normalizeView({ ...DEFAULT_VIEW })).toBe(false);
});

it('"Breiten automatisch" is kept per window size and leaves the widths set by hand (Vincent, 2026-12-28)', () => {
  const v = normalizeView({ ...DEFAULT_VIEW, widths: { purpose: 20 } });
  const on = normalizeView(JSON.parse(JSON.stringify(setAutoWidth(v, true))));
  expect([isAutoWidth(on), isAutoWidth(on, true)]).toEqual([true, false]);
  expect(isAutoWidth(normalizeView(setAutoWidth(v, true, true)), true)).toBe(true);
  expect(on.widths).toEqual({ purpose: 20 });
  expect(setAutoWidth(on, false)).toEqual(v);
});
