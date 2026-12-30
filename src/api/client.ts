import { addressSpace } from './address';
import type { components } from './schema';
import { serverSentEvents } from './sse';

type Schemas = components['schemas'];
export type Position = Schemas['Position'];
export type Query = Schemas['Query'];
export type SequencedEvent = Schemas['SequencedEvent'];
export type ReadResponse = Schemas['ReadResponse'];
export type ReadRequest = Partial<Schemas['ReadRequest']>;
export type SubscribeRequest = Schemas['SubscribeRequest'];
type Problem = Schemas['Problem'];

/** What the explorer uses of the answer of `GET /`. */
export interface StoreInfo {
  version: string;
  store: string;
  storeVersion: string | null;
  server: string | null;
  serverVersion: string | null;
  readBackwards: boolean;
  subscribe: boolean;
  /** Everything the server says it supports or not, also what the explorer does not know. */
  capabilities: Record<string, boolean>;
  /** The most events in one answer. */
  pageSize: number | null;
  /** The most bytes in one request. */
  requestBytes: number | null;
}

const PROBLEMS = 'https://dcb.events/http-api/problems/';
const TIMEOUT_MS = 20_000;
/** Servers send something at least every 30 seconds. */
const SILENCE_MS = 45_000;

/**
 * - `unreachable`: no answer. Browsers do not tell pages why.
 * - `refused`: the server answered with an error.
 * - `unexpected`: the answer is not what the DCB HTTP API defines.
 */
export type FailureKind = 'unreachable' | 'refused' | 'unexpected';

export class ApiError extends Error {
  override name = 'ApiError';

  constructor(
    readonly kind: FailureKind,
    message: string,
    readonly status?: number,
    /** The name of the problem, such as `not-supported`. */
    readonly problem?: string,
  ) {
    super(message);
  }

