import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { SequencedEvent } from '../src/api/client';
import { DemoClient } from '../src/demo/client';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function all(client: DemoClient, backwards = false): Promise<SequencedEvent[]> {
  const events: SequencedEvent[] = [];
  for (let after: string | null | undefined; after !== null; ) {
    const page = await client.read({ backwards, ...(after !== undefined && { after }) });
    events.push(...page.events);
    after = page.next;
  }
  return events;
}

test('has the same history every time, up to now', async () => {
  const [events, again] = [await all(new DemoClient()), await all(new DemoClient())];
  expect(events).toHaveLength(600);
  expect(again.map(({ event }) => event)).toEqual(events.map(({ event }) => event));
  const times = events.map(({ recordedAt }) => recordedAt!);
  expect(times).toEqual([...times].sort());
  expect(times.at(-1)! <= new Date().toISOString()).toBe(true);
});

test('reads backwards, and what a query matches', async () => {
  const client = new DemoClient();
  const events = await all(client);
  expect(await all(client, true)).toEqual([...events].reverse());

  const query = { items: [{ types: ['CourseDefined'], tags: ['course:event-sourcing'] }, { types: ['StudentRegistered'] }] };
  const { events: found } = await client.read({ query, limit: 5 });
  expect(found).toEqual(
    events.filter(({ event }) => event.type === 'StudentRegistered' || (event.type === 'CourseDefined' && event.tags.includes('course:event-sourcing'))).slice(0, 5),
  );
  await expect(client.read({ after: 'x' })).rejects.toMatchObject({ kind: 'refused' });
});

test('follows its own rules', async () => {
  const capacity = new Map<string, number>();
  const students = new Map<string, Set<string>>();
  for (const { event } of await all(new DemoClient())) {
    if (event.type === 'CourseNoteAdded') continue;
    const { courseId, studentId, capacity: places } = JSON.parse(event.data!);
    if (places !== undefined) capacity.set(courseId, places);
    const members = students.get(courseId) ?? new Set<string>();
    students.set(courseId, members);
    if (event.type === 'StudentSubscribedToCourse') members.add(studentId);
    if (event.type === 'StudentUnsubscribedFromCourse') expect(members.delete(studentId)).toBe(true);
    if (courseId) expect(members.size).toBeLessThanOrEqual(capacity.get(courseId)!);
  }
});

test('adds events only while somebody listens', async () => {
  const client = new DemoClient();
  const before = (await client.head())!;
  const abort = new AbortController();
  const received: SequencedEvent[] = [];
  const done = (async () => {
    for await (const event of client.subscribe({ after: before }, abort.signal)) received.push(event);
  })();
  await vi.advanceTimersByTimeAsync(9000);
  expect(received).toHaveLength(2);
  abort.abort();
  await expect(done).rejects.toThrow();
  const { events } = await client.read({ after: before });
  expect(events).toEqual(received);
  expect(vi.getTimerCount()).toBe(0);
});
