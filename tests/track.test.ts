import { expect, test } from 'vitest';
import { ticksOf } from '../src/dashboard/summary';
import { addChange, changesUntil, dateOf, dayOf, Track, type DayChange } from '../src/dashboard/track';
import { Widget } from '../src/dashboard/widget.svelte';

test('keeps the course of a number in few points', () => {
  let track = new Track(8);
  expect(track.all()).toEqual([]);
  for (let value = 0; value < 1000; value++) {
    track.add(value, value * 10);
    // Continues after it was saved.
    if (value % 7 === 0) track = new Track(8, JSON.parse(JSON.stringify(track.state())));
    const values = track.all().map(([value]) => value);
    expect(values.length).toBeLessThanOrEqual(9);
    expect([values[0], values.at(-1)]).toEqual([0, value]);
    expect(values).toEqual([...values].sort((a, b) => a - b));
  }
  // All but the last point stand for the same number of changes.
  const values = track.all().map(([value]) => value).slice(0, -1);
  expect(new Set(values.slice(1).map((value, index) => value - values[index]!)).size).toBe(1);
});

test('knows the day of a time, also when the clocks change', () => {
  for (const [month, date] of [[2, 28], [2, 29], [9, 25], [11, 31]] as const) {
    const day = dayOf(new Date(2026, month, date, 23, 59).getTime());
    expect(dayOf(new Date(2026, month, date + 1).getTime())).toBe(day + 1);
    expect(dateOf(day)).toEqual(new Date(2026, month, date));
  }
});

test('adds up the changes of each day', () => {
  let days: DayChange[] = [];
  for (const [day, change] of [[1, 5], [1, -2], [4, 1], [3, 1], [6, 2]] as const) days = addChange(days, day, change, 2);
  expect(days).toEqual([[4, 2], [6, 2]]);
  expect(changesUntil(days, 7, 4)).toEqual([[4, 2], [5, 0], [6, 2], [7, 0]]);
});

test.each([
  [0, 96, [0, 50, 100]],
  [0, 0, [0, 1]],
  [100, 104, [100, 102, 104]],
  [-3, 7, [-5, 0, 5, 10]],
  [0, 0.3, [0, 0.1, 0.2, 0.3]],
  [-8, 0, [-10, -5, 0]],
  [7, 7, [0, 5, 10]],
])('puts round values around %d and %d', (low, high, ticks) => expect(ticksOf(low, high)).toEqual(ticks));

test('encloses any values', () => {
  for (let round = 0; round < 500; round++) {
    const [low, high] = [0, 0].map(() => (Math.random() - 0.4) * 10 ** (round % 9)).sort((a, b) => a - b) as [number, number];
    const ticks = ticksOf(low, high);
    expect(ticks.length).toBeLessThanOrEqual(6);
    expect(ticks[0]! <= low && ticks.at(-1)! >= high).toBe(true);
  }
});

const event = (n: unknown, recordedAt?: string, tags: string[] = []) => ({ position: '1', ...(recordedAt && { recordedAt }), event: { type: 'X', tags, data: JSON.stringify({ n }) } });
const fill = (widget: Widget, ...events: ReturnType<typeof event>[]) => {
  for (const one of events) widget.apply(one, JSON.parse(one.event.data));
  widget.publish();
  return widget;
};

test('notes when a value changed', () => {
  const at = (day: number) => new Date(2026, 0, day, 12).toISOString();
  const source = 'untagged projection A: integer = 0 { on X => set event.data.n }';
  const widget = fill(new Widget('1', source), event(4, at(1)), event(4, at(2)), event(10, at(2)), event(7, at(5)));
  const time = (day: number) => Date.parse(at(day));
  expect(widget.recent).toEqual([[4, time(1)], [10, time(2)], [7, time(5)]]);
  expect(widget.course).toEqual(widget.recent);
  expect(widget.days).toEqual([[dayOf(time(1)), 4], [dayOf(time(2)), 6], [dayOf(time(5)), -3]]);

  const again = new Widget('1', source, null, JSON.parse(JSON.stringify(widget.snapshot())));
  expect(again).toMatchObject({ recent: widget.recent, course: widget.course, days: widget.days });
  expect(fill(new Widget('1', source), event(4)).days).toEqual([]);
});

test('keeps a course for each tag only if it is shown', () => {
  const source = 'projection A (tag courseId: CourseId): integer = 0 { on X => increment event.data.n }';
  const events = [event(1, '', ['course:a']), event(2, '', ['course:a', 'course:b'])];
  const bars = fill(new Widget('1', source), ...events);
  expect(bars.rows[0]).toEqual({ key: ['a'], value: 3 });
  expect(bars.canShow('trends')).toBe(false);

  const trends = fill(new Widget('1', source, { type: 'trends' }), ...events);
  expect(trends.rows).toEqual([{ key: ['a'], value: 3, course: [1, 3] }, { key: ['b'], value: 2, course: [2] }]);
  expect(new Widget('1', source, { type: 'trends' }, trends.snapshot()!).rows).toEqual(trends.rows);
  // Without the courses, everything has to be read again.
  expect(new Widget('1', source, { type: 'trends' }, bars.snapshot()!).rows).toEqual([]);
});
