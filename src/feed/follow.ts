import { ApiError, type Position, type Query, type SequencedEvent, type StoreClient } from '../api/client';

const POLL_MS = 3000;
const BATCH_MS = 100;
const RETRY_MS = [1000, 2000, 5000, 10_000, 30_000];

/** `streaming` and `polling` are live, `retrying` will be again. */
export type LiveState = 'streaming' | 'polling' | 'retrying';

export interface FollowOptions {
  client: Pick<StoreClient, 'head' | 'read' | 'subscribe'>;
  query: Query | undefined;
  /** Only events after this position are reported. Null means all. */
  after: Position | null;
  /** Whether the server can stream. Otherwise it is asked again and again. */
  subscribe: boolean;
  signal: AbortSignal;
  onEvents: (events: SequencedEvent[]) => void;
  onState: (state: LiveState, error?: ApiError) => void;
  /** Whether asking may wait, because nobody looks. */
  idle?: () => boolean;
}

/**
 * Reports new events, in order and each exactly once, until the signal aborts.
 * It recovers from lost connections and rejects only if trying again is useless.
 */
export async function follow(options: FollowOptions): Promise<void> {
  const { client, query, subscribe, signal, onEvents, onState, idle = () => false } = options;
  let after = options.after;
  let failures = 0;
  let head: Position | null | undefined;

  const request = () => ({ ...(query && { query }), ...(after !== null && { after }) });

  const stream = async () => {
    let batch: SequencedEvent[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      clearTimeout(timer);
      timer = undefined;
      if (batch.length === 0 || signal.aborted) return;
      const events = batch;
      batch = [];
      onEvents(events);
    };
    try {
      const opened = () => {
        failures = 0;
        onState('streaming');
      };
      for await (const event of client.subscribe(request(), signal, opened)) {
        after = event.position;
        batch.push(event);
        timer ??= setTimeout(flush, BATCH_MS);
      }
    } finally {
      flush();
    }
  };

  const poll = async () => {
    for (;;) {
      if (head === undefined || !idle()) {
        const latest = await client.head(signal);
        if (latest !== head) {
          for (let more = true; more; ) {
            const page = await client.read(request(), signal);
            if (page.events.length > 0) onEvents(page.events);
            // Everything up to `head` has been seen, even if nothing matched.
            after = page.next ?? page.events.at(-1)?.position ?? page.head ?? after;
            more = page.next !== null;
          }
          head = latest;
        }
        failures = 0;
        onState('polling');
      }
      await sleep(POLL_MS, signal);
    }
  };

  while (!signal.aborted) {
    try {
      await (subscribe ? stream() : poll());
    } catch (error) {
      if (signal.aborted) return;
      if (!(error instanceof ApiError) || !error.temporary) throw error;
      onState('retrying', error);
      await sleep(RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]!, signal).catch(() => {});
    }
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });
}
