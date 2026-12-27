import { expect, test } from 'vitest';
import { indentJson, payloadOf } from '../src/feed/payload';

const event = (event: object) => ({ position: '1', event: { type: 'X', tags: [], ...event } });

test('indents JSON without changing its values', () => {
  const json = '{"big":12345678901234567890,"e":1.0,"a":[],"o":{},"s":"a, {b}: \\"c\\"","l":[1,{"x":null}],"big":2}';
  const text = indentJson(json);
  expect(text).toBe(`{
  "big": 12345678901234567890,
  "e": 1.0,
  "a": [],
  "o": {},
  "s": "a, {b}: \\"c\\"",
  "l": [
    1,
    {
      "x": null
    }
  ],
  "big": 2
}`);
  expect(JSON.parse(text)).toEqual(JSON.parse(json));
});

test('tells JSON, text and binary data apart', () => {
  expect(payloadOf(event({ data: '{"a":1}' })).kind).toBe('json');
  expect(payloadOf(event({ data: '{"a":1}', contentType: 'application/vnd.x+json; charset=utf-8' })).kind).toBe('json');
  expect(payloadOf(event({ data: '{ no' }))).toMatchObject({ kind: 'text', broken: true, text: '{ no' });
  expect(payloadOf(event({ data: '' }))).toMatchObject({ kind: 'text', broken: false });
  expect(payloadOf(event({ data: '{}', contentType: 'text/markdown' }))).toMatchObject({ kind: 'text', broken: false });
  expect(payloadOf(event({ dataBase64: 'iVBO' }))).toMatchObject({
    kind: 'binary',
    contentType: 'application/octet-stream',
    bytes: Uint8Array.of(0x89, 0x50, 0x4e),
  });
});
