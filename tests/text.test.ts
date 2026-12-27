import { expect, test } from 'vitest';
import { parseText, toText, tokenize, wordAt } from '../src/queries/text';

test.each([
  ['', []],
  ['A', [{ types: ['A'], tags: [] }]],
  ['A | B #x:1 #y', [{ types: ['A', 'B'], tags: ['x:1', 'y'] }]],
  ['#x A|B', [{ types: ['A', 'B'], tags: ['x'] }]],
  ['A\n  | B\nor #x', [{ types: ['A', 'B'], tags: [] }, { types: [], tags: ['x'] }]],
  ['Shop\\Order.v2 | order | "or" | "a \\"b\\""', [{ types: ['Shop\\Order.v2', 'order', 'or', 'a "b"'], tags: [] }]],
  ['#"room:B 12" #or', [{ types: [], tags: ['room:B 12', 'or'] }]],
  ['A | A #x #x', [{ types: ['A'], tags: ['x'] }]],
])('reads %j', (text, items) => expect(parseText(text)).toEqual(items));

test.each([
  ['A B', 'before B'],
  ['A |', 'has to follow'],
  ['A | #x', 'has to follow'],
  ['| A', 'only between'],
  ['#x | #y', 'only between'],
  ['or A', 'both sides'],
  ['A or', 'both sides'],
  ['A or or B', 'both sides'],
  ['#', '# needs a name'],
  ['""', 'needs a name'],
  ['A | "B', 'no closing quote'],
  ['"\\x"', 'invalid \\'],
])('explains what is wrong with %j', (text, message) => expect(() => parseText(text)).toThrow(message));

test('reads what it writes, whatever the names are', () => {
  const names = ['A', 'or', 'a b', '#a', 'a#b', 'a|b', '"', 'a"b', '\\', 'a\\"', 'zeile\nzwei', 'ü:ß', '\u00a0', '{"a":1}'];
  for (const name of names) {
    const items = [{ types: [name, 'X'], tags: [name] }, { types: [], tags: [name, 'y:1'] }];
    expect(parseText(toText(items))).toEqual(items);
  }
  expect(toText([{ types: ['A', 'B'], tags: ['x:1'] }, { types: ['C'], tags: [] }])).toBe('A | B #x:1\nor C');
  expect(toText([{ types: [], tags: [] }])).toBe('');
});

test('covers every character with a token', () => {
  for (const text of ['', ' A|"B" #"c" # "open\n#"x or', '"', '#|', 'a"b', '\\"\\']) {
    expect(tokenize(text).map(({ start, end }) => text.slice(start, end)).join('')).toBe(text);
  }
});

test.each([
  ['A | Cou', 4, 'Cou'],
  ['A #cou', 2, '#cou'],
  ['A #', 2, '#'],
  ['#"room:B 1', 0, '#room:B 1'],
  ['A or', 2, 'or'],
  ['A ', 2, ''],
])('finds the word at the end of %j', (text, start, input) => expect(wordAt(text, text.length)).toEqual({ start, input }));
