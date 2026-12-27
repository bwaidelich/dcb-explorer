import { expect, test } from 'vitest';
import { age } from '../src/age';

const SECOND = 1000, HOUR = 3600 * SECOND, DAY = 24 * HOUR;

test.each([
  [0, 'just now'],
  [59 * SECOND, 'just now'],
  [60 * SECOND, '1 min ago'],
  [HOUR - 1, '59 min ago'],
  [3.9 * HOUR, '3 h ago'],
  [2 * DAY, '2 d ago'],
  [45 * DAY, '1 mo ago'],
  [800 * DAY, '2 y ago'],
  [-20 * SECOND, 'just now'],
  [-2 * HOUR, 'in 2 h'],
])('%i ms is %s', (passed, text) => {
  const now = Date.UTC(2026, 11, 27);
  expect(age(now - passed, now)).toBe(text);
});
