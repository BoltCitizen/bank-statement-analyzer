import { describe, expect, it } from 'vitest';
import { CpiFormatError, deflator, latestMonth, mergeCpi, monthLabel, parseCpiCsv } from '../../src/lib/cpi';
import { BUNDLED_CPI } from '../../src/lib/cpi-data';

// Same layout as the Bundesbank download, values made up.
const FILE = [
  '﻿"";BBDP1.M.DE.N.VPI.C.A00000.I20.A;BBDP1.M.DE.N.VPI.C.A00000.I20.A_FLAGS',
  '"";Verbraucherpreisindex / Deutschland / Ursprungswerte Insgesamt;',
  'Einheit;2020=100;',
  'Stand vom;01.01.2030 10:00:00 Uhr;',
  '2029-10;150,1;',
  '2029-11;150,7;',
  '2029-12;151,0;Geschätzter Wert',
  '',
].join('\r\n');

describe('consumer price index', () => {
  it('reads the Bundesbank CSV and leaves out its estimates', () => {
    expect([...parseCpiCsv(FILE)]).toEqual([
      ['2029-10', 150.1],
      ['2029-11', 150.7],
    ]);
  });

  it('refuses another series or another base year', () => {
    expect(() => parseCpiCsv(FILE.replace(/BBDP1\.M\.DE\.N\.VPI\.C\.A00000\.I20\.A/g, 'BBDP1.M.DE.Y.VPI.C.A00000.I20.A'))).toThrow(CpiFormatError);
    expect(() => parseCpiCsv(FILE.replace('2020=100', '2015=100'))).toThrow(/Basisjahr/);
    expect(() => parseCpiCsv(FILE.split('\r\n').slice(0, 4).join('\r\n'))).toThrow(/keine Monatswerte/);
  });

  it('ships an index up to a recent month, 2020 averaging 100', () => {
    const y2020 = BUNDLED_CPI.filter(([m]) => m.startsWith('2020-')).map(([, v]) => v);
    expect(y2020).toHaveLength(12);
    expect(y2020.reduce((a, b) => a + b, 0) / 12).toBeCloseTo(100, 0);
    expect(latestMonth(mergeCpi([]))! >= '2026-10').toBe(true);
  });

  it('imported values win and extend the index', () => {
    const cpi = mergeCpi([{ '2029-11': 150 }, { '2029-11': 150.7 }]);
    expect(cpi.get('2029-11')).toBe(150.7);
    expect(latestMonth(cpi)).toBe('2029-11');
  });

  it('converts into prices of the reference month, nearest month when missing', () => {
    const cpi = new Map([
      ['2025-01', 100],
      ['2026-01', 125],
    ]);
    const d = deflator(cpi, '2026-01');
    expect(d('2025-01-15')).toEqual({ factor: 1.25, estimated: false });
    expect(d('2026-03-01')).toEqual({ factor: 1, estimated: true });
    expect(d('2024-12-01')).toEqual({ factor: 1.25, estimated: true });
    expect(monthLabel('2026-10')).toBe('Okt 2026');
  });
});
