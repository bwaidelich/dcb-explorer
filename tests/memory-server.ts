import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { memoryServer } from '../spec/conformance/src/memory-server.js';

export interface MemoryServer {
  url: string;
  append: (...types: string[]) => Promise<void>;
  /** Breaks all open connections. */
  drop: () => void;
  close: () => Promise<void>;
}

/** The reference server of the specification, on a free port. */
export async function startMemoryServer(options: Record<string, unknown> = {}): Promise<MemoryServer> {
  const server: Server = memoryServer(options);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const headers = { 'content-type': 'application/json', ...(options.token ? { authorization: `Bearer ${options.token}` } : {}) };
  return {
    url,
    append: async (...types) => {
      const events = types.map((type) => ({ type, tags: [], data: '{}' }));
      const { status } = await fetch(`${url}/append`, { method: 'POST', headers, body: JSON.stringify({ events }) });
      if (status !== 200) throw new Error(`append answered ${status}`);
    },
    drop: () => server.closeAllConnections(),
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

export const eventsOf = (count: number, type = 'Counted') =>
  Array.from({ length: count }, (_, index) => ({ type, tags: [`number:${index + 1}`], data: `{"number":${index + 1}}` }));