  /** Whether the same request may succeed later. */
  get temporary(): boolean {
    return this.kind === 'unreachable' || (this.status !== undefined && (this.status >= 502 || this.status === 429));
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const textOf = (value: unknown) => (typeof value === 'string' ? value : null);
const numberOf = (value: unknown) => (typeof value === 'number' ? value : null);

/** Reads from an event store via the DCB HTTP API. It never writes. */
export class StoreClient {
  constructor(
    readonly url: string,
    private readonly token: string | null = null,
    /** Who is signed in to the application around the explorer, if it says so. */
    private readonly user: string | null = null,
  ) {}

  /** Whom everything belongs to that the browser keeps. An address has no "@" before its first "/". */
  get scope(): string {
    return this.user === null ? this.url : `${encodeURIComponent(this.user)}@${this.url}`;
  }

  /**
   * How long the browser may keep values that were computed from events. Those
   * of a protected store do not outlive the browser tab, like its token. A store
   * on the origin of the page may be protected by a session, which cannot be
   * seen. Without a user, somebody else may be signed in after a reload.
   */
  get keeps(): 'always' | 'tab' | 'nothing' {
    if (this.token !== null || this.user !== null) return 'tab';
    return this.sameOrigin ? 'nothing' : 'always';
  }

  /** The browser sends the cookies of the page then, so its login counts. */
  private get sameOrigin(): boolean {
    return new URL(this.url).origin === globalThis.location?.origin;
  }

  async info(signal?: AbortSignal): Promise<StoreInfo> {
    const info = await this.json('GET', '/', undefined, signal);
    if (!isObject(info) || info.protocol !== 'dcb-http-api' || !isObject(info.store) || !isObject(info.capabilities)) {
      throw new ApiError('unexpected', 'This address does not offer the DCB HTTP API.');
    }
    const { version, store, server, capabilities, limits } = info;
    return {
      version: String(version),
      store: String(store.name),
      storeVersion: textOf(store.version),
      // Servers from before 27 December 2026 do not send it.
      server: isObject(server) ? String(server.name) : null,
      serverVersion: isObject(server) ? textOf(server.version) : null,
      readBackwards: capabilities.readBackwards === true,
      subscribe: capabilities.subscribe === true,
      capabilities: Object.fromEntries(
        Object.entries(capabilities).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'),
      ),
      pageSize: isObject(limits) ? numberOf(limits.pageSize) : null,
      requestBytes: isObject(limits) ? numberOf(limits.requestBytes) : null,
    };
  }

  async head(signal?: AbortSignal): Promise<Position | null> {
    const answer = (await this.json('GET', '/head', undefined, signal)) as Schemas['Head'];
    return answer.head;
  }

  async read(request: ReadRequest, signal?: AbortSignal): Promise<ReadResponse> {
    const page = await this.json('POST', '/read', request, signal);
    if (!isObject(page) || !Array.isArray(page.events)) {
      throw new ApiError('unexpected', 'The server answered with something other than events.');
    }
    return page as unknown as ReadResponse;
  }

  /** `null` if no event has this position. */
  async event(position: Position, signal?: AbortSignal): Promise<SequencedEvent | null> {
    try {
      const event = await this.json('GET', `/events/${encodeURIComponent(position)}`, undefined, signal);
      if (!isObject(event) || !isObject(event.event)) {
        throw new ApiError('unexpected', 'The server answered with something other than an event.');
      }
      return event as unknown as SequencedEvent;
    } catch (error) {
      if (error instanceof ApiError && error.problem === 'event-not-found') return null;
      throw error;
    }
  }

  /**
   * Matching events after a position, then new ones as they are appended. It
   * ends only by an error or the signal, and yields what arrived together.
   */
  async *subscribe(request: SubscribeRequest, signal: AbortSignal, onOpen = () => {}): AsyncGenerator<SequencedEvent> {
    const silence = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => silence.abort(), SILENCE_MS);
    };
    alive();
    try {
      const response = await this.fetch('POST', '/subscribe', request, AbortSignal.any([signal, silence.signal]));
      if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
        throw new ApiError('unexpected', 'The server did not answer with a stream.');
      }
      onOpen();
      for await (const { event, data } of serverSentEvents(response.body, alive)) {
        if (event === 'error') throw problemError(JSON.parse(data), 503);
        if (event === 'event') yield JSON.parse(data) as SequencedEvent;
      }
      throw new ApiError('unreachable', 'The server closed the stream.');
    } catch (error) {
      if (error instanceof ApiError || signal.aborted) throw error;
      if (error instanceof SyntaxError) throw new ApiError('unexpected', 'The stream contains invalid JSON.');
      throw new ApiError('unreachable', 'The connection was lost.');
    } finally {
      clearTimeout(timer!);
    }
  }

  private async json(method: string, path: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const response = await this.fetch(method, path, body, signal ? AbortSignal.any([signal, timeout]) : timeout, signal);
    try {
      return await response.json();
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof SyntaxError) throw new ApiError('unexpected', 'The server did not answer with JSON.');
      throw new ApiError('unreachable', 'The connection was lost.');
    }
  }

  private async fetch(
    method: string,
    path: string,
    body: unknown,
    signal: AbortSignal,
    callerSignal: AbortSignal | undefined = signal,
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    let response: Response;
    try {
      response = await fetch(this.url + path, {
        method,
        headers,
        signal,
        credentials: 'same-origin',
        cache: 'no-store',
        ...(body !== undefined && { body: JSON.stringify(body) }),
        ...privateNetworkOptions(this.url),
      });
    } catch (error) {
      if (callerSignal?.aborted) throw error;
      throw new ApiError('unreachable', 'The event store did not answer.');
    }
    // Some applications answer with their login page instead of an error.
    const toLogin = response.redirected && response.headers.get('content-type')?.startsWith('text/html');
    if (this.token === null && this.sameOrigin && (response.status === 401 || toLogin)) {
      throw new ApiError('refused', 'You are not signed in, or your session has ended.', 401);
    }
    if (response.ok) return response;
    throw problemError(await response.json().catch(() => null), response.status);
  }
}

/** What the explorer needs of a store. */
export type EventStore = Pick<StoreClient, keyof StoreClient>;

function problemError(problem: Partial<Problem> | null, status: number): ApiError {
  const type = typeof problem?.type === 'string' ? problem.type : '';
  const name = type.startsWith(PROBLEMS) ? type.slice(PROBLEMS.length) : undefined;
  const message = problem?.detail ?? problem?.title ?? `The server answered with status ${status}.`;
  return new ApiError('refused', message, problem?.status ?? status, name);
}

/**
 * Chrome lets an https page call http on the own machine or network only if the
 * request says so. The user is then asked for permission.
 * https://developer.chrome.com/blog/local-network-access
 */
export function privateNetworkOptions(
  url: string,
  pageProtocol: string | undefined = globalThis.location?.protocol,
): { targetAddressSpace?: 'loopback' | 'local' } {
  const target = new URL(url);
  const space = addressSpace(target);
  if (pageProtocol !== 'https:' || target.protocol !== 'http:' || space === 'public') return {};
  return { targetAddressSpace: space };
}
