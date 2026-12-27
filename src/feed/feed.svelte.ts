import { ApiError, type Position, type Query, type SequencedEvent, type StoreClient, type StoreInfo } from '../api/client';
import { follow, type LiveState } from './follow';

const PAGE = 100;
/** More rows make the page slow. Older ones can be loaded again. */
const MAX_LIVE = 2000;

export type Order = 'newest' | 'oldest';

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

  private next: Position | null = null;
  private readonly abort = new AbortController();

  constructor(
    private readonly client: StoreClient,
    private readonly info: StoreInfo,
    readonly order: Order,
    private readonly query?: Query,
  ) {}

  async start(): Promise<void> {
    const page = await this.load();
    if (!page) return;
    if (this.order === 'newest') {
      // Whatever matches later comes after the newest match, or after the head if there is none.
      this.follow(page.events[0]?.position ?? page.head);
    } else if (!this.more) {
      this.follow(page.events.at(-1)?.position ?? page.head);
    }
  }

  async loadMore(): Promise<void> {
    if (this.loading || !this.more) return;
    const page = await this.load();
    if (page && this.order === 'oldest' && !this.more) {
      this.follow(this.events.at(-1)?.position ?? page.head);
    }
  }

  /** Repeats what failed. */
  async retry(): Promise<void> {
    if (this.events.length === 0) await this.start();
    else if (this.more) await this.loadMore();
  }

  stop(): void {
    this.abort.abort();
  }

  private async load() {
    this.loading = true;
    this.error = null;
    try {
      const page = await this.client.read(
        {
          ...(this.query && { query: this.query }),
          ...(this.next !== null && { after: this.next }),
          ...(this.order === 'newest' && { backwards: true }),
          limit: PAGE,
        },
        this.abort.signal,
      );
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

  private follow(after: Position | null): void {
    follow({
      client: this.client,
      query: this.query,
      after,
      subscribe: this.info.subscribe,
      signal: this.abort.signal,
      onEvents: (events) => this.add(events),
      onState: (state) => (this.live = state),
      idle: () => document.hidden,
    }).catch((error) => {
      this.live = null;
      this.fail(error);
    });
  }

  private add(events: SequencedEvent[]): void {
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
