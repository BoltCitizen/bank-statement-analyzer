import { expect, it } from 'vitest';
import { formatCents, formatDate } from '../../src/lib/format';

it('formats money the German way', () => {
  expect(formatCents(-220020)).toBe('−2.200,20 €');
  expect(formatCents(5)).toBe('0,05 €');
});

it('shows the year only when it is not the current one', () => {
  const today = new Date(2026, 10, 30);
  expect(formatDate('2026-03-05', today)).toBe('Do 05.03.');
  expect(formatDate('2027-08-12', today)).toBe('Do 12.08.2027');
});
