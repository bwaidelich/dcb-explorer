import { ApiError, type Position, type Query, type ReadRequest, type SequencedEvent, type StoreClient, type StoreInfo } from '../api/client';
import { follow, type LiveState } from './follow';

const PAGE = 100;
/** More rows make the page slow. Older ones can be loaded again. */
const MAX_LIVE = 2000;
/** The most a page may hold. Servers lower it if that is too much for them. */
const COUNT_PAGE = 1000;

export type Order = 'newest' | 'oldest';

export interface FeedOptions {
  order: Order;
  /** Every event if left out. */
  query?: Query | undefined;
  /** Oldest first: only events after this position. Newest first: only events before it. */
  from?: Position | null;
  /** Gets every event that is read. */
  onEvents?: (events: SequencedEvent[]) => void;
}

/**
 * The events that match a query, page by page, and new ones as they happen.
 *
 * Positions are opaque, so nothing here compares or orders them. The order is
 * the one in which the server returns events.
 */
export class Feed {
  events = $state.raw<SequencedEvent[]>([]);
  /** Positions of events that arrived while the feed was open. */
  fresh = $state.raw<ReadonlySet<Position>>(new Set());
  loading = $state(false);
  /** Whether further events can be loaded at the end of the list. */
  more = $state(false);
  live = $state<LiveState | null>(null);
  error = $state.raw<ApiError | null>(null);

  /** How many events match, once somebody asked for it. */
  count = $state.raw<{ events: number; done: boolean } | null>(null);

  private next: Position | null;
  private readonly abort = new AbortController();
  private counting: AbortController | null = null;
  /** The position live updates continue after. */
  private followed: Position | null = null;
  private again: () => unknown = () => {};

  constructor(
    private readonly client: StoreClient,
    private readonly info: StoreInfo,
    private readonly options: FeedOptions,
  ) {
    this.next = options.from ?? null;
  }

  private get order(): Order {
    return this.options.order;
  }

  async start(): Promise<void> {
    this.again = () => this.start();
    const page = await this.load();
    if (!page) return;
    if (this.order === 'newest') {
      // New events are never before a position.
      if (this.options.from != null) return;
      // Whatever matches later comes after the newest match, or after the head if there is none.
      this.follow(page.events[0]?.position ?? page.head);
    } else if (!this.more) {
      this.follow(page.events.at(-1)?.position ?? page.head);
    }
  }

  async loadMore(): Promise<void> {
    if (this.loading || !this.more) return;
    this.again = () => this.loadMore();
    const page = await this.load();
    if (page && this.order === 'oldest' && !this.more) {
      this.follow(this.events.at(-1)?.position ?? page.head);
    }
  }

  /** Repeats what failed. */
  async retry(): Promise<void> {
    await this.again();
  }

  /** Reads all matching events, because the DCB HTTP API cannot count. */
  async countAll(): Promise<void> {
    this.cancelCount();
    const counting = (this.counting = new AbortController());
    const signal = AbortSignal.any([this.abort.signal, counting.signal]);
    let after = this.options.from ?? null;
    let events = 0;
    this.count = { events, done: false };
    try {
      do {
        const page = await this.client.read(this.request(after, COUNT_PAGE), signal);
        this.options.onEvents?.(page.events);
        events += page.events.length;
        after = page.next;
        this.count = { events, done: after === null };
      } while (after !== null);
    } catch (error) {
      if (signal.aborted) return;
      this.count = null;
      this.again = () => this.countAll();
      this.fail(error);
    }
  }

  cancelCount(): void {
    this.counting?.abort();
    this.count = null;
  }

  stop(): void {
    this.abort.abort();
  }

  private async load() {
    this.loading = true;
    this.error = null;
    try {
      const page = await this.client.read(this.request(this.next, PAGE), this.abort.signal);
      this.options.onEvents?.(page.events);
      this.events = [...this.events, ...page.events];
      this.next = page.next;
      this.more = page.next !== null;
      return page;
    } catch (error) {
      this.fail(error);
      return null;
    } finally {
      this.loading = false;
    }
  }

  private request(after: Position | null, limit: number): ReadRequest {
    return {
      ...(this.options.query && { query: this.options.query }),
      ...(after !== null && { after }),
      ...(this.order === 'newest' && { backwards: true }),
      limit,
    };
  }

  private follow(after: Position | null): void {
    this.followed = after;
    this.error = null;
    follow({
      client: this.client,
      query: this.options.query,
      after,
      subscribe: this.info.subscribe,
      signal: this.abort.signal,
      onEvents: (events) => this.add(events),
      onState: (state) => (this.live = state),
      idle: () => document.hidden,
    }).catch((error) => {
      this.live = null;
      this.again = () => this.follow(this.followed);
      this.fail(error);
    });
  }

  private add(events: SequencedEvent[]): void {
    this.followed = events.at(-1)?.position ?? this.followed;
    this.options.onEvents?.(events);
    this.fresh = new Set(events.map(({ position }) => position));
    if (this.order === 'oldest') {
      this.events = [...this.events, ...events];
      return;
    }
    const all = [...events.toReversed(), ...this.events];
    // A page that is being loaded continues at the end of the list, so that must not move.
    if (all.length > MAX_LIVE && !this.loading && this.events.length <= MAX_LIVE) {
      this.events = all.slice(0, MAX_LIVE);
      this.next = this.events.at(-1)!.position;
      this.more = true;
    } else {
      this.events = all;
    }
  }

  private fail(error: unknown): void {
    if (this.abort.signal.aborted) return;
    if (!(error instanceof ApiError)) console.error(error);
    this.error = error instanceof ApiError ? error : new ApiError('unexpected', 'Something went wrong in the explorer.');
  }
}
