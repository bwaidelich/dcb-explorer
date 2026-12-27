import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { StoreClient } from '../src/api/client';
import { eventsOf, startMemoryServer } from './memory-server';

const closing: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of closing.splice(0)) await close();
});

async function store(options = {}) {
  const server = await startMemoryServer(options);
  closing.push(server.close);
  return server;
}

async function fake(listener: RequestListener) {
  const server = createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  closing.push(() => server.close());
  return new StoreClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
}

test('describes the store', async () => {
  const { url } = await store({ capabilities: { subscribe: false } });
  expect(await new StoreClient(url).info()).toMatchObject({
    version: '0.1',
    store: 'Memory',
    server: 'Memory',
    pageSize: expect.any(Number),
    requestBytes: expect.any(Number),
    readBackwards: true,
    subscribe: false,
    capabilities: { subscribe: false, readBackwards: true },
  });
});

test('copes with servers that do not name themselves', async () => {
  const client = await fake((_, response) =>
    response.end(JSON.stringify({ protocol: 'dcb-http-api', version: '0.1', store: { name: 'S' }, capabilities: {} })),
  );
  expect(await client.info()).toMatchObject({ store: 'S', server: null, storeVersion: null, pageSize: null, subscribe: false });
});

test('reads pages', async () => {
  const { url } = await store({ events: eventsOf(150) });
  const client = new StoreClient(url);
  const first = await client.read({ backwards: true, limit: 100 });
  expect(first.events.map(({ position }) => position).slice(0, 2)).toEqual(['p150', 'p149']);
  const second = await client.read({ backwards: true, after: first.next! });
  expect(second.events).toHaveLength(50);
  expect(second.next).toBeNull();
});

test('sends the token', async () => {
  const { url } = await store({ token: 'secret' });
  expect(await new StoreClient(url, 'secret').head()).toBeNull();
  await expect(new StoreClient(url).head()).rejects.toMatchObject({
    kind: 'refused',
    status: 401,
    problem: 'unauthorized',
    temporary: false,
  });
});

test('tells failures apart', async () => {
  await expect(new StoreClient('http://127.0.0.1:1').info()).rejects.toMatchObject({ kind: 'unreachable', temporary: true });
  const website = await fake((_, response) => response.end('<html>'));
  await expect(website.info()).rejects.toMatchObject({ kind: 'unexpected' });
  const other = await fake((_, response) => response.end('{"hello":"world"}'));
  await expect(other.info()).rejects.toMatchObject({ kind: 'unexpected' });
  const broken = await fake((_, response) => response.writeHead(503).end('oops'));
  await expect(broken.info()).rejects.toMatchObject({ kind: 'refused', status: 503, temporary: true });
});

test('reports an error the server sends in a stream', async () => {
  const client = await fake((_, response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.end(
      'event: error\ndata: {"type":"https://dcb.events/http-api/problems/store-unavailable","title":"Store unavailable","status":503}\n\n',
    );
  });
  await expect(client.subscribe({}, new AbortController().signal).next()).rejects.toMatchObject({
    problem: 'store-unavailable',
    temporary: true,
  });
});
