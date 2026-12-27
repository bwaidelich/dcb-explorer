import { describe, expect, test } from 'vitest';
import { addressSpace, parseStoreUrl } from '../src/api/address';
import { privateNetworkOptions } from '../src/api/client';

describe('parseStoreUrl', () => {
  test.each([
    ['http://127.0.0.1:8080/', 'http://127.0.0.1:8080'],
    ['localhost:8080', 'http://localhost:8080'],
    ['192.168.1.5:8080/dcb/', 'http://192.168.1.5:8080/dcb'],
    ['events.example/dcb', 'https://events.example/dcb'],
    ['  https://events.example  ', 'https://events.example'],
    ['http://events.example', 'http://events.example'],
  ])('%s', (input, expected) => expect(parseStoreUrl(input)).toBe(expected));

  test.each(['', 'ftp://x', 'https://user:pw@x', 'https://x/?a=1', 'https://x/#a', 'http://'])('rejects "%s"', (input) =>
    expect(() => parseStoreUrl(input)).toThrow(),
  );
});

test.each([
  ['http://localhost', 'loopback'],
  ['http://a.localhost', 'loopback'],
  ['http://127.1.2.3', 'loopback'],
  ['http://[::1]:80', 'loopback'],
  ['http://10.0.0.1', 'local'],
  ['http://172.16.0.1', 'local'],
  ['http://172.32.0.1', 'public'],
  ['http://nas.local', 'local'],
  ['http://10.example.com', 'public'],
])('address space of %s', (url, space) => expect(addressSpace(new URL(url))).toBe(space));

test('only an https page names the address space of an http store', () => {
  expect(privateNetworkOptions('http://127.0.0.1:8080', 'https:')).toEqual({ targetAddressSpace: 'loopback' });
  expect(privateNetworkOptions('http://10.0.0.1', 'https:')).toEqual({ targetAddressSpace: 'local' });
  expect(privateNetworkOptions('http://127.0.0.1:8080', 'http:')).toEqual({});
  expect(privateNetworkOptions('https://localhost', 'https:')).toEqual({});
});
