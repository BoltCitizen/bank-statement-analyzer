import { afterEach, expect, it } from 'vitest';
import { dates } from '../../src/lib/dates.svelte';
import { formatCents, formatDate, showBuilt, showDate } from '../../src/lib/format';

afterEach(() => void (dates.yearFirst = false));

it('formats money the German way', () => {
  expect(formatCents(-220020)).toBe('−2.200,20 €');
  expect(formatCents(5)).toBe('0,05 €');
});

it('shows the year only when it is not the current one', () => {
  const today = new Date(2026, 10, 30);
  expect(formatDate('2026-03-05', today)).toBe('Do 05.03.');
  expect(formatDate('2027-08-12', today)).toBe('Do 12.08.2027');
});

it('shows every date year first when chosen, always with its year', () => {
  const today = new Date(2026, 10, 30);
  expect(showDate('2026-03-05')).toBe('05.03.2026');
  expect(showBuilt('27.12.2026, 14:05')).toBe('27.12.2026, 14:05');
  dates.yearFirst = true;
  expect(showDate('2026-03-05')).toBe('2026-03-05');
  expect(formatDate('2026-03-05', today)).toBe('Do 2026-03-05');
  expect(showBuilt('27.12.2026, 14:05')).toBe('2026-12-27, 14:05');
});
