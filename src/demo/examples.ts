import { saveSources, wasSaved } from '../dashboard/saved';
import type { Display } from '../dashboard/display';
import { newId } from '../storage';
import { DEMO_URL } from './client';

const WIDGETS: { source: string; display: Display }[] = [
  {
    source: 'untagged projection Students: integer = 0 {\n  on StudentRegistered => increment 1\n}',
    display: { type: 'trend' },
  },
  {
    source:
      'untagged projection Subscriptions: integer = 0 {\n  on StudentSubscribedToCourse => increment 1\n  on StudentUnsubscribedFromCourse => decrement 1\n}',
    display: { type: 'line' },
  },
  {
    source: 'untagged projection NewSubscriptions: integer = 0 {\n  on StudentSubscribedToCourse => increment 1\n}',
    display: { type: 'per-day' },
  },
  {
    source: 'untagged projection LatestStudents: string = null {\n  on StudentRegistered => set event.data.name\n}',
    display: { type: 'recent' },
  },
  {
    source:
      'projection StudentsInCourse (tag courseId: CourseId): integer = 0 {\n  on StudentSubscribedToCourse => increment 1\n  on StudentUnsubscribedFromCourse => decrement 1\n}',
    display: { type: 'bars' },
  },
  {
    source:
      'projection CourseCapacity (tag courseId: CourseId): integer = 0 {\n  on CourseDefined => set event.data.capacity\n  on CourseCapacityChanged => set event.data.capacity\n}',
    display: { type: 'table' },
  },
];

/** Fills the dashboard of the demo, unless somebody has changed it before. */
export function prepareDemo(): void {
  if (!wasSaved(DEMO_URL)) saveSources(DEMO_URL, WIDGETS.map((widget) => ({ id: newId(), ...widget })));
}
