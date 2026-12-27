import { expect, test } from 'vitest';
import { parseJson, toJson, toPhp, toQuery } from '../src/queries/query';

const items = [
  { types: ['CourseDefined', 'CourseArchived'], tags: ['course:c1'] },
  { types: [], tags: ["o'brien\\"] },
];

test('leaves out what does not restrict', () => {
  expect(toQuery([])).toBeUndefined();
  expect(toQuery([{ types: [], tags: [] }])).toBeUndefined();
  expect(toQuery([...items, { types: [], tags: [] }])).toEqual({
    items: [{ types: ['CourseDefined', 'CourseArchived'], tags: ['course:c1'] }, { tags: ["o'brien\\"] }],
  });
});

test('reads the JSON it writes', () => {
  expect(parseJson(toJson(items))).toEqual(items);
  expect(parseJson(toJson([]))).toEqual([]);
});

test.each([
  ['{', 'not valid JSON'],
  ['[]', 'object with "items"'],
  ['{"items":[]}', 'is empty'],
  ['{"all":false}', 'either'],
  ['{"items":[{"types":["A"]}],"after":"1"}', 'nothing else'],
  ['{"items":[{}]}', 'Item 1 needs'],
  ['{"items":[{"types":["A"]},{"types":[]}]}', 'Item 2: "types"'],
  ['{"items":[{"tags":[1]}]}', 'Item 1: "tags"'],
  ['{"items":[{"type":["A"]}]}', 'unknown member "type"'],
])('explains what is wrong with %s', (text, message) => {
  expect(() => parseJson(text)).toThrow(message);
});

test('writes PHP', () => {
  expect(toPhp([])).toContain('$query = Query::all();');
  expect(toPhp(items)).toContain(
    `$query = Query::fromItems(
    QueryItem::create(eventTypes: ['CourseDefined', 'CourseArchived'], tags: 'course:c1'),
    QueryItem::create(tags: 'o\\'brien\\\\'),
);`,
  );
});
