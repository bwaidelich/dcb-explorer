/** A value, and when it was reached. The time is `null` if the store does not keep it. */
export type Point = [value: number, at: number | null];

export interface TrackState {
  start: Point | null;
  points: Point[];
  stride: number;
  open: number;
}

/**
 * The course of a number in a limited number of points.
 *
 * Every point stands for the same number of changes, and holds the last one of
 * them. If there are too many, two become one. The first and the current value
 * are always exact, a short peak in between can get lost.
 */
export class Track {
  private start: Point | null = null;
  private points: Point[] = [];
  /** How many changes a point stands for. */
  private stride = 1;
  /** How many of them the last point has. */
  private open = 1;

  constructor(
    private readonly most: number,
    state?: TrackState,
  ) {
    if (state) ({ start: this.start, open: this.open, stride: this.stride } = state);
    this.points = state?.points.slice() ?? [];
  }

  add(value: number, at: number | null): void {
    const point: Point = [value, at];
    if (!this.start) {
      this.start = point;
      return;
    }
    if (this.points.length > 0 && this.open < this.stride) {
      this.points[this.points.length - 1] = point;
      this.open++;
      return;
    }
    if (this.points.length >= this.most) {
      this.points = this.points.filter((_, index) => index % 2 === 1);
      this.stride *= 2;
    }
    this.points.push(point);
    this.open = 1;
  }

  all(): Point[] {
    return this.start ? [this.start, ...this.points] : [];
  }

  state(): TrackState {
    return { start: this.start, points: this.points.slice(), stride: this.stride, open: this.open };
  }
}

const DAY_MS = 86_400_000;

/** The day of a time where the person is, as a number that grows by one each day. */
export function dayOf(at: number): number {
  const date = new Date(at);
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

/** Midnight of a day where the person is. */
export function dateOf(day: number): Date {
  const date = new Date(day * DAY_MS);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** A day on which a number changed, and by how much. */
export type DayChange = [day: number, change: number];

/** Adds a change to its day. Only the latest days are kept. */
export function addChange(days: readonly DayChange[], day: number, change: number, most: number): DayChange[] {
  const last = days.at(-1);
  // A clock that was set back does not open a day again.
  if (last && day <= last[0]) return [...days.slice(0, -1), [last[0], last[1] + change]];
  return [...days, [day, change] as DayChange].slice(-most);
}

/** The change on each of the latest days, zero where nothing happened. */
export function changesUntil(days: readonly DayChange[], today: number, count: number): DayChange[] {
  const changes = new Map(days);
  return Array.from({ length: count }, (_, index) => {
    const day = today - count + 1 + index;
    return [day, changes.get(day) ?? 0];
  });
}
