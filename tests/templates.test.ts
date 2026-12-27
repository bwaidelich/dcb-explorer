import { expect, test } from 'vitest';
import { Projection } from '../src/dashboard/projection';
import { isName, sourceOf } from '../src/dashboard/templates';

test.each(['count', 'per-tag', 'latest'] as const)('the template "%s" is a valid projection', (template) => {
  expect(new Projection(sourceOf(template, 'CourseDefined', { knownPrefixes: ['course:'] })).types).toEqual(['CourseDefined']);
});

test('only plain names can stand in the notation', () => {
  expect(['CourseDefined', 'course.defined', 'Course defined'].map(isName)).toEqual([true, false, false]);
});

test.each([['course:', 'courseId: CourseId'], ['course-id=', 'courseId: CourseId'], ['2fa:', 'courseId: CourseId']])('names the tag parameter for "%s"', (prefix, parameter) => {
  expect(sourceOf('per-tag', 'CourseDefined', { knownPrefixes: [prefix] })).toContain(`(tag ${parameter})`);
});
