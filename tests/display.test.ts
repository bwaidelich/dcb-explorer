import { expect, test } from 'vitest';
import { displayFor, displayFrom, displaysOf } from '../src/dashboard/display';
import { Projection } from '../src/dashboard/projection';
import { binsOf, countsOf, sharesOf, totalOf } from '../src/dashboard/summary';

const types = `tag type CourseId = string
enum Status { Open, Closed }
record Course { id: CourseId, capacity: integer }
type Capacity = integer { minimum: 1 }`;
const projection = (result: string, tags = '') =>
  new Projection(`${types}\n${tags ? '' : 'untagged '}projection A${tags && ` (tag courseId: CourseId)`}: ${result} {\n  on X => set event.data.x\n}`);

test.each([
  ['integer = 0', 'trend', 'number'],
  ['Capacity = 1', 'trend', 'number'],
  ['Undeclared = 0', 'trend', 'number'],
  ['boolean = false', 'yes-no', 'boolean'],
  ['string = null', 'text', 'text'],
  ['CourseId = null', 'text', 'text'],
  ['Status = Open', 'text', 'text'],
  ['Course = null', 'fields', 'record'],
  ['CourseId[] = []', 'items', 'text'],
  ['Course[] = []', 'table', 'record'],
])('shows %s as %s if nothing was chosen', (result, type, kind) => {
  const read = projection(result);
  expect(read.value.kind).toBe(kind);
  expect(displayFor(read, null)).toEqual({ type });
  expect(displaysOf(read)).toContain('json');
});

test('shows a value for each tag', () => {
  expect(displaysOf(projection('integer = 0', 'tag'))[0]).toBe('bars');
  expect(displaysOf(projection('Status = Open', 'tag'))).toEqual(['table', 'groups', 'one', 'json']);
  expect(displaysOf(projection('integer = 0', 'tag'))).toContain('trends');
  expect(displaysOf(projection('string[] = []', 'tag'))).not.toContain('trends');
  expect(displaysOf(projection('Course = null', 'tag'))).toEqual(['table', 'one', 'json']);
  expect(projection('Course = null').value.fields).toEqual(['id', 'capacity']);
});

test('keeps a choice only while it fits', () => {
  expect(displayFor(projection('integer = 0'), { type: 'goal', goal: 5 })).toEqual({ type: 'goal', goal: 5 });
  expect(displayFor(projection('string = null'), { type: 'goal', goal: 5 })).toEqual({ type: 'text' });
  expect(displayFrom({ type: 'goal', goal: -1, more: 1 })).toEqual({ type: 'goal' });
  expect([null, undefined, 'x', {}, { type: 3 }].map(displayFrom)).toEqual([null, null, null, null, null]);
});

test('sums up many values', () => {
  expect(totalOf([])).toBeNull();
  expect(totalOf([4, -1, 3])).toEqual({ sum: 6, average: 2, lowest: -1, highest: 4 });
  expect(countsOf(['a', 'b', 'b'])).toEqual([{ name: 'b', amount: 2 }, { name: 'a', amount: 1 }]);
});

test('shows the largest parts of a whole', () => {
  const rows = [1, 5, 2, 0, 2].map((amount, index) => ({ name: `c${index}`, amount }));
  expect(sharesOf(rows, 2)).toEqual([
    { name: 'c1', amount: 5, share: 0.5 },
    { name: 'c2', amount: 2, share: 0.2 },
    { name: null, amount: 3, share: 0.3 },
  ]);
  expect(sharesOf(rows)!.map(({ name }) => name)).toEqual(['c1', 'c2', 'c4', 'c0']);
  expect(sharesOf([{ name: 'a', amount: 3 }, { name: 'b', amount: -1 }])).toBeNull();
  expect(sharesOf([{ name: 'a', amount: 0 }])).toBeNull();
});

test('puts values into ranges of a round width', () => {
  const short = (amounts: number[]) => binsOf(amounts).map(({ from, to, count }) => [from, to, count]);
  expect(short([])).toEqual([]);
  expect(short([7, 7])).toEqual([[7, 8, 2]]);
  expect(short([1, 2, 2, 4])).toEqual([[1, 2, 1], [2, 3, 2], [3, 4, 0], [4, 5, 1]]);
  expect(short([9, 15, 29, 20])).toEqual([[5, 10, 1], [10, 15, 0], [15, 20, 1], [20, 25, 1], [25, 30, 1]]);
  expect(short([0.1, 0.3])[0]).toEqual([0.1, 0.15, 1]);
  expect(short([-3, 3])[0]).toEqual([-3, -2, 1]);
  for (let round = 0; round < 200; round++) {
    const amounts = Array.from({ length: 30 }, () => (Math.random() - 0.3) * 10 ** (round % 7));
    const bins = binsOf(amounts);
    expect(bins.length).toBeLessThanOrEqual(9);
    expect(bins.reduce((sum, { count }) => sum + count, 0)).toBe(30);
  }
});
