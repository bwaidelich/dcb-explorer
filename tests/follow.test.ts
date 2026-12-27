import { afterEach, describe, expect, test, vi } from 'vitest';
import { StoreClient } from '../src/api/client';
import { follow, type FollowOptions } from '../src/feed/follow';
import { eventsOf, startMemoryServer, type MemoryServer } from './memory-server';

let server: MemoryServer;
let abort: AbortController;
afterEach(async () => {
  abort.abort();
  await server.close();
});

async function start(subscribe: boolean, events: object[] = [], options: Partial<FollowOptions> = {}) {
  server = await startMemoryServer({ events, capabilities: { subscribe } });
  abort = new AbortController();
  const types: string[] = [];
  const states: string[] = [];
  const done = follow({
    client: new StoreClient(server.url),
    query: undefined,
    after: null,
    subscribe,
    signal: abort.signal,
    onEvents: (batch) => types.push(...batch.map(({ event }) => event.type)),
    onState: (state) => states.push(state),
    ...options,
  });
  return { types, states, done };
}

describe.each([
  { subscribe: true, state: 'streaming' },
  { subscribe: false, state: 'polling' },
])('$state', { timeout: 20_000 }, ({ subscribe, state }) => {
  const soon = { timeout: 9000 };

  test('reports past and new events once and in order', async () => {
    const { types, states } = await start(subscribe, eventsOf(250));
    await vi.waitFor(() => expect(types).toHaveLength(250), soon);
    expect(states).toContain(state);
    await server.append('A', 'B');
    await server.append('C');
    await vi.waitFor(() => expect(types.slice(250)).toEqual(['A', 'B', 'C']), soon);
  });

  test('starts after a position and applies the query', async () => {
    const { types } = await start(subscribe, eventsOf(3), { after: 'p2', query: { items: [{ types: ['A'] }] } });
    await server.append('B');
    await server.append('A');
    await vi.waitFor(() => expect(types).toEqual(['A']), soon);
    await server.append('A');
    await vi.waitFor(() => expect(types).toEqual(['A', 'A']), soon);
  });

  test('stops', async () => {
    const { done, states } = await start(subscribe);
    await vi.waitFor(() => expect(states).toContain(state));
    abort.abort();
    await done;
  });

  test('gives up if trying again is useless', async () => {
    const { done } = await start(subscribe, eventsOf(1), { after: 'nonsense' });
    await expect(done).rejects.toMatchObject({ status: 400 });
  });
});

test('continues where it was after the connection broke', async () => {
  const { types, states } = await start(true);
  await vi.waitFor(() => expect(states).toEqual(['streaming']));
  await server.append('A');
  await vi.waitFor(() => expect(types).toEqual(['A']));
  server.drop();
  await vi.waitFor(() => expect(states).toContain('retrying'));
  await server.append('B');
  await vi.waitFor(() => expect(types).toEqual(['A', 'B']), { timeout: 4000 });
});
