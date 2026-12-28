import { EvaluationError, type ResumableFold, type StoredEvent } from 'virtual:playground';
import type { Position, SequencedEvent } from '../api/client';
import type { Display, DisplayType } from './display';
import { similarPath, valueAt, withPaths } from './paths';
import { Projection, ProjectionError, type Schemas } from './projection';
import { addChange, dayOf, Track, type DayChange, type Point, type TrackState } from './track';

const HISTORY = 80;
const COURSE = 200;
const TAG_COURSE = 24;
const RECENT = 20;
/** More than are shown, because the last ones may be some time ago. */
const DAYS = 31;

/** A value, and when it was reached. The time is `null` if the store does not keep it. */
export type Recent = [value: unknown, at: number | null];

/** A property that no event of the type has had so far. */
export interface Missing {
  type: string;
  path: string;
  /** A property of that name elsewhere in the data. */
  similar: string | null;
}

export interface Row {
  /** One value for each tag of the projection. */
  key: string[];
  value: unknown;
  /** The course of its number, if the widget keeps it. */
  course?: number[];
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
  course: TrackState;
  days: DayChange[];
  recent: Recent[];
  found: string[];
  missing: Missing[];
  /** Whether the groups have a course. */
  tagCourses: boolean;
  groups: [key: string[], state: unknown[], course?: TrackState][];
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
  course: Track | null;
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
  /** All of its values, in a limited number of points. */
  course = $state.raw<Point[]>([]);
  /** By how much it changed on the latest days, if the store keeps times. */
  days = $state.raw<DayChange[]>([]);
  /** The latest different values without tags. */
  recent = $state.raw<Recent[]>([]);
  missing = $state.raw<Missing[]>([]);

  private groups = new Map<string, Group>();
  private read = 0;
  private numbers: number[] = [];
  private track = new Track(COURSE);
  private dayChanges: DayChange[] = [];
  private values: Recent[] = [];
  /** The properties it reads that an event had, and those that none had. */
  private readonly found = new Set<string>();
  private readonly notFound = new Map<string, Missing>();
  /** The course for each tag takes space, so it is kept only if it is shown. */
  private readonly tagCourses: boolean;

  constructor(
    readonly id: string,
    readonly source: string,
    display: Display | null = null,
    snapshot?: Snapshot,
  ) {
    this.display = display;
    this.tagCourses = display?.type === 'trends';
    try {
      this.projection = new Projection(source, snapshot?.schemas);
    } catch (error) {
      if (!(error instanceof ProjectionError)) throw error;
      this.projection = null;
      this.problem = error.message;
      return;
    }
    if (snapshot && (snapshot.tagCourses || !this.tagCourses)) this.restore(snapshot);
    else if (this.projection.parameters.length === 0) this.group([]);
    this.publish();
  }

  get broken(): boolean {
    return this.problem !== null;
  }

  /** Whether it has what this display needs. If not, its events have to be read again. */
  canShow(type: DisplayType): boolean {
    return type !== 'trends' || this.tagCourses;
  }

  apply({ position, recordedAt, event }: SequencedEvent, data: unknown): void {
    if (!this.projection || this.broken || !this.projection.types.includes(event.type)) return;
    const time = recordedAt === undefined ? NaN : Date.parse(recordedAt);
    const at = Number.isNaN(time) ? null : time;
    this.look(event.type, data);
    const paths = this.projection.reads.map(({ path }) => path);
    const stored: StoredEvent = { type: event.type, data: withPaths(data, paths), tags: event.tags };
    try {
      for (const key of this.projection.valuesOf(event.tags)) {
        const group = this.group(key);
        group.state = group.fold.step(group.state, stored);
        const value = group.fold.value(group.state);
        if (value !== group.value) this.note(group, value, at);
        group.value = value;
      }
    } catch (error) {
      if (!(error instanceof EvaluationError)) throw error;
      this.problem = `Stopped at the event ${position}. ${error.message}`;
      return;
    }
    this.read++;
    this.mark = { position, hash: hashOf(event) };
  }

  /** Notes which properties the event has. Without one, a value stays empty and nobody knows why. */
  private look(type: string, data: unknown): void {
    for (const read of this.projection!.reads) {
      const key = `${read.type} ${read.path}`;
      if (read.type !== type || this.found.has(key)) continue;
      if (valueAt(data, read.path)) {
        this.found.add(key);
        this.notFound.delete(key);
      } else if (!this.notFound.get(key)?.similar) this.notFound.set(key, { ...read, similar: similarPath(data, read.path) });
    }
  }

  /** Keeps the course of the values. */
  private note(group: Group, value: unknown, at: number | null): void {
    if (typeof value === 'object' && value !== null) return;
    if (typeof value === 'number') group.course?.add(value, at);
    if (group.key.length > 0) return;
    this.values = [...this.values.slice(1 - RECENT), [value, at]];
    if (typeof value !== 'number') return;
    this.numbers = [...this.numbers.slice(1 - HISTORY), value];
    this.track.add(value, at);
    if (at !== null) this.dayChanges = addChange(this.dayChanges, dayOf(at), value - (typeof group.value === 'number' ? group.value : 0), DAYS);
  }

  /** Shows what was applied. */
  publish(): void {
    if (this.events === this.read && this.rows.length > 0) return;
    this.rows = [...this.groups.values()].map(({ key, value, course }) => ({
      key,
      value,
      ...(course && { course: course.all().map(([value]) => value) }),
    }));
    this.events = this.read;
    this.history = this.numbers;
    this.course = this.track.all();
    this.days = this.dayChanges;
    this.recent = this.values;
    this.missing = [...this.notFound.values()];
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
      course: this.track.state(),
      days: this.dayChanges,
      recent: this.values,
      found: [...this.found],
      missing: [...this.notFound.values()],
      tagCourses: this.tagCourses,
      groups: [...this.groups.values()].map(({ key, state, course }) => (course ? [key, state, course.state()] : [key, state])),
    };
  }

  private restore({ cursor, ahead, mark, events, history, course, days, recent, found, missing, groups }: Snapshot): void {
    this.cursor = cursor;
    this.ahead = new Set(ahead);
    this.mark = mark;
    this.read = events;
    this.numbers = history;
    this.track = new Track(COURSE, course);
    this.dayChanges = days;
    this.values = recent;
    for (const key of found) this.found.add(key);
    for (const one of missing) this.notFound.set(`${one.type} ${one.path}`, one);
    for (const [key, state, course] of groups) {
      const group = this.group(key);
      group.state = state;
      group.value = group.fold.value(state);
      if (group.course) group.course = new Track(TAG_COURSE, course);
    }
  }

  private group(key: string[]): Group {
    const id = JSON.stringify(key);
    let group = this.groups.get(id);
    if (!group) {
      const fold = this.projection!.fold(key);
      group = { key, fold, state: fold.start, value: fold.value(fold.start), course: this.tagCourses && key.length > 0 ? new Track(TAG_COURSE) : null };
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
