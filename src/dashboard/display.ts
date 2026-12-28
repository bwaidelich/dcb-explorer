import type { Projection } from './projection';

/** How a widget can show its value. The names are saved, so they have to stay. */
export type DisplayType =
  | 'number' | 'trend' | 'line' | 'per-day' | 'goal'
  | 'text' | 'recent' | 'yes-no' | 'date'
  | 'count' | 'items' | 'list' | 'table' | 'fields' | 'json'
  | 'bars' | 'total' | 'share' | 'distribution' | 'trends' | 'one' | 'groups';

export interface Display {
  type: DisplayType;
  /** What a `goal` is measured against. */
  goal?: number;
  /** The name of the row that `one` shows, see `nameOf`. */
  tag?: string;
}

export const DEFAULT_GOAL = 100;

/** The displays that fit the value of a projection. The first one is the default. */
export function displaysOf({ grouped, value: { kind, list } }: Pick<Projection, 'grouped' | 'value'>): DisplayType[] {
  if (grouped) {
    if (list || kind === 'number') return ['bars', 'table', 'total', 'share', 'distribution', ...(list ? [] : ['trends' as const]), 'one', 'json'];
    return kind === 'record' ? ['table', 'one', 'json'] : ['table', 'groups', 'one', 'json'];
  }
  if (list) return kind === 'record' ? ['table', 'count', 'list', 'json'] : ['items', 'count', 'list', 'json'];
  if (kind === 'number') return ['trend', 'number', 'line', 'per-day', 'goal', 'json'];
  if (kind === 'boolean') return ['yes-no', 'recent', 'json'];
  if (kind === 'date') return ['date', 'recent', 'text', 'json'];
  return kind === 'record' ? ['fields', 'json'] : ['text', 'recent', 'date', 'json'];
}

/** The chosen display, or the default if it does not fit, for example after the projection was changed. */
export function displayFor(projection: Pick<Projection, 'grouped' | 'value'>, chosen: Display | null): Display {
  const types = displaysOf(projection);
  return chosen && types.includes(chosen.type) ? chosen : { type: types[0]! };
}

/** Reads what was saved, which can be anything. */
export function displayFrom(saved: unknown): Display | null {
  const { type, goal, tag } = (saved ?? {}) as Record<string, unknown>;
  if (typeof type !== 'string') return null;
  return {
    type: type as DisplayType,
    ...(typeof goal === 'number' && goal > 0 && { goal }),
    ...(typeof tag === 'string' && { tag }),
  };
}

/** The name of a row, from its values for the tags. */
export const nameOf = (key: readonly string[]): string => key.join(' · ');
