import { describe, expect, it } from 'vitest';
import { correctDate, isWhole, parseTyped } from '../../src/lib/dateinput';

describe('correctDate (Vincent, 2026-12-22: silently, as soon as the date is known to be wrong)', () => {
  it.each([
    ['31.04', '30.04'],
    ['31.4', '30.4'],
    ['31.04.2025', '30.04.2025'],
    ['3104', '3004'],
    ['31042025', '30042025'],
    ['31,06', '30,06'],
    ['30.02', '29.02'],
    ['31.2', '29.2'],
    ['29.02.2025', '28.02.2025'],
    ['29022025', '28022025'],
    ['32', '31'],
    ['00', '01'],
    ['15.13', '15.12'],
    ['15.00', '15.01'],
    ['31.11', '30.11'],
  ])('while typing: %s → %s', (typed, shown) => {
    expect(correctDate(typed)).toBe(shown);
    expect(correctDate(shown)).toBe(shown);
  });

  it.each(['', '3', '0', '31', '31.', '31.0', '31.1', '31.1.', '310', '311', '29.02', '29.02.', '29.02.202', '29.02.2024', '29.02.25', '29.2.2024', '31.12.2025', '0.4.2025', '2026-05-29', 'abc'])(
    'leaves what is or can still become a date: "%s"',
    (typed) => expect(correctDate(typed)).toBe(typed),
  );

  it.each([
    ['29.02.25', '28.02.25'],
    ['290225', '280225'],
    ['0.4.2025', '1.4.2025'],
    ['31.0.2025', '31.1.2025'],
    ['29.02.24', '29.02.24'],
  ])('when the field is left: %s → %s', (typed, shown) => expect(correctDate(typed, true)).toBe(shown));

  it('makes every day and month typed in full a date', () => {
    for (let d = 0; d < 100; d++)
      for (let m = 0; m < 100; m++) {
        const two = (n: number) => String(n).padStart(2, '0');
        for (const y of ['2024', '2025']) expect(parseTyped(correctDate(`${two(d)}.${two(m)}.${y}`))).toMatch(/^\d{4}-/);
      }
  });
});

describe('year first (JJJJ-MM-TT, Vincent 2026-12-27)', () => {
  it.each([
    ['2026-04-31', '2026-04-30'],
    ['20260431', '20260430'],
    ['2026.4.31', '2026.4.30'],
    ['2025-02-29', '2025-02-28'],
    ['2026-13', '2026-12'],
    ['2026-00', '2026-01'],
    ['2026-05-00', '2026-05-01'],
    ['31.04.2026', '30.04.2026'],
  ])('while typing: %s → %s', (typed, shown) => expect(correctDate(typed, false, true)).toBe(shown));

  it('leaves every step on the way to a date alone', () => {
    for (const whole of ['2026-05-29', '20261031', '1999-12-01', '0031-01-31', '2024-02-29', '31-04-05'])
      for (let i = 0; i <= whole.length; i++) expect(correctDate(whole.slice(0, i), false, true)).toBe(whole.slice(0, i));
  });

  it.each([
    ['2026-05-29', '2026-05-29'],
    ['2026-5-9', '2026-05-09'],
    ['20260529', '2026-05-29'],
    ['260529', '2026-05-29'],
    ['26-5-29', '2026-05-29'],
    ['29.5.26', '2026-05-29'],
    ['29.05.2026', '2026-05-29'],
    ['', ''],
    ['2026-02-30', null],
    ['abc', null],
  ])('reads %s', (typed, iso) => expect(parseTyped(typed, true)).toBe(iso));

  it('day first still reads digits as day, month, year, and takes a year typed first', () => {
    expect(parseTyped('01022026')).toBe('2026-02-01');
    expect(parseTyped('1-2-26')).toBe('2026-02-01');
    expect(parseTyped('2026-02-01')).toBe('2026-02-01');
  });

  it('takes a date while typing only once it is whole', () => {
    for (const s of ['2026-05-29', '2026-5-29', '20260529', '29.05.2026', '1.2.2026']) expect(isWhole(s), s).toBe(true);
    for (const s of ['2026', '2026-05', '2026-05-2', '29.05.26', '260529', '']) expect(isWhole(s), s).toBe(false);
  });
});
