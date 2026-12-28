import { expect, test } from 'vitest';
import { readConfig } from '../src/config';

const read = (store: unknown) => readConfig({ store }, 'https://example.com/tools/explorer/').store;

test('takes an address or a path of a store', () => {
  expect(read('https://events.example.com/')).toBe('https://events.example.com');
  expect(read('http://localhost:8080')).toBe('http://localhost:8080');
  expect(read('/api')).toBe('https://example.com/api');
  expect(read('../')).toBe('https://example.com/tools');
  expect(read('./store')).toBe('https://example.com/tools/explorer/store');
});

test('lets everybody choose without a store', () => {
  expect(read(null)).toBeNull();
  expect(readConfig({}, 'https://example.com/').store).toBeNull();
});

test('says what is wrong', () => {
  for (const store of ['localhost:8080', 'example.com', '', 5, 'ftp://example.com', 'http://']) expect(() => read(store)).toThrow('"store" in config.json');
  expect(() => read('https://me:secret@example.com')).toThrow('token');
  expect(() => readConfig([], 'https://example.com/')).toThrow('object');
});
