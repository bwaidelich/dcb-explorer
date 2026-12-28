import type { SequencedEvent } from '../api/client';

type Event = SequencedEvent['event'];

const TITLES = ['Event Sourcing', 'Domain Modelling', 'Databases', 'Statistics', 'Compilers', 'Typography', 'Logic', 'Astronomy', 'Photography', 'Economics', 'Philosophy', 'Robotics'];
const NAMES = ['Ada', 'Alan', 'Barbara', 'Claude', 'Donald', 'Edsger', 'Frances', 'Grace', 'Hedy', 'Ivan', 'Joan', 'Katherine', 'Leslie', 'Margaret', 'Niklaus', 'Radia', 'Sophie', 'Tony'];
const COURSES_PER_STUDENT = 5;

interface Course {
  id: string;
  capacity: number;
  students: Set<string>;
}

/**
 * Makes up what happens at a school, one event after the other, and follows its
 * rules: no course has more students than places, no student too many courses.
 * The same seed gives the same events.
 */
export class Campus {
  private readonly courses: Course[] = [];
  private readonly students: string[] = [];

  constructor(private seed: number) {}

  next(): Event {
    if (this.courses.length < 3) return this.defineCourse();
    if (this.students.length < 5) return this.registerStudent();
    const chance = this.random();
    if (chance < 0.14) return this.registerStudent();
    if (chance < 0.17 && this.courses.length < TITLES.length) return this.defineCourse();
    if (chance < 0.2) return this.changeCapacity();
    if (chance < 0.22) return this.addNote();
    if (chance < 0.36) return this.unsubscribe() ?? this.registerStudent();
    return this.subscribe() ?? this.unsubscribe() ?? this.registerStudent();
  }

  private defineCourse(): Event {
    const title = TITLES[this.courses.length]!;
    const id = title.toLowerCase().replaceAll(' ', '-');
    const course = { id, capacity: 5 * this.between(3, 8), students: new Set<string>() };
    this.courses.push(course);
    return event('CourseDefined', [`course:${course.id}`], { courseId: course.id, title, capacity: course.capacity });
  }

  private registerStudent(): Event {
    const id = `s${this.students.length + 1}`;
    this.students.push(id);
    return event('StudentRegistered', [`student:${id}`], { studentId: id, name: this.pick(NAMES) });
  }

  private changeCapacity(): Event {
    const course = this.pick(this.courses);
    course.capacity = Math.max(course.students.size, course.capacity + this.pick([-5, 5, 10]));
    return event('CourseCapacityChanged', [`course:${course.id}`], { courseId: course.id, capacity: course.capacity });
  }

  private addNote(): Event {
    const { id } = this.pick(this.courses);
    return { type: 'CourseNoteAdded', tags: [`course:${id}`], data: `# Room\n\nMoved to *B ${this.between(1, 20)}*.`, contentType: 'text/markdown' };
  }

  private subscribe(): Event | null {
    const course = this.pick(this.courses);
    const student = this.pick(this.students);
    const taken = this.courses.filter(({ students }) => students.has(student));
    if (course.students.size >= course.capacity || taken.includes(course) || taken.length >= COURSES_PER_STUDENT) return null;
    course.students.add(student);
    return subscription('StudentSubscribedToCourse', course.id, student);
  }

  private unsubscribe(): Event | null {
    const course = this.pick(this.courses);
    if (course.students.size === 0) return null;
    const student = this.pick([...course.students]);
    course.students.delete(student);
    return subscription('StudentUnsubscribedFromCourse', course.id, student);
  }

  /** From 0 to below 1 (mulberry32). */
  random(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  }

  private between = (min: number, max: number): number => min + Math.floor(this.random() * (max - min + 1));
  private pick = <T>(values: readonly T[]): T => values[Math.floor(this.random() * values.length)]!;
}

const event = (type: string, tags: string[], data: object): Event => ({ type, tags, data: JSON.stringify(data) });
const subscription = (type: string, courseId: string, studentId: string): Event =>
  event(type, [`course:${courseId}`, `student:${studentId}`], { courseId, studentId });
