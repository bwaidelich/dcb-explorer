import { afterEach, expect, test, vi } from 'vitest';
import { networkPermission } from '../src/api/permission';

afterEach(() => vi.unstubAllGlobals());

function browserThatKnows(known: Record<string, PermissionState>) {
  const query = vi.fn(async ({ name }: { name: string }) => {
    if (!(name in known)) throw new TypeError('unknown name');
    return { state: known[name] };
  });
  vi.stubGlobal('navigator', { permissions: { query } });
  return query;
}

test('asks for the kind of network the store is in', async () => {
  browserThatKnows({ 'loopback-network': 'denied', 'local-network': 'granted' });
  expect(await networkPermission('http://127.0.0.1:8080', 'https:')).toBe('denied');
  expect(await networkPermission('http://192.168.0.7:8080', 'https:')).toBe('granted');
});

test('knows the older name and browsers without any', async () => {
  browserThatKnows({ 'local-network-access': 'prompt' });
  expect(await networkPermission('http://127.0.0.1:8080', 'https:')).toBe('prompt');
  browserThatKnows({});
  expect(await networkPermission('http://127.0.0.1:8080', 'https:')).toBeNull();
});

test('does not ask if no permission is needed', async () => {
  const query = browserThatKnows({ 'loopback-network': 'prompt' });
  expect(await networkPermission('http://127.0.0.1:8080', 'http:')).toBeNull();
  expect(await networkPermission('https://store.example.com', 'https:')).toBeNull();
  expect(query).not.toHaveBeenCalled();
});
