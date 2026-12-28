import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { StoreClient } from '../src/api/client';
import { Dashboard } from '../src/dashboard/dashboard.svelte';
import { saveSources } from '../src/dashboard/saved';
import { Widget } from '../src/dashboard/widget.svelte';
import { eventsOf, startMemoryServer, type MemoryServer, type NewEvent } from './memory-server';

const total = 'untagged projection Total: integer = 0 { on A => increment event.data.n\n on B => decrement event.data.n }';
const list = 'untagged projection Order: integer[] = [] { on B => append event.data.n }';
const perKey = 'projection PerKey (tag key: Key): integer[] = [] { on A => append event.data.n\n on C => append event.data.n }';

const servers: MemoryServer[] = [];
const dashboards: Dashboard[] = [];
class FakeStorage {
  getItem(key: string) { return Object.hasOwn(this, key) ? (this as Record<string, unknown>)[key] : null; }
  setItem(key: string, value: string) { (this as Record<string, unknown>)[key] = value; }
  removeItem(key: string) { delete (this as Record<string, unknown>)[key]; }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new FakeStorage());
  vi.stubGlobal('sessionStorage', new FakeStorage());
  vi.stubGlobal('document', { hidden: false });
});
afterEach(async () => {
  dashboards.splice(0).forEach((dashboard) => dashboard.stop());
  await Promise.all(servers.splice(0).map((server) => server.close()));
  vi.unstubAllGlobals();
});

async function store(options: Record<string, unknown> = {}) {
  const server = await startMemoryServer(options);
  servers.push(server);
  return server;
}
function open(client: StoreClient, subscribe = true) {
  const dashboard = new Dashboard(client, { subscribe });
  dashboards.push(dashboard);
  void dashboard.start();
  return dashboard;
}
const sources = (url: string, ...all: string[]) => saveSources(url, all.map((source, index) => new Widget(`w${index}`, source)));
const isLive = (dashboard: Dashboard) => dashboard.widgets.every(({ phase }) => phase === 'live') && dashboard.live !== null;
const values = (dashboard: Dashboard) => dashboard.widgets.map(({ rows }) => rows.map(({ key, value }) => [...key, value]));

let number = 0;
const random = (): NewEvent => {
  const type = 'ABCD'[Math.floor(Math.random() * 4)]!;
  return { type, tags: [`key:${Math.floor(Math.random() * 3)}`], data: JSON.stringify({ n: number++ }) };
};

/** The values from all events, read at once. */
async function expected(client: StoreClient, ...all: string[]) {
  const widgets = all.map((source, index) => new Widget(`x${index}`, source));
  for (let after: string | null = null; ; ) {
    const page = await client.read({ ...(after !== null && { after }) });
    for (const event of page.events) for (const widget of widgets) widget.apply(event, JSON.parse(event.event.data!));
    if ((after = page.next) === null) break;
  }
  return widgets.map((widget) => (widget.publish(), widget.rows.map(({ key, value }) => [...key, value])));
}

test('counts every event exactly once while events, widgets and connections come and go', async () => {
  const server = await store({ events: Array.from({ length: 2500 }, random) });
  const client = new StoreClient(server.url);
  sources(server.url, total, list);
  const dashboard = open(client);

  let appending = true;
  const writer = (async () => {
    while (appending) await server.appendEvents(Array.from({ length: 1 + Math.floor(Math.random() * 4) }, random)).catch(() => {});
  })();
  await vi.waitFor(() => expect(isLive(dashboard)).toBe(true), 10_000);
  dashboard.add(perKey);
  await new Promise((resolve) => setTimeout(resolve, 150));
  server.drop();
  dashboard.add(total);
  dashboard.add(list);
  await new Promise((resolve) => setTimeout(resolve, 300));
  // Continues from what was saved, while events still arrive.
  dashboard.stop();
  const again = open(client);
  await new Promise((resolve) => setTimeout(resolve, 200));
  appending = false;
  await writer;

  const all = [total, list, perKey, total, list];
  const right = await expected(client, ...all);
  await vi.waitFor(() => {
    expect(isLive(again)).toBe(true);
    expect(values(again).map((rows) => rows.toSorted())).toEqual(right.map((rows) => rows.toSorted()));
  }, 10_000);
}, 30_000);

test('reads only new events when it is opened again', async () => {
  const server = await store({ events: Array.from({ length: 1500 }, random) });
  const client = new StoreClient(server.url);
  sources(server.url, total, perKey);
  const first = open(client);
  await vi.waitFor(() => expect(isLive(first)).toBe(true), 5000);
  first.stop();
  await server.appendEvents([{ type: 'A', tags: ['key:new'], data: '{"n":1}' }]);

  const read = vi.spyOn(client, 'read');
  const second = open(client);
  await vi.waitFor(() => expect(isLive(second)).toBe(true), 5000);
  expect(values(second).map((rows) => rows.toSorted())).toEqual((await expected(new StoreClient(server.url), total, perKey)).map((rows) => rows.toSorted()));
  const pages = await Promise.all(read.mock.results.map(({ value }) => value));
  expect(pages.flatMap(({ events }) => events)).toHaveLength(1);
});

