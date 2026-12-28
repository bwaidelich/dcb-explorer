import { EvaluationError, type ResumableFold, type StoredEvent } from 'virtual:playground';
import type { Position, SequencedEvent } from '../api/client';
import type { Display } from './display';
import { Projection, ProjectionError, type Schemas } from './projection';

const HISTORY = 80;

export interface Row {
  /** One value for each tag of the projection. */
  key: string[];
  value: unknown;
}

/** What to resume from, so that only newer events have to be read. */
export interface Snapshot {
  source: string;
  schemas: Schemas;
  cursor: Position | null;
  ahead: Position[];
  mark: Mark;
  events: number;
  history: number[];
  groups: [key: string[], state: unknown[]][];
}

/** An event that was read. If it is not the same later, the store is another one. */
export interface Mark {
  position: Position;
  hash: string;
}

interface Group {
  key: string[];
  fold: ResumableFold;
  state: unknown[];
  value: unknown;
}

/**
 * A projection and its values so far.
 *
 * They contain every matching event up to and including `cursor`, and those of
 * `ahead`. Positions can only be compared for equality, so this is how a widget
 * knows what it has already read, see `Dashboard`.
 */
export class Widget {
  readonly projection: Projection | null;
  /** What was chosen, `null` for the default. */
  display = $state.raw<Display | null>(null);
  cursor: Position | null = null;
  ahead = new Set<Position>();
  mark: Mark | null = null;

  /** Why there are no values, or no more. */
  problem = $state<string | null>(null);
  /** `ready` has read everything and waits for the subscription, `stopped` for somebody to go on. */
  phase = $state<'reading' | 'stopped' | 'ready' | 'live'>('reading');
  rows = $state.raw<Row[]>([]);
  /** How many events it has read. */
  events = $state(0);
  /** The latest values of a number without tags. */
  history = $state.raw<number[]>([]);

  private groups = new Map<string, Group>();
  private read = 0;
  private numbers: number[] = [];

  constructor(
    readonly id: string,
    readonly source: string,
    display: Display | null = null,
    snapshot?: Snapshot,
  ) {
    this.display = display;
    try {
      this.projection = new Projection(source, snapshot?.schemas);
    } catch (error) {
      if (!(error instanceof ProjectionError)) throw error;
      this.projection = null;
      this.problem = error.message;
      return;
    }
    if (snapshot) this.restore(snapshot);
    else if (this.projection.parameters.length === 0) this.group([]);
    this.publish();
  }

  get broken(): boolean {
    return this.problem !== null;
  }

  apply({ position, event }: SequencedEvent, data: unknown): void {
    if (!this.projection || this.broken || !this.projection.types.includes(event.type)) return;
    const stored: StoredEvent = { type: event.type, data, tags: event.tags };
    try {
      for (const key of this.projection.valuesOf(event.tags)) {
        const group = this.group(key);
        group.state = group.fold.step(group.state, stored);
        const value = group.fold.value(group.state);
        if (key.length === 0 && typeof value === 'number' && value !== group.value) this.numbers.push(value);
        group.value = value;
      }
    } catch (error) {
      if (!(error instanceof EvaluationError)) throw error;
      this.problem = `Stopped at the event ${position}. ${error.message}`;
      return;
    }
    this.numbers = this.numbers.slice(-HISTORY);
    this.read++;
    this.mark = { position, hash: hashOf(event) };
  }

  /** Shows what was applied. */
  publish(): void {
    if (this.events === this.read && this.rows.length > 0) return;
    this.rows = [...this.groups.values()].map(({ key, value }) => ({ key, value }));
    this.events = this.read;
    this.history = this.numbers;
  }

  /** `null` if there is nothing worth keeping. */
  snapshot(): Snapshot | null {
    if (!this.projection || this.broken || !this.mark) return null;
    return {
      source: this.source,
      schemas: this.projection.schemas,
      cursor: this.cursor,
      ahead: [...this.ahead],
      mark: this.mark,
      events: this.read,
      history: this.numbers,
      groups: [...this.groups.values()].map(({ key, state }) => [key, state]),
    };
  }

  private restore({ cursor, ahead, mark, events, history, groups }: Snapshot): void {
    this.cursor = cursor;
    this.ahead = new Set(ahead);
    this.mark = mark;
    this.read = events;
    this.numbers = history;
    for (const [key, state] of groups) {
      const group = this.group(key);
      group.state = state;
      group.value = group.fold.value(state);
    }
  }

  private group(key: string[]): Group {
    const id = JSON.stringify(key);
    let group = this.groups.get(id);
    if (!group) {
      const fold = this.projection!.fold(key);
      group = { key, fold, state: fold.start, value: fold.value(fold.start) };
      this.groups.set(id, group);
    }
    return group;
  }
}

/** Not secure, but enough to notice another event. `crypto.subtle` is missing on pages without https. */
export function hashOf(event: SequencedEvent['event']): string {
  const text = JSON.stringify([event.type, event.tags, event.data, event.dataBase64, event.id]);
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return ((a ^ (a >>> 16)) >>> 0).toString(36) + ((b ^ (b >>> 13)) >>> 0).toString(36);
}
