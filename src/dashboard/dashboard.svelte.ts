import { ApiError, type Position, type Query, type SequencedEvent, type EventStore, type StoreInfo } from '../api/client';
import { follow, type LiveState } from '../feed/follow';
import { newId } from '../storage';
import type { Display } from './display';
import { loadSnapshot, loadSources, removeSnapshot, saveSnapshot, saveSources } from './saved';
import { isShared, loadShared, sharedId } from './shared';
import { hashOf, Widget } from './widget.svelte';

/** The most a page may hold. Servers lower it if that is too much for them. */
const PAGE = 1000;
const SAVE_MS = 5000;
const RETRY_MS = 5000;

export interface Setup {
  /** The address of a dashboard for everybody, which comes first and cannot be changed here. */
  shared: string | null;
  /** Whether somebody can have widgets of their own. */
  own: boolean;
}

/**
 * The widgets of a store, kept up to date by one subscription.
 *
 * A new widget first reads all its events on its own, while the others go on.
 * Then it joins them. All widgets have to continue after the same position then,
 * and positions can be compared for equality only:
 *
 * 1. The subscription ends, and the head is asked for.
 * 2. Every widget reads on to the end. So it has seen all its events up to that
 *    head, and maybe later ones. Their positions are remembered.
 * 3. One subscription starts after that head. A widget skips what it remembers.
 */
export class Dashboard {
  widgets = $state.raw<Widget[]>([]);
  live = $state<LiveState | null>(null);
  error = $state.raw<ApiError | null>(null);
  /** Why the shared widgets are missing. */
  sharedProblem = $state<string | null>(null);
  loading = $state(false);

  private readonly abort = new AbortController();
  private following: { abort: AbortController; done: Promise<void> } | null = null;
  private joining: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setInterval> | undefined;
  /** Widgets that a read is moving on, so that no second one does. */
  private readonly busy = new Set<Widget>();
  /** Widgets with values that were not saved yet. */
  private readonly changed = new Set<Widget>();

  constructor(
    private readonly client: EventStore,
    private readonly info: Pick<StoreInfo, 'subscribe'>,
    private readonly onEvents: (events: SequencedEvent[]) => void = () => {},
    readonly setup: Setup = { shared: null, own: true },
  ) {}

  async start(): Promise<void> {
    this.timer = setInterval(() => this.save(), SAVE_MS);
    if (this.setup.own) this.widgets = loadSources(this.client.scope).map((saved) => this.restore(saved));
    await Promise.all([this.read(this.widgets), this.loadShared()]);
  }

  async loadShared(): Promise<void> {
    if (this.setup.shared === null || this.loading) return;
    this.loading = true;
    this.sharedProblem = null;
    try {
      const shared = await loadShared(this.setup.shared, this.abort.signal);
      if (this.abort.signal.aborted) return;
      const widgets = shared.map((widget, index) => this.restore({ id: sharedId(index), ...widget }));
      this.widgets = [...widgets, ...this.own];
      void this.read(widgets);
    } catch (error) {
      if (!this.abort.signal.aborted) this.sharedProblem = (error as Error).message;
    } finally {
      this.loading = false;
    }
  }

  /** The widgets that can be changed. */
  get own(): Widget[] {
    return this.widgets.filter((widget) => !isShared(widget));
  }

  stop(): void {
    this.save();
    clearInterval(this.timer);
    this.abort.abort();
  }

  /** Whether the browser kept it. */
  add(source: string, display: Display | null = null): boolean {
    const widget = new Widget(newId(), source, display);
    this.widgets = [...this.widgets, widget];
    void this.read([widget]);
    return this.saveSources();
  }

  change(id: string, source: string, display: Display | null = null): boolean {
    const same = this.widgets.find((widget) => widget.id === id && widget.source === source && !widget.broken && (!display || widget.canShow(display.type)));
    if (same) {
      same.display = display;
      return this.saveSources();
    }
    const widget = new Widget(id, source, display);
    removeSnapshot(this.client, id);
    this.widgets = this.widgets.map((other) => (other.id === id ? widget : other));
    void this.read([widget]);
    return this.saveSources();
  }

