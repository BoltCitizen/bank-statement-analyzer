// Writes src/lib/cpi-data.ts from the Bundesbank CSV of the German consumer price index
// (series BBDP1.M.DE.N.VPI.C.A00000.I20.A, source Destatis). Values the Bundesbank marks
// as its own estimate are left out. Run by the monthly update:
//   curl -sf -o /tmp/vpi.csv "https://api.statistiken.bundesbank.de/rest/data/BBDP1/M.DE.N.VPI.C.A00000.I20.A?format=csv&lang=de"
//   node scripts/update-cpi.mjs /tmp/vpi.csv
import { readFileSync, writeFileSync } from 'node:fs';

const SERIES = 'BBDP1.M.DE.N.VPI.C.A00000.I20.A';
const file = process.argv[2];
if (!file) throw new Error('usage: node scripts/update-cpi.mjs <csv>');
const lines = readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
const cells = (l) => l.split(';').map((c) => c.trim().replace(/^"|"$/g, ''));
if (!cells(lines[0] ?? '').includes(SERIES)) throw new Error(`not the series ${SERIES}`);
const unit = lines.map(cells).find((c) => c[0] === 'Einheit')?.[1];
if (unit !== '2020=100') throw new Error(`unexpected unit ${unit}`);
const stand = lines.map(cells).find((c) => c[0] === 'Stand vom')?.[1] ?? 'unknown';
const values = [];
for (const l of lines) {
  const c = cells(l);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c[0] ?? '') || c[2] || !c[1]) continue;
  const v = Number(c[1].replace(',', '.'));
  if (!Number.isFinite(v) || v <= 0) throw new Error(`bad value in line: ${l}`);
  values.push([c[0], v]);
}
if (values.length < 400) throw new Error(`only ${values.length} months, expected 400+`);
const out = `/**
 * Consumer price index for Germany (VPI, Statistisches Bundesamt), 2020 = 100, monthly.
 * Taken from the Bundesbank time series ${SERIES} (source: Destatis),
 * as of ${stand}. Values the Bundesbank marks as its own estimate are left out.
 * Newer months come in by importing that series as CSV (Auswertung → Inflation),
 * and by the monthly update (scripts/update-cpi.mjs).
 */
export const BUNDLED_CPI: readonly (readonly [string, number])[] = [
${values.map(([m, v]) => `  ['${m}', ${v}],`).join('\n')}
];
`;
writeFileSync(new URL('../src/lib/cpi-data.ts', import.meta.url), out);
console.log(`${values.length} months, newest ${values.at(-1)[0]}, as of ${stand}`);
