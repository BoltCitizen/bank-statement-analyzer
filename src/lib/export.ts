/**
 * Auswertung export as CSV, ODS and XLSX. ODS and XLSX are zip files of XML,
 * written here without a library (store-only zip, no compression).
 */
import type { Stats, StatRow } from './stats';

export type ExportFormat = 'csv' | 'ods' | 'xlsx';

export const EXPORT_FORMATS: { format: ExportFormat; label: string; mime: string }[] = [
  { format: 'csv', label: 'CSV', mime: 'text/csv;charset=utf-8' },
  { format: 'ods', label: 'ODS', mime: 'application/vnd.oasis.opendocument.spreadsheet' },
  { format: 'xlsx', label: 'XLSX', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
];

/** A cell: text, a number of euros (2 decimals), or a truth value (TRUE/FALSE, Vincent 2026-12-11). */
export type Cell = string | { euros: number } | { bool: boolean };
export type Sheet = Cell[][];

const euros = (cents: number): Cell => ({ euros: cents / 100 });

export interface SheetOptions {
  /** Whether a category's sub-categories are shown (Vincent, 2026-12-08: "was gerade sichtbar ist"). Without it, every level. */
  open?: (row: StatRow) => boolean;
  /** "Nur unterste Ebene" (Vincent, 2026-12-11): only the leaves, whatever is open. */
  leaves?: boolean;
  /** The rows are a flat list ("Nur Vorgänge"): no sub-categories follow them, though they keep their children. */
  flat?: boolean;
}

/**
 * The tree as rows: a title block (period, mode), then one row per category with its level and full path. "Ø/Monat"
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
    ['Kategorie', 'Ebene', 'Pfad', 'Summe', ...(avg ? ['Ø/Monat'] : []), 'Umsätze', 'Unterste Ebene'],
  ];
  const leaf = (r: StatRow) => r.children.length === 0;
  const walk = (list: StatRow[]) => {
    for (const r of list) {
      if (!leaves || leaf(r)) rows.push([r.name, String(r.depth + 1), r.path, euros(r.cents), ...(avg ? [euros(r.perMonth)] : []), String(r.count), { bool: leaf(r) }]);
      if (!flat && (leaves || open(r))) walk(r.children);
    }
  };
  walk(stats.rows);
  return rows;
}

// ---------- CSV ----------

/** Semicolons and decimal commas, with BOM, so LibreOffice and Excel (German) open it directly. */
export function toCsv(sheet: Sheet): string {
  const cell = (c: Cell) => {
    if (typeof c !== 'string') return 'bool' in c ? (c.bool ? 'TRUE' : 'FALSE') : c.euros.toFixed(2).replace('.', ',');
    return /[;"\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c;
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

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- XLSX ----------

function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export function toXlsx(sheet: Sheet): Uint8Array {
  const rows = sheet
    .map((r, ri) => {
      const cells = r
        .map((c, ci) => {
          const ref = `${colName(ci)}${ri + 1}`;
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
      text: `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Auswertung" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      text: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: 'xl/styles.xml',
      // Style 1: built-in number format 4 ("#,##0.00").
      text: `${head}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      text: `${head}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`,
    },
  ]);
}

// ---------- ODS ----------

export function toOds(sheet: Sheet): Uint8Array {
  const rows = sheet
    .map((r) => {
      const cells = r
        .map((c) => {
          if (typeof c === 'string') return c === '' ? '<table:table-cell/>' : `<table:table-cell office:value-type="string"><text:p>${xml(c)}</text:p></table:table-cell>`;
          if ('bool' in c) return `<table:table-cell table:style-name="ce2" office:value-type="boolean" office:boolean-value="${c.bool}"><text:p>${c.bool ? 'TRUE' : 'FALSE'}</text:p></table:table-cell>`;
          return `<table:table-cell table:style-name="ce1" office:value-type="float" office:value="${c.euros}"><text:p>${c.euros.toFixed(2)}</text:p></table:table-cell>`;
        })
        .join('');
      return `<table:table-row>${cells || '<table:table-cell/>'}</table:table-row>`;
    })
    .join('');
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
      text: `${head}<office:document-content ${ns} office:version="1.2"><office:automatic-styles><number:number-style style:name="N1"><number:number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1" number:grouping="true"/></number:number-style><style:style style:name="ce1" style:family="table-cell" style:data-style-name="N1"/><number:boolean-style style:name="N2"><number:boolean/></number:boolean-style><style:style style:name="ce2" style:family="table-cell" style:data-style-name="N2"/></office:automatic-styles><office:body><office:spreadsheet><table:table table:name="Auswertung">${rows}</table:table></office:spreadsheet></office:body></office:document-content>`,
    },
  ]);
}

/** File content for a format. */
export function exportFile(sheet: Sheet, format: ExportFormat): Blob {
  const mime = EXPORT_FORMATS.find((f) => f.format === format)!.mime;
  const data = format === 'csv' ? toCsv(sheet) : format === 'ods' ? toOds(sheet) : toXlsx(sheet);
  return new Blob([data as BlobPart], { type: mime });
}