  remove(id: string): void {
    this.widgets = this.widgets.filter((widget) => widget.id !== id);
    removeSnapshot(this.client, id);
    this.saveSources();
  }

  /** Puts a widget at another place among the own ones. `saveOrder` keeps it. */
  move(id: string, index: number): void {
    const widget = this.own.find((widget) => widget.id === id);
    if (widget) this.arrange(this.own.filter((other) => other !== widget).toSpliced(index, 0, widget));
  }

  /** Widgets that are not in the order come last. */
  restoreOrder(ids: string[]): void {
    const place = (id: string) => (ids.includes(id) ? ids.indexOf(id) : ids.length);
    this.arrange(this.own.toSorted((a, b) => place(a.id) - place(b.id)));
  }

  saveOrder(): void {
    this.saveSources();
  }

  /** What a widget would show for the oldest events, and whether these are all. */
  async preview(source: string, signal: AbortSignal): Promise<{ widget: Widget; complete: boolean }> {
    // With everything that any display needs.
    const widget = new Widget('preview', source, { type: 'trends' });
    const query = queryOf([widget]);
    if (!query) return { widget, complete: true };
    let after: Position | null = null;
    do {
      const page = await this.client.read({ query, ...(after !== null && { after }), limit: PAGE - widget.events }, signal);
      this.onEvents(page.events);
      for (const event of page.events) widget.apply(event, dataOf(event));
      widget.publish();
      after = page.next;
    } while (after !== null && !widget.broken && widget.events < PAGE);
    widget.phase = 'live';
    return { widget, complete: after === null };
  }

  /** A widget that is still reading keeps what it has. */
  pause(widget: Widget): void {
    if (widget.phase === 'reading') widget.phase = 'stopped';
  }

  resume(widget: Widget): void {
    if (widget.phase !== 'stopped') return;
    widget.phase = 'reading';
    void this.read([widget]);
  }

  /** Goes on after an error. */
  retry(): void {
    this.error = null;
    void this.read(this.widgets.filter(({ phase }) => phase === 'reading'));
  }

  save(): void {
    for (const widget of this.changed) if (this.widgets.includes(widget)) saveSnapshot(this.client, widget);
    this.changed.clear();
  }

  private arrange(own: Widget[]): void {
    this.widgets = [...this.widgets.filter(isShared), ...own];
  }

  private restore({ id, source, display }: Pick<Widget, 'id' | 'source' | 'display'>): Widget {
    return new Widget(id, source, display, loadSnapshot(this.client, id, source));
  }

  private saveSources(): boolean {
    return saveSources(this.client.scope, this.own);
  }

  private async read(widgets: Widget[]): Promise<void> {
    const waiting = widgets.filter((widget) => !widget.broken && !this.busy.has(widget));
    for (const widget of waiting) this.busy.add(widget);
    let verified: Widget[] = [];
    try {
      verified = await this.verify(waiting);
      for (const widget of verified) this.busy.add(widget);
      if (verified.length === 0) await this.join();
      await Promise.all(
        byCursor(verified).map(async (group) => {
          await this.catchUp(group);
          for (const widget of group) this.busy.delete(widget);
          await this.join();
        }),
      );
    } catch (error) {
      this.fail(error);
    } finally {
      for (const widget of [...waiting, ...verified]) this.busy.delete(widget);
    }
  }

  /** Whoever empties or replaces a store does not tell. Then the old values are wrong. */
  private async verify(widgets: Widget[]): Promise<Widget[]> {
    const checks = new Map<string, Promise<boolean>>();
    const check = async ({ position, hash }: { position: Position; hash: string }) => {
      const found = await this.client.event(position, this.abort.signal).catch((error) => {
        // Another store may not even understand the position.
        if (error instanceof ApiError && !error.temporary && error.status !== 401) return null;
        throw error;
      });
      return found !== null && hashOf(found.event) === hash;
    };
    return Promise.all(
      widgets.map(async (widget) => {
        if (!widget.mark) return widget;
        const key = widget.mark.position + widget.mark.hash;
        if (!checks.has(key)) checks.set(key, check(widget.mark));
        if (await checks.get(key)) return widget;
        const fresh = new Widget(widget.id, widget.source, widget.display);
        this.widgets = this.widgets.map((other) => (other === widget ? fresh : other));
        return fresh;
      }),
    );
  }

