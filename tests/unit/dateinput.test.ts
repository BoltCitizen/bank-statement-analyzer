import { describe, expect, it } from 'vitest';
import { correctDate, parseTyped } from '../../src/lib/dateinput';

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
