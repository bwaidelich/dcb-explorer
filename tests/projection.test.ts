import { expect, test } from 'vitest';
import { Projection } from '../src/dashboard/projection';
import { Widget } from '../src/dashboard/widget.svelte';

const perCourse = `projection Capacity (tag courseId: CourseId): integer = 0 {
  on CourseDefined => set event.data.capacity
}`;
const event = (type: string, tags: string[], data: object = {}, position = '1') => ({ position, event: { type, tags, data: JSON.stringify(data) } });
const apply = (widget: Widget, ...events: ReturnType<typeof event>[]) => {
  for (const one of events) widget.apply(one, JSON.parse(one.event.data));
  widget.publish();
};

test('says which events it reads', () => {
  const source = `untagged projection Open: integer = 0 {
    on TicketOpened => increment 1
    on TicketClosed => decrement 1
  }`;
  expect(new Projection(source)).toMatchObject({ name: 'Open', parameters: [], types: ['TicketClosed', 'TicketOpened'] });
});

test.each([
  ['untagged projection A: integer = 0 {\n  on X => explode 1\n}', 'Line 2: "explode" is not an operation'],
  ['tag type CourseId = string', 'no projection'],
  ['untagged projection Empty: integer = 0 {\n}', 'handles no event'],
  ['untagged scripted projection Code: integer {\n  initialState 0\n  on X => ```state + 1```\n}', 'does not run it'],
  ['derived projection Loop (tag courseId: CourseId): integer { Loop(courseId) - 1 }', 'derives from itself'],
])('explains what is wrong with %j', (source, message) => {
  expect(() => new Projection(source)).toThrow(message);
});

test('learns from events how a type is written as a tag', () => {
  const projection = new Projection(perCourse);
  expect(projection.parameters).toEqual([{ name: 'courseId', type: 'CourseId', schema: null }]);
  expect(projection.valuesOf(['student:s1'])).toEqual([]);
  expect(projection.valuesOf(['student:s1', 'course:c1', 'course:c2'])).toEqual([['c1'], ['c2']]);
  expect(projection.schemas).toEqual({ CourseId: 'course:{value}' });
  expect(projection.valuesOf(['CourseId:c3', 'course:'])).toEqual([]);
  expect(projection.fold(['c1']).query).toEqual([{ types: ['CourseDefined'], tags: ['course:c1'] }]);
});

test('takes a declared form of a tag', () => {
  const declared = new Projection(`@tagSchema("{value}@courses")\ntag type CourseId = string\n${perCourse}`);
  expect(declared.valuesOf(['course:c1', 'c2@courses'])).toEqual([['c2']]);
  expect(new Projection(`tag type CourseId = string\n${perCourse}`).valuesOf(['course:c1', 'CourseId:c2'])).toEqual([['c2']]);
});

test('keeps a value for every tag, or pair of tags', () => {
  const widget = new Widget('1', perCourse);
  apply(widget, event('CourseDefined', ['course:c1'], { capacity: 3 }), event('CourseDefined', ['course:c2'], { capacity: 5 }), event('Other', ['course:c3']));
  expect(widget.rows).toEqual([{ key: ['c1'], value: 3 }, { key: ['c2'], value: 5 }]);
  expect(widget.events).toBe(2);

  const pairs = new Widget('2', `projection Joined (tag courseId: CourseId, tag studentId: StudentId): boolean = false { on Subscribed => set true }`);
  apply(pairs, event('Subscribed', ['course:c1', 'student:s1', 'student:s2']), event('Subscribed', ['course:c1']));
  expect(pairs.rows.map(({ key }) => key)).toEqual([['c1', 's1'], ['c1', 's2']]);
});

test('computes a derived projection', () => {
  const widget = new Widget('1', `${perCourse}
projection Taken (tag courseId: CourseId): integer = 0 { on Subscribed => increment 1 }
derived projection Left (tag courseId: CourseId): integer { Capacity(courseId) - Taken(courseId) }`);
  apply(widget, event('CourseDefined', ['course:c1'], { capacity: 3 }), event('Subscribed', ['course:c1']));
  expect(widget.rows).toEqual([{ key: ['c1'], value: 2 }]);
});

test('stops at an event it cannot read, and says which', () => {
  const widget = new Widget('1', 'untagged projection Sum: integer = 0 { on Paid => increment event.data.amount }');
  apply(widget, event('Paid', [], { amount: 2 }), event('Paid', [], { amount: 'much' }, 'p7'), event('Paid', [], { amount: 2 }));
  expect(widget.problem).toContain('p7');
  expect(widget.snapshot()).toBeNull();
});
