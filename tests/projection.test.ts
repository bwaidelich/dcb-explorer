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
  ['untagged scripted projection Code: integer {\n  initialState 0\n  on X => ```state + 1```\n}', 'runs no code'],
  ['entity Course (tag courseId: CourseId) {\n}', 'a group owns the projections'],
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

const contracts = (path: string) => `untagged projection Kind: string = null {
  // event.data.a.b is no path here
  on Imported => set event.data.${path}
}`;

test('reads a property within another one', () => {
  const widget = new Widget('1', contracts('contract.__type'));
  expect(widget.projection!.reads).toEqual([{ type: 'Imported', path: 'contract.__type' }]);
  apply(widget, event('Imported', [], { contract: { __type: 'Lease' } }));
  expect(widget.rows).toEqual([{ key: [], value: 'Lease' }]);
  expect(widget.missing).toEqual([]);

  const sum = new Widget('2', 'untagged projection Sum: integer = 0 { on Paid => increment event.data.price.net.cents }');
  apply(sum, event('Paid', [], { price: { net: { cents: 5 } } }), event('Paid', [], { price: { net: { cents: 7 } } }));
  expect(sum.rows).toEqual([{ key: [], value: 12 }]);
});

test('says which property no event has, and where one of that name is', () => {
  const widget = new Widget('1', contracts('__type'));
  apply(widget, event('Imported', [], {}));
  expect(widget.missing).toEqual([{ type: 'Imported', path: '__type', similar: null }]);
  apply(widget, event('Imported', [], { contract: { __type: 'Lease' } }));
  expect(widget.missing).toEqual([{ type: 'Imported', path: '__type', similar: 'contract.__type' }]);

  const again = new Widget('1', widget.source, null, JSON.parse(JSON.stringify(widget.snapshot())));
  expect(again.missing).toEqual(widget.missing);
  apply(again, event('Imported', [], { __type: 'Sale' }), event('Imported', [], {}));
  expect(again.missing).toEqual([]);
});

test('stops at an event it cannot read, and says which', () => {
  const widget = new Widget('1', 'untagged projection Sum: integer = 0 { on Paid => increment event.data.amount }');
  apply(widget, event('Paid', [], { amount: 2 }), event('Paid', [], { amount: 'much' }, 'p7'), event('Paid', [], { amount: 2 }));
  expect(widget.problem).toContain('p7');
  expect(widget.snapshot()).toBeNull();
});

const account = `group Account (tag accountId: AccountId) {
  projection balance: integer = 0 {
    on Moved {
      if event.data.from == accountId => decrement event.data.sum.amount
      if event.data.to == accountId => increment event.data.sum.amount
    }
  }
  derived projection left: integer { 10 - balance }
}`;

test('shows the last projection of a group, whose handler depends on the event', () => {
  const widget = new Widget('1', account);
  expect(widget.projection).toMatchObject({ name: 'Account.left', types: ['Moved'], parameters: [{ name: 'accountId', type: 'AccountId' }] });
  expect(widget.projection!.reads.map(({ path }) => path)).toEqual(['from', 'sum.amount', 'to', 'sum.amount']);
  apply(widget, event('Moved', ['account:a', 'account:b'], { from: 'a', to: 'b', sum: { amount: 3 } }));
  expect(widget.rows).toEqual([{ key: ['a'], value: 13 }, { key: ['b'], value: 7 }]);

  const after = new Widget('2', `${account}\nuntagged projection Moves: integer = 0 { on Moved => increment 1 }`);
  expect(after.projection!.name).toBe('Moves');
  const reader = new Widget('3', `${account}\nderived projection Twice (tag accountId: AccountId): integer { Account(accountId).left * 2 }`);
  apply(reader, event('Moved', ['account:a'], { from: 'a', to: 'x', sum: { amount: 3 } }));
  expect(reader.rows).toEqual([{ key: ['a'], value: 26 }]);
});

test('compares a property within another one', () => {
  const widget = new Widget('1', 'untagged projection Leases: integer = 0 { on Imported { if event.data.a.b.kind == "Lease" => increment 1 } }');
  apply(widget, event('Imported', [], { a: { b: { kind: 'Lease' } } }), event('Imported', [], { a: { b: { kind: 'Sale' } } }), event('Imported', [], {}));
  expect(widget.problem).toBeNull();
  expect(widget.rows).toEqual([{ key: [], value: 1 }]);
});

test.each(['', 'record Address { street: string, floor?: integer }\n'])('holds a record, declared by %j', (declaration) => {
  const widget = new Widget('1', `${declaration}untagged projection Home: Address = null { on Moved => set { street: event.data.to.street, floor: event.data.floor } }`);
  expect(widget.projection!.value).toEqual({ kind: 'record', list: false, fields: ['street', 'floor'] });
  apply(widget, event('Moved', [], { to: { street: 'Main' } }));
  expect(widget.problem).toBeNull();
  expect(widget.rows).toEqual([{ key: [], value: { street: 'Main' } }]);
});

test('knows a time', () => {
  expect(new Projection('untagged projection Until: datetime = null { on Reserved => set event.data.until }').value.kind).toBe('date');
  expect(new Projection('type Deadline = datetime\nuntagged projection Until: Deadline = null { on Reserved => set event.data.until }').value.kind).toBe('date');
});

const seats = `projection Seats (tag courseId: CourseId, tag studentId: StudentId): integer = 0 { on Reserved => set event.data.seats }
derived projection Taken (tag courseId: CourseId): integer { sum(Seats(courseId, *)) }`;

test('sums over an open tag if the event is declared', () => {
  expect(() => new Projection(seats)).toThrow('"Reserved" has to be defined');
  const widget = new Widget('1', `event Reserved { tag courseId: CourseId, tag studentId: StudentId, seats: integer }\n${seats}`);
  const reserved = (student: string, seats: number) => event('Reserved', ['course:c', `student:${student}`], { courseId: 'c', studentId: student, seats });
  apply(widget, reserved('s', 2), reserved('t', 3), reserved('s', 1));
  expect(widget.problem).toBeNull();
  expect(widget.rows).toEqual([{ key: ['c'], value: 4 }]);
  const again = new Widget('1', widget.source, null, JSON.parse(JSON.stringify(widget.snapshot())));
  apply(again, reserved('t', 0));
  expect(again.rows).toEqual([{ key: ['c'], value: 1 }]);
});

test('reads a field of a declared record', () => {
  const widget = new Widget('1', `record Sum { amount: integer }\nevent Paid { sum: Sum }\nuntagged projection Total: integer = 0 { on Paid => increment event.data.sum.amount }`);
  apply(widget, event('Paid', [], { sum: { amount: 4 } }));
  expect(widget.problem).toBeNull();
  expect(widget.rows).toEqual([{ key: [], value: 4 }]);
});

test('counts a list of the same group', () => {
  const widget = new Widget('1', `group Course (tag courseId: CourseId) {
  projection students: StudentId[] = [] { on Subscribed => append event.data.studentId }
  derived projection size: integer { count(students) }
}`);
  apply(widget, event('Subscribed', ['course:c'], { studentId: 's' }), event('Subscribed', ['course:c'], { studentId: 't' }));
  expect(widget.problem).toBeNull();
  expect(widget.rows).toEqual([{ key: ['c'], value: 2 }]);
});
