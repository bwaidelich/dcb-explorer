import { beforeEach, expect, test, vi } from 'vitest';
import { isModel, readModel } from '../src/queries/model';
import { Catalog } from '../src/queries/catalog.svelte';
import { exportQueries, importQueries, isExport, loadQueries, saveQueries, type SavedQuery } from '../src/queries/saved';

const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  });
});

const queries: SavedQuery[] = [
  { id: '1', name: 'Course 1', items: [{ types: [], tags: ['course:c1'] }] },
  { id: '2', name: 'Everything', items: [] },
];
const withoutIds = (list: SavedQuery[]) => list.map(({ name, items }) => ({ name, items }));

test('keeps queries per store', () => {
  expect(saveQueries('http://a', queries)).toBe(true);
  expect(withoutIds(loadQueries('http://a'))).toEqual(withoutIds(queries));
  expect(loadQueries('http://b')).toEqual([]);
});

test('drops only what is broken in the storage', () => {
  storage.set('dcb-explorer.queries:http://a', JSON.stringify([{ name: 'Broken', query: 1 }, null, { name: 'Fine', query: { all: true } }]));
  expect(loadQueries('http://a').map(({ name }) => name)).toEqual(['Fine']);
  storage.set('dcb-explorer.queries:http://a', '{');
  expect(loadQueries('http://a')).toEqual([]);
});

test('imports what it exported, each query once', () => {
  const file: unknown = JSON.parse(exportQueries(queries));
  if (!isExport(file)) throw new Error('not recognized');
  expect(withoutIds(importQueries(file, []))).toEqual(withoutIds(queries));
  expect(importQueries(file, queries)).toEqual(queries);
  expect(importQueries(file, queries.slice(1))).toHaveLength(2);
  expect(() => importQueries({ ...file, version: 2 }, [])).toThrow('newer version');
  expect(() => importQueries({ version: 1, queries: [{ name: 'X', query: {} }] }, [])).toThrow('Query "X"');
});

const event = (type: string, ...tags: string[]) => ({ position: '1', event: { type, tags } });

test('suggests types and tags that were read', () => {
  const catalog = new Catalog('http://a');
  catalog.addEvents([event('CourseDefined', 'course:c10', 'urgent'), event('StudentRegistered', 'student:s1', 'course:c2')]);
  const values = (list: { value: string }[]) => list.map(({ value }) => value);

  expect(values(catalog.suggest('', []))).toEqual(['CourseDefined', 'StudentRegistered', 'course:', 'student:', 'urgent']);
  expect(values(catalog.suggest('defined', []))).toEqual(['CourseDefined']);
  expect(values(catalog.suggest('cou', []))).toEqual(['CourseDefined', 'course:', 'course:c2', 'course:c10']);
  expect(values(catalog.suggest('student', ['StudentRegistered']))).toEqual(['student:', 'student:s1']);
  expect(values(catalog.suggest('#', []))).toEqual(['course:', 'student:', 'urgent']);
  expect(values(catalog.suggest('#course:', []))).toEqual(['course:c2', 'course:c10']);
  expect(values(catalog.suggest('#S1', []))).toEqual(['student:s1']);
});

test('remembers types and prefixes, but no whole tags', () => {
  new Catalog('http://a').addEvents([event('PersonRegistered', 'email:someone@example.com')]);
  expect([...storage.values()].join()).not.toContain('someone');
  const later = new Catalog('http://a');
  expect(later.suggest('', [])).toEqual([
    { kind: 'type', value: 'PersonRegistered' },
    { kind: 'tag', value: 'email:', partial: true },
  ]);
  expect(new Catalog('http://b').suggest('', [])).toEqual([]);
});

test('reads types and tags of a model', () => {
  const model = {
    dcbModelVersion: '10.0',
    name: 'Courses',
    eventDefinitions: [{ name: 'CourseDefined' }, { name: 'CourseArchived' }],
    customTypeDefinitions: [
      { name: 'CourseId', isTag: true },
      { name: 'StudentId', isTag: true, tagSchema: 'student:{value}' },
      { name: 'Money' },
    ],
  };
  expect(isModel(model)).toBe(true);
  expect(isModel(null)).toBe(false);
  expect(readModel(model)).toEqual({ name: 'Courses', types: ['CourseDefined', 'CourseArchived'], prefixes: ['CourseId:', 'student:'] });
});
