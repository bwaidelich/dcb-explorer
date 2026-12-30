import { afterEach, expect, test, vi } from 'vitest';
import { StoreClient } from '../src/api/client';
import { forgetSnapshots } from '../src/dashboard/saved';
import { exportDashboard, readDashboard } from '../src/dashboard/shared';

afterEach(() => vi.unstubAllGlobals());

test('reads the dashboard that it exported', () => {
  const widgets = [{ source: 'a', display: { type: 'goal' as const, goal: 5 } }, { source: 'b', display: null }];
  const file = exportDashboard(widgets);
  expect(readDashboard(JSON.parse(file))).toEqual(widgets);
});

test('refuses other files', () => {
  const file = { format: 'dcb-explorer-dashboard', version: 1, widgets: [] };
  for (const value of [null, [], 5, { format: 'dcb-explorer-queries' }]) expect(() => readDashboard(value)).toThrow('not a dashboard');
  expect(() => readDashboard({ ...file, version: 2 })).toThrow('newer version');
  expect(() => readDashboard({ ...file, widgets: [{ source: 'a' }, null] })).toThrow('Widget 2');
});

test('keeps values only for somebody it can tell from others', () => {
  vi.stubGlobal('location', { origin: 'https://app.test' });
  const keeps = (url: string, token: string | null, user: string | null) => new StoreClient(url, token, user).keeps;
  expect(keeps('https://app.test/store', null, null)).toBe('nothing');
  expect(keeps('https://app.test/store', null, '1')).toBe('tab');
  expect(keeps('https://app.test/store', 'secret', null)).toBe('tab');
  expect(keeps('https://store.test', null, null)).toBe('always');
  expect(keeps('https://store.test', null, '1')).toBe('tab');
});

test('forgets the values of the other users of a store', () => {
  const scope = (url: string, user: string | null) => new StoreClient(url, null, user).scope;
  const all = [scope('http://a', null), scope('http://a', 'x@y#1'), scope('http://a', '2'), scope('http://a/b', '2')];
  const storage = Object.fromEntries(all.map((scope) => [`dcb-explorer.values:${scope}#id`, '{}']));
  Object.defineProperty(storage, 'removeItem', { value: (key: string) => delete storage[key] });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('sessionStorage', storage);
  forgetSnapshots('http://a', scope('http://a', 'x@y#1'));
  expect(Object.keys(storage)).toEqual([1, 3].map((index) => `dcb-explorer.values:${all[index]}#id`));
  forgetSnapshots('http://a');
  expect(Object.keys(storage)).toHaveLength(1);
});