test('notices another store at the same address', async () => {
  const server = await store({ events: [{ type: 'B', tags: [], data: '{"n":1}' }] });
  const client = new StoreClient(server.url);
  sources(server.url, list);
  const first = open(client);
  await vi.waitFor(() => expect(isLive(first)).toBe(true), 5000);
  first.stop();

  const other = await store({ events: [{ type: 'B', tags: [], data: '{"n":2}' }] });
  const moved = new StoreClient(server.url);
  const elsewhere = new StoreClient(other.url);
  for (const method of ['read', 'head', 'event', 'subscribe'] as const) {
    vi.spyOn(moved, method).mockImplementation(elsewhere[method].bind(elsewhere) as never);
  }
  const second = open(moved);
  await vi.waitFor(() => expect(isLive(second)).toBe(true), 5000);
  expect(values(second)).toEqual([[[[2]]]]);
});

test('can be stopped while it reads, and goes on where it was', async () => {
  const server = await store({ events: eventsOf(3000) });
  const client = new StoreClient(server.url);
  const count = 'untagged projection Count: integer = 0 { on Counted => increment 1 }';
  sources(server.url, count);
  const read = client.read.bind(client);
  let dashboard: Dashboard;
  const spy = vi.spyOn(client, 'read').mockImplementationOnce(async (...request) => {
    dashboard.pause(dashboard.widgets[0]!);
    return read(...request);
  });
  dashboard = open(client);
  await vi.waitFor(() => expect(dashboard.widgets[0]!.events).toBeGreaterThan(0));
  await new Promise((resolve) => setTimeout(resolve, 100));
  const stopped = dashboard.widgets[0]!.events;
  expect(stopped).toBeLessThan(3000);
  expect(spy).toHaveBeenCalledTimes(1);
  dashboard.resume(dashboard.widgets[0]!);
  await vi.waitFor(() => expect(values(dashboard)).toEqual([[[3000]]]), 5000);
});

test('works with an empty store, and with one that cannot stream', async () => {
  const server = await store({ capabilities: { subscribe: false } });
  sources(server.url, total);
  const dashboard = open(new StoreClient(server.url), false);
  await vi.waitFor(() => expect(isLive(dashboard)).toBe(true), 5000);
  await server.appendEvents([{ type: 'A', tags: [], data: '{"n":4}' }]);
  await vi.waitFor(() => expect(values(dashboard)).toEqual([[[4]]]), 5000);
});

test('keeps the values of a store with a token for the tab only', async () => {
  const server = await store({ token: 'secret', events: [{ type: 'B', tags: [], data: '{"n":1}' }] });
  sources(server.url, list);
  const dashboard = open(new StoreClient(server.url, 'secret'));
  await vi.waitFor(() => expect(isLive(dashboard)).toBe(true), 5000);
  dashboard.stop();
  expect(Object.keys(localStorage).join()).not.toContain('values');
  expect(Object.keys(sessionStorage).join()).toContain('values');
});

test('changes only how a widget looks without reading again, and keeps it', async () => {
  const server = await store({ events: Array.from({ length: 50 }, random) });
  const client = new StoreClient(server.url);
  const dashboard = open(client);
  dashboard.add(total, { type: 'number' });
  await vi.waitFor(() => expect(isLive(dashboard)).toBe(true));
  const [widget] = dashboard.widgets;
  dashboard.change(widget!.id, total, { type: 'goal', goal: 7 });
  expect(dashboard.widgets).toEqual([widget]);
  expect(widget!.phase).toBe('live');
  dashboard.stop();

  const again = open(client);
  expect(again.widgets[0]!.display).toEqual({ type: 'goal', goal: 7 });
  expect(values(again)).toEqual(values(dashboard));
});

test('previews a widget with the oldest events, without adding it', async () => {
  const server = await store({ events: Array.from({ length: 1200 }, () => ({ type: 'A', tags: [], data: '{"n":1}' })) });
  const dashboard = open(new StoreClient(server.url));
  const { widget, complete } = await dashboard.preview(total, new AbortController().signal);
  expect(widget.rows).toEqual([{ key: [], value: 1000 }]);
  expect(complete).toBe(false);
  expect(dashboard.widgets).toEqual([]);
  expect((await dashboard.preview(list, new AbortController().signal)).complete).toBe(true);
});