  /** Reads to the end. All of the widgets have to be at the same cursor. Returns what was read. */
  private async catchUp(widgets: Widget[]): Promise<Set<Position>> {
    const seen = new Set<Position>();
    for (let active = widgets; ; ) {
      active = active.filter((widget) => {
        const goesOn = widget.phase !== 'stopped' && !widget.broken && this.widgets.includes(widget);
        // Once it has missed a page, only a read of its own can continue it.
        if (!goesOn) this.busy.delete(widget);
        return goesOn;
      });
      const query = queryOf(active);
      if (!query) return seen;
      const after = active[0]!.cursor;
      const page = await this.client.read({ query, ...(after !== null && { after }), limit: PAGE }, this.abort.signal);
      this.apply(active, page.events, page.next ?? page.events.at(-1)?.position ?? page.head ?? after);
      for (const { position } of page.events) seen.add(position);
      if (page.next !== null) continue;
      for (const widget of active) {
        widget.ahead.clear();
        if (widget.phase === 'reading') widget.phase = 'ready';
      }
      return seen;
    }
  }

  private apply(widgets: Widget[], events: SequencedEvent[], cursor: Position | null): void {
    this.onEvents(events);
    // One that is stopped meanwhile takes this page, too, so that its values fit its cursor.
    for (const event of events) {
      const data = dataOf(event);
      for (const widget of widgets) if (!widget.ahead.delete(event.position)) widget.apply(event, data);
    }
    for (const widget of widgets) {
      widget.cursor = cursor;
      widget.publish();
      this.changed.add(widget);
    }
  }

  /** One after the other, because each ends the subscription of the one before. */
  private join(): Promise<void> {
    const joined = this.joining.then(() => this.joinNow());
    this.joining = joined.catch(() => {});
    return joined;
  }

  private async joinNow(): Promise<void> {
    this.following?.abort.abort();
    await this.following?.done;
    this.following = null;
    const { signal } = this.abort;
    signal.throwIfAborted();

    const head = await this.client.head(signal);
    const ready = this.widgets.filter(({ phase, broken }) => !broken && (phase === 'ready' || phase === 'live'));
    await Promise.all(
      byCursor(ready).map(async (group) => {
        const seen = await this.catchUp(group);
        for (const widget of group) {
          widget.cursor = head;
          widget.ahead = new Set(seen);
          widget.phase = 'live';
        }
      }),
    );

    const query = queryOf(ready);
    if (!query) {
      this.live = null;
      return;
    }
    const abort = new AbortController();
    const done = follow({
      client: this.client,
      query,
      after: head,
      subscribe: this.info.subscribe,
      signal: AbortSignal.any([signal, abort.signal]),
      onEvents: (events) => this.apply(ready, events, events.at(-1)!.position),
      onState: (state) => (this.live = state),
      idle: () => document.hidden,
    }).catch((error) => this.fail(error));
    this.following = { abort, done };
  }

  private fail(error: unknown): void {
    if (this.abort.signal.aborted) return;
    if (!this.following) this.live = null;
    if (!(error instanceof ApiError)) console.error(error);
    this.error = error instanceof ApiError ? error : new ApiError('unexpected', 'Something went wrong in the explorer.');
    if (!this.error.temporary) return;
    const failed = this.error;
    setTimeout(() => {
      if (!this.abort.signal.aborted && this.error === failed) this.retry();
    }, RETRY_MS);
  }
}

function byCursor(widgets: Widget[]): Widget[][] {
  return [...Map.groupBy(widgets, ({ cursor }) => cursor).values()];
}

/** Tags are looked at here, because one subscription serves every value of them. */
function queryOf(widgets: Widget[]): Query | null {
  const types = [...new Set(widgets.flatMap(({ projection }) => projection?.types ?? []))].sort();
  return types.length > 0 ? { items: [{ types }] } : null;
}

/** Events without JSON have no data a projection could read. */
function dataOf({ event }: SequencedEvent): unknown {
  if (event.data === undefined) return {};
  try {
    return JSON.parse(event.data);
  } catch {
    return {};
  }
}
