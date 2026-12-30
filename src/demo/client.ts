import { ApiError, type EventStore, type Position, type Query, type ReadRequest, type ReadResponse, type SequencedEvent, type StoreInfo, type SubscribeRequest } from '../api/client';
import { Campus } from './campus';

/** Stands where other stores have their address. */
export const DEMO_URL = 'demo:';

const HISTORY = 600;
const HISTORY_MS = 30 * 24 * 60 * 60 * 1000;
const PAGE = 100;
const EVENT_MS = 4000;

/** An event store in the browser with made up events. New ones appear as long as somebody listens. */
export class DemoClient implements EventStore {
  readonly url = DEMO_URL;
  readonly scope = DEMO_URL;
  /** The next time there are other events, so no value may be continued. */
  readonly keeps = 'nothing';

  private readonly campus = new Campus(7);
  private readonly log: SequencedEvent[] = [];
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(now = Date.now()) {
    const step = HISTORY_MS / HISTORY;
    for (let i = 0; i < HISTORY; i++) this.record(now - (HISTORY - i - this.campus.random()) * step);
  }

  async info(): Promise<StoreInfo> {
    return {
      version: '0.1',
      store: 'Demo',
      storeVersion: null,
      server: null,
      serverVersion: null,
      readBackwards: true,
      subscribe: true,
      capabilities: { append: false, readBackwards: true, subscribe: true, contentType: true },
      pageSize: PAGE,
      requestBytes: null,
    };
  }

  async head(): Promise<Position | null> {
    return this.log.at(-1)?.position ?? null;
  }

  async read({ query, after, backwards = false, limit = PAGE }: ReadRequest): Promise<ReadResponse> {
    const start = after === undefined ? undefined : this.indexOf(after);
    const candidates = backwards ? this.log.slice(0, start).reverse() : this.log.slice(start === undefined ? 0 : start + 1);
    const matching = candidates.filter((event) => matches(query, event));
    const events = matching.slice(0, Math.min(limit, PAGE));
    return {
      events,
      next: matching.length > events.length ? events.at(-1)!.position : null,
      head: await this.head(),
    };
  }

  async event(position: Position): Promise<SequencedEvent | null> {
    return this.log.find((event) => event.position === position) ?? null;
  }

  async *subscribe({ query, after }: SubscribeRequest, signal: AbortSignal, onOpen = () => {}): AsyncGenerator<SequencedEvent> {
    let index = after === undefined ? 0 : this.indexOf(after) + 1;
    let wake = () => {};
    const notify = () => wake();
    this.listeners.add(notify);
    signal.addEventListener('abort', notify);
    this.timer ??= setInterval(() => this.append(), EVENT_MS);
    try {
      onOpen();
      for (;;) {
        signal.throwIfAborted();
        if (index === this.log.length) {
          await new Promise<void>((resolve) => (wake = resolve));
          continue;
        }
        const event = this.log[index++]!;
        if (matches(query, event)) yield event;
      }
    } finally {
      signal.removeEventListener('abort', notify);
      this.listeners.delete(notify);
      if (this.listeners.size === 0) {
        clearInterval(this.timer);
        this.timer = undefined;
      }
    }
  }

  private append(): void {
    this.record(Date.now());
    for (const notify of this.listeners) notify();
  }

  private record(time: number): void {
    this.log.push({ position: String(this.log.length + 1), recordedAt: new Date(time).toISOString(), event: this.campus.next() });
  }

  private indexOf(position: Position): number {
    const index = this.log.findIndex((event) => event.position === position);
    if (index < 0) throw new ApiError('refused', `${position} is not a position`, 400, 'invalid-request');
    return index;
  }
}

function matches(query: Query | undefined, { event }: SequencedEvent): boolean {
  if (!query || 'all' in query) return true;
  return query.items.some(
    ({ types, tags }) => (!types || types.includes(event.type)) && (!tags || tags.every((tag) => event.tags.includes(tag))),
  );
}
