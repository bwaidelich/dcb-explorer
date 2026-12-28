import type { Page } from '@playwright/test';
import type { NewEvent } from '../tests/memory-server';
import { connect, expect, rows, test } from './fixtures';

const course = (id: string, capacity: number): NewEvent => ({ type: 'CourseDefined', tags: [`course:${id}`], data: JSON.stringify({ capacity, name: `Course ${id}` }) });
const subscribed = (id: string, student: string): NewEvent => ({ type: 'StudentSubscribed', tags: [`course:${id}`, `student:${student}`], data: JSON.stringify({ student }) });
const events = [course('c1', 10), course('c2', 25), subscribed('c1', 's1'), subscribed('c1', 's2'), subscribed('c2', 's1')];

const widget = (page: Page, name: string) => page.getByRole('article', { name });
const source = (page: Page) => page.getByRole('textbox', { name: 'Projection' });

async function add(page: Page, text: string) {
  await page.getByRole('button', { name: 'New widget' }).click();
  await source(page).fill(text);
  await page.getByRole('button', { name: 'Add widget' }).click();
}

test('adds widgets that follow the store, and keeps them', async ({ page, start }) => {
  const server = await start({ events });
  await connect(page, server.url);
  await expect(rows(page)).toHaveCount(5);
  await page.getByRole('link', { name: 'Dashboard' }).click();

  await page.getByRole('button', { name: 'New widget' }).click();
  await page.getByLabel('Event type').selectOption('StudentSubscribed');
  await expect(source(page)).toHaveValue(/on StudentSubscribed => increment 1/);
  await page.getByRole('button', { name: 'Add widget' }).click();
  const count = widget(page, 'Student Subscribed Count');
  await expect(count.locator('.big')).toHaveText('3');

  await add(page, 'projection Capacity (tag courseId: CourseId): integer = 0 {\n  on CourseDefined => set event.data.capacity\n}');
  await expect(widget(page, 'Capacity').locator('dt')).toHaveText(['c2', 'c1']);
  await expect(widget(page, 'Capacity').locator('dd')).toHaveText(['25', '10']);
  await add(page, 'untagged projection Students: string[] = [] {\n  on StudentSubscribed => append event.data.student\n}');
  await expect(widget(page, 'Students').locator('.big')).toHaveText('3');
  await add(page, 'untagged projection LatestCourse: string = null {\n  on CourseDefined => set event.data.name\n}');
  await expect(widget(page, 'Latest Course').locator('.big')).toHaveText('Course c2');

  await server.appendEvents([subscribed('c2', 's3'), course('c3', 50)]);
  await expect(count.locator('.big')).toHaveText('4');
  await expect(widget(page, 'Capacity').locator('dt')).toHaveText(['c3', 'c2', 'c1']);
  await expect(widget(page, 'Latest Course').locator('.big')).toHaveText('Course c3');

  // Opens with the dashboard now, and reads no event again.
  await page.goto('/');
  const read: string[] = [];
  page.on('response', async (response) => {
    if (response.url().endsWith('/read')) read.push(...(await response.json()).events);
  });
  await page.reload();
  await expect(count.locator('.big')).toHaveText('4');
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await expect(widget(page, 'Capacity').locator('dd')).toHaveText(['50', '25', '10']);
  expect(read).toEqual([]);
});

test('edits and removes a widget, and says what is wrong', async ({ page, start }) => {
  const { url } = await start({ events });
  await connect(page, url);
  await expect(rows(page)).toHaveCount(5);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await add(page, 'untagged projection Total: integer = 0 {\n  on CourseDefined => increment event.data.capacity\n}');
  await expect(widget(page, 'Total').locator('.big')).toHaveText('35');

  await widget(page, 'Total').getByRole('button', { name: 'Edit' }).click();
  await source(page).fill('untagged projection Total: integer = 0 {\n  on CourseDefined => add 1\n}');
  await expect(page.getByText('Line 2: "add" is not an operation')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();

  // Event types are suggested where one belongs.
  await source(page).fill('untagged projection Total: integer = 0 {\n  on ');
  await page.keyboard.type('Stu');
  await page.keyboard.press('Tab');
  await page.keyboard.type('=> increment 1\n}');
  await expect(source(page)).toHaveValue(/on StudentSubscribed => increment 1/);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(widget(page, 'Total').locator('.big')).toHaveText('3');

  await widget(page, 'Total').getByRole('button', { name: 'Edit' }).click();
  await source(page).fill('untagged projection Total: integer = 0 {\n  on CourseDefined => increment event.data.name\n}');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(widget(page, 'Total').getByRole('alert')).toContainText('Stopped at the event p1');

  await widget(page, 'Total').getByRole('button', { name: 'Remove' }).click();
  await widget(page, 'Total').getByRole('button', { name: 'Really remove' }).click();
  await expect(page.getByText('A widget shows a value')).toBeVisible();
});

test('keeps the query while the dashboard is shown', async ({ page, start }) => {
  const { url } = await start({ events });
  await connect(page, url);
  await rows(page).first().getByRole('button', { name: 'course:c2' }).click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(rows(page).first()).toBeHidden();
  await page.getByRole('link', { name: 'Events' }).click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.goBack();
  await expect(rows(page).first()).toBeVisible();
});

test('finds one of many values on a phone', async ({ page, start }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const many = Array.from({ length: 3000 }, (_, index) => subscribed(`c${index % 700}`, `s${index}`));
  const { url } = await start({ events: many });
  await connect(page, url);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await add(page, 'projection Subscriptions (tag courseId: CourseId): integer = 0 {\n  on StudentSubscribed => increment 1\n}');
  const card = widget(page, 'Subscriptions');
  await expect(card.getByRole('status')).toHaveCount(0);
  await expect(card).toContainText('3,000 events');
  await expect(card.locator('dt')).toHaveCount(8);
  await card.getByRole('button', { name: 'Show more of 700' }).click();
  await expect(card.locator('dt')).toHaveCount(58);
  await card.getByLabel('Find a CourseId').fill('c69');
  await expect(card.locator('dt')).toHaveCount(8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
