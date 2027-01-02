/**
 * Export as CSV, ODS and XLSX: Auswertung's tree, and the bookings of a category. ODS and XLSX are zip files of XML,
 * written here without a library (store-only zip, no compression).
 */
import { dates } from './dates.svelte';
import { showDate } from './format';
import { SHARE_LABELS, shares, type Stats, type StatRow } from './stats';
import { filterLabel, type ColumnDef, type Filter, type RowContext } from './table';
import type { Transaction } from './transactions';

export type ExportFormat = 'csv' | 'ods' | 'xlsx';

export const EXPORT_FORMATS: { format: ExportFormat; label: string; mime: string }[] = [
  { format: 'csv', label: 'CSV', mime: 'text/csv;charset=utf-8' },
  { format: 'ods', label: 'ODS', mime: 'application/vnd.oasis.opendocument.spreadsheet' },
  { format: 'xlsx', label: 'XLSX', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
];

/** A cell: text, a number of euros (2 decimals), a share in percent (1 decimal), a truth value (TRUE/FALSE, Vincent 2026-12-11), or a date (ISO). */
export type Cell = string | { euros: number } | { percent: number } | { bool: boolean } | { date: string };
export type Sheet = Cell[][];

const euros = (cents: number): Cell => ({ euros: cents / 100 });
/** Empty where there is nothing to divide by; rounded as Auswertung shows it. */
const percent = (v: number | null): Cell => (v === null ? '' : { percent: Math.round(v * 10) / 10 });

export interface SheetOptions {
  /** Whether a category's sub-categories are shown (Vincent, 2026-12-08: "was gerade sichtbar ist"). Without it, every level. */
  open?: (row: StatRow) => boolean;
  /** "Nur unterste Ebene" (Vincent, 2026-12-11): only the leaves, whatever is open. */
  leaves?: boolean;
  /** The rows are a flat list ("Nur Vorgänge"): no sub-categories follow them, though they keep their children. */
  flat?: boolean;
}

/**
 * The tree as rows: a title block (period, mode), then one row per category with its level, full path and both shares. "Ø/Monat"
 * is left out for a single month, like in the view. Only what the view shows: a category's sub-categories only when
 * open says it is open, so a closed one stands with its own total only.
 *
 * "Nur unterste Ebene" (Vincent, 2026-12-11) takes only the leaves of the tree, whatever is open: rows without
 * sub-categories, as Auswertung builds them, so shown Vorgänge are leaves, a category's own bookings beside its
 * sub-categories are its leaf "Ohne Unterkategorie", and the leaves add up to Einnahmen and Ausgaben. The last column
 * "Unterste Ebene" says it for every row (TRUE/FALSE): a closed category with sub-categories is FALSE.
 */
export function statsSheet(stats: Stats, mode: string, options: SheetOptions = {}): Sheet {
  const { open = () => true, leaves = false, flat = false } = options;
  const avg = stats.period.kind !== 'month';
  const rows: Sheet = [
    ['Zeitraum', stats.period.label],
    ['Beträge', mode],
    ...(leaves ? [['Kategorien', 'Nur unterste Ebene']] : []),
    ['Einnahmen', euros(stats.income)],
    ['Ausgaben', euros(stats.expense)],
    [],
    ['Kategorie', 'Ebene', 'Pfad', 'Summe', SHARE_LABELS.parent, SHARE_LABELS.income, ...(avg ? ['Ø/Monat'] : []), 'Umsätze', 'Unterste Ebene'],
  ];
  const leaf = (r: StatRow) => r.children.length === 0;
  const walk = (list: StatRow[]) => {
    for (const r of list) {
      const share = shares(r, stats);
      if (!leaves || leaf(r)) rows.push([r.name, String(r.depth + 1), r.path, euros(r.cents), percent(share.parent), percent(share.income), ...(avg ? [euros(r.perMonth)] : []), String(r.count), { bool: leaf(r) }]);
      if (!flat && (leaves || open(r))) walk(r.children);
    }
  };
  walk(stats.rows);
  return rows;
}

/** A filter as the file names it: like its chip, but every date with its year, as the file is read later too. */
function filterText(def: ColumnDef, f: Filter): string {
  if (f.kind !== 'date') return filterLabel(def, f);
  return `${def.label}: ${[f.from ? `ab ${showDate(f.from)}` : '', f.to ? `bis ${showDate(f.to)}` : ''].filter(Boolean).join(' ')}`;
}

/**
 * A category's or Vorgang's bookings as its list shows them (Vincent, 2026-12-27): its rows in its order, its columns in
 * theirs. The title block names what narrows them, so a filtered file can't pass for the whole category.
 */
export function txSheet(
  path: string,
  list: { rows: Transaction[]; columns: ColumnDef[]; filters: { def: ColumnDef; filter: Filter }[]; search: string },
  ctx: RowContext,
): Sheet {
  const cell = (c: ColumnDef, t: Transaction): Cell => {
    // One line per note, a follow-up with its date, as in the list.
    if (c.key === 'comment') return ctx.notes(t).map((n) => [n.due ? showDate(n.due) : '', n.text].filter(Boolean).join(' · ')).filter(Boolean).join('\n');
    const v = c.get(t, ctx);
    if (c.kind === 'amount') return euros(Number(v));
    return c.kind === 'date' && v ? { date: String(v) } : String(v);
  };
  return [
    ['Kategorie', path],
    ...list.filters.map(({ def, filter }) => ['Filter', filterText(def, filter)]),
    ...(list.search ? [['Suche', list.search]] : []),
    ['Umsätze', String(list.rows.length)],
    ['Summe', euros(list.rows.reduce((s, t) => s + t.amountCents, 0))],
    [],
    list.columns.map((c) => c.label),
    ...list.rows.map((t) => list.columns.map((c) => cell(c, t))),
  ];
}

/** A cell as text, as CSV and the column widths need it. */
function plain(c: Cell): string {
  if (typeof c === 'string') return c;
  if ('bool' in c) return c.bool ? 'TRUE' : 'FALSE';
  if ('date' in c) return showDate(c.date);
  if ('percent' in c) return `${c.percent.toFixed(1).replace('.', ',')} %`;
  return c.euros.toFixed(2).replace('.', ',');
}

/**
 * Each column's width in characters: its longest line, within bounds (a date too wide for its column shows as ###).
 * The title block's texts don't count: they run on over the empty cells beside them.
 */
function columnWidths(sheet: Sheet): number[] {
  const out: number[] = [];
  const blank = sheet.findIndex((r) => !r.length);
  sheet.forEach((r, ri) =>
    r.forEach((c, i) => {
      const lines = ri < blank && typeof c === 'string' ? [] : plain(c).split('\n');
      out[i] = Math.min(50, Math.max(out[i] ?? 10, ...lines.map((l) => l.length + 2)));
    }),
  );
  return out;
}

/** The first and the last day a file's data cover (ISO, inclusive). */
export interface DayRange {
  from: string;
  to: string;
}

/** The days from the first to the last of these bookings, in any order; null without any. */
export function daysOf(rows: readonly Transaction[]): DayRange | null {
  if (!rows.length) return null;
  let from = rows[0]!.date;
  let to = from;
  for (const { date } of rows) {
    if (date < from) from = date;
    if (date > to) to = date;
  }
  return { from, to };
}

/**
 * A file's name without its ending: the day of the export, what it holds, the days its data cover (Vincent, 2027-01-01):
 * "2027-01-01 · Auswertung · 2026-01-01 bis 2026-12-31". Year first whatever "Datumsformat" says, so files sort by day.
 * Chrome drops a file name with an en dash, so of the name only letters, digits, dots and hyphens stay.
 */
export function exportName(name: string, range: DayRange | null, today: string): string {
  const clean = name.replace(/–/g, '-').replace(/[^\p{L}\p{N}.-]+/gu, ' ').trim();
  return [today, clean, range && `${range.from} bis ${range.to}`].filter(Boolean).join(' · ');
}

// ---------- CSV ----------

/**
 * Semicolons and decimal commas, with BOM, so LibreOffice and Excel (German) open it directly. A text a spreadsheet would
 * run as a formula (a Verwendungszweck is written by strangers) gets an apostrophe in front; ODS and XLSX mark text as such.
 */
export function toCsv(sheet: Sheet): string {
  const cell = (c: Cell) => {
    if (typeof c !== 'string') return plain(c);
    const s = /^[=+\-@\t]./.test(c) ? `'${c}` : c;
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + sheet.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

// ---------- Zip (store only) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip with every file stored uncompressed, in the given order. */
export function zip(files: { name: string; text: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  // Fixed date (1980-01-01): the same input gives the same file.
  const DOS_TIME = 0;
  const DOS_DATE = (0 << 9) | (1 << 5) | 1;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, DOS_TIME, true);
    local.setUint16(12, DOS_DATE, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, DOS_TIME, true);
    cen.setUint16(14, DOS_DATE, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cenSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Escaped, without the control characters XML can't hold: one of them would make the whole file unreadable. */
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- XLSX ----------

function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Days since 1899-12-30, how a spreadsheet stores a date. */
const serial = (iso: string): number => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

export function toXlsx(sheet: Sheet, tab = 'Auswertung'): Uint8Array {
  const rows = sheet
    .map((r, ri) => {
      const cells = r
        .map((c, ci) => {
          const ref = `${colName(ci)}${ri + 1}`;
          if (typeof c !== 'string' && 'date' in c) return `<c r="${ref}" s="2"><v>${serial(c.date)}</v></c>`;
          if (typeof c !== 'string' && 'percent' in c) return `<c r="${ref}" s="3"><v>${c.percent / 100}</v></c>`;
          if (typeof c !== 'string') return 'bool' in c ? `<c r="${ref}" t="b"><v>${c.bool ? 1 : 0}</v></c>` : `<c r="${ref}" s="1"><v>${c.euros}</v></c>`;
          return c === '' ? '' : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(c)}</t></is></c>`;
        })
        .join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join('');
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return zip([
    {
      name: '[Content_Types].xml',
      text: `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      text: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      text: `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(tab)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      text: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: 'xl/styles.xml',
      // Style 1: built-in number format 4 ("#,##0.00"). Style 2: a date as the app shows it. Style 3: a share.
      text: `${head}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="${dates.yearFirst ? 'yyyy\\-mm\\-dd' : 'dd\\.mm\\.yyyy'}"/><numFmt numFmtId="165" formatCode="#,##0.0\\ %"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      text: `${head}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${columnWidths(sheet).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData></worksheet>`,
    },
  ]);
}

// ---------- ODS ----------

export function toOds(sheet: Sheet, tab = 'Auswertung'): Uint8Array {
  const widths = columnWidths(sheet);
  const rows = sheet
    .map((r) => {
      const cells = r
        .map((c) => {
          if (typeof c === 'string') return c === '' ? '<table:table-cell/>' : `<table:table-cell office:value-type="string">${c.split('\n').map((l) => `<text:p>${xml(l)}</text:p>`).join('')}</table:table-cell>`;
          if ('date' in c) return `<table:table-cell table:style-name="ce3" office:value-type="date" office:date-value="${c.date}"><text:p>${showDate(c.date)}</text:p></table:table-cell>`;
          if ('bool' in c) return `<table:table-cell table:style-name="ce2" office:value-type="boolean" office:boolean-value="${c.bool}"><text:p>${c.bool ? 'TRUE' : 'FALSE'}</text:p></table:table-cell>`;
          if ('percent' in c) return `<table:table-cell table:style-name="ce4" office:value-type="percentage" office:value="${c.percent / 100}"><text:p>${plain(c)}</text:p></table:table-cell>`;
          return `<table:table-cell table:style-name="ce1" office:value-type="float" office:value="${c.euros}"><text:p>${c.euros.toFixed(2)}</text:p></table:table-cell>`;
        })
        .join('');
      return `<table:table-row>${cells || '<table:table-cell/>'}</table:table-row>`;
    })
    .join('');
  const [y, m, d] = ['<number:year number:style="long"/>', '<number:month number:style="long"/>', '<number:day number:style="long"/>'];
  const sep = `<number:text>${dates.yearFirst ? '-' : '.'}</number:text>`;
  const dateStyle = `<number:date-style style:name="N3">${(dates.yearFirst ? [y, m, d] : [d, m, y]).join(sep)}</number:date-style><style:style style:name="ce3" style:family="table-cell" style:data-style-name="N3"/>`;
  const ns =
    'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"';
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n';
  return zip([
    // Must be first and stored: that is how readers recognize the format.
    { name: 'mimetype', text: 'application/vnd.oasis.opendocument.spreadsheet' },
    {
      name: 'META-INF/manifest.xml',
      text: `${head}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`,
    },
    {
      name: 'content.xml',
      text: `${head}<office:document-content ${ns} office:version="1.2"><office:automatic-styles><number:number-style style:name="N1"><number:number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1" number:grouping="true"/></number:number-style><style:style style:name="ce1" style:family="table-cell" style:data-style-name="N1"/><number:boolean-style style:name="N2"><number:boolean/></number:boolean-style><style:style style:name="ce2" style:family="table-cell" style:data-style-name="N2"/><number:percentage-style style:name="N4"><number:number number:decimal-places="1" number:min-decimal-places="1" number:min-integer-digits="1" number:grouping="true"/><number:text> %</number:text></number:percentage-style><style:style style:name="ce4" style:family="table-cell" style:data-style-name="N4"/>${dateStyle}${widths.map((w, i) => `<style:style style:name="co${i + 1}" style:family="table-column"><style:table-column-properties style:column-width="${(w * 0.2).toFixed(1)}cm"/></style:style>`).join('')}</office:automatic-styles><office:body><office:spreadsheet><table:table table:name="${xml(tab)}">${widths.map((_, i) => `<table:table-column table:style-name="co${i + 1}"/>`).join('')}${rows}</table:table></office:spreadsheet></office:body></office:document-content>`,
    },
  ]);
}

/** File content for a format. */
export function exportFile(sheet: Sheet, format: ExportFormat, tab?: string): Blob {
  const mime = EXPORT_FORMATS.find((f) => f.format === format)!.mime;
  const data = format === 'csv' ? toCsv(sheet) : format === 'ods' ? toOds(sheet, tab) : toXlsx(sheet, tab);
  return new Blob([data as BlobPart], { type: mime });
}
