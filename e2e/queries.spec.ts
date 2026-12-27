import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { eventsOf } from '../tests/memory-server';
import { connect, details, expect, rows, test } from './fixtures';

const courses = [
  { type: 'CourseDefined', tags: ['course:c1'], data: '{}' },
  { type: 'CourseDefined', tags: ['course:c2'], data: '{}' },
  { type: 'StudentSubscribed', tags: ['course:c1', 'student:s1'], data: '{}' },
  { type: 'StudentSubscribed', tags: ['course:c2', 'student:s1'], data: '{}' },
  { type: 'CourseArchived', tags: ['course:c2'], data: '{}' },
];
const positions = (page: Page) => page.locator('tbody td:first-child');
const suggestions = (page: Page) => page.getByRole('listbox').getByRole('option');
const live = (page: Page) => page.getByText('Live', { exact: true });
const importFile = (page: Page, content: unknown) =>
  page.getByLabel('Import').setInputFiles({ name: 'file.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) });

test('combines types, tags and items', async ({ page, start }) => {
  const server = await start({ events: courses });
  await connect(page, server.url);
  await expect(rows(page)).toHaveCount(5);

  await page.getByRole('button', { name: 'Add item' }).click();
  await page.getByLabel('Add event type').fill('sub');
  await page.getByRole('option', { name: 'StudentSubscribed' }).click();
  await expect(positions(page)).toHaveText(['p4', 'p3']);

  const tag = page.getByRole('combobox', { name: 'Add tag' });
  await tag.fill('cou');
  await tag.press('ArrowDown');
  await tag.press('Enter');
  await expect(tag).toHaveValue('course:');
  await page.getByRole('option', { name: 'course:c1' }).click();
  await expect(positions(page)).toHaveText(['p3']);

  await page.getByRole('button', { name: 'Add item (OR)' }).click();
  await expect(positions(page)).toHaveText(['p3']);
  // Nothing suggests what no event has yet, but it can be used.
  await page.getByLabel('Add event type').nth(1).fill('Later');
  await page.getByLabel('Add event type').nth(1).press('Enter');
  await expect(live(page)).toBeVisible();
  await server.append('Ignored', 'Later');
  await expect(positions(page)).toHaveText(['p7', 'p3']);

  await page.getByRole('button', { name: 'Remove course:c1' }).click();
  await expect(positions(page)).toHaveText(['p7', 'p4', 'p3']);
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(rows(page)).toHaveCount(7);
});

test('filters by a clicked tag', async ({ page, start }) => {
  const { url } = await start({ events: courses });
  await connect(page, url);
  await rows(page).first().getByRole('button', { name: 'course:c2' }).click();
  await expect(positions(page)).toHaveText(['p5', 'p4', 'p2']);
  await page.getByRole('button', { name: 'StudentSubscribed' }).click();
  await details(page).getByRole('button', { name: 'student:s1' }).click();
  await expect(positions(page)).toHaveText(['p4']);
  await page.getByRole('button', { name: 'Remove item 1' }).click();
  await expect(rows(page)).toHaveCount(5);
});

test('shows the query as code and takes JSON', async ({ page, start }) => {
  const { url } = await start({ events: courses });
  await connect(page, url);
  await page.getByText('Query as code').click();
  const code = page.getByRole('textbox', { name: 'Query as code' });
  await expect(code).toHaveValue(/"all": true/);

  await code.fill('{"items": [{"types": []}]}');
  await expect(page.getByRole('alert')).toContainText('"types" has to be a list');
  await expect(rows(page)).toHaveCount(5);

  const text = '{"items": [ {"types": ["CourseArchived"]} ]}';
  await code.fill(text);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(positions(page)).toHaveText(['p5']);
  await expect(code).toHaveValue(text);

  await page.getByLabel('Language').selectOption('php');
  await expect(code).toHaveValue(/QueryItem::create\(eventTypes: 'CourseArchived'\)/);
  await expect(code).not.toBeEditable();
  await page.getByRole('button', { name: 'Remove CourseArchived' }).click();
  await page.getByLabel('Language').selectOption('json');
  await expect(code).toHaveValue(/"all": true/);
});

test('saves, changes, exports, imports and deletes queries', async ({ page, start }) => {
  const { url } = await start({ events: courses });
  await connect(page, url);
  const saved = page.getByLabel('Saved queries', { exact: true });
  const name = page.getByLabel('Name of the query');

  await rows(page).last().getByRole('button', { name: 'course:c1' }).click();
  await name.fill('Course 1');
  await page.getByRole('button', { name: 'Save query' }).click();
  await saved.getByRole('button', { name: 'New' }).click();
  await expect(rows(page)).toHaveCount(5);

  await page.reload();
  await saved.getByRole('button', { name: 'Course 1', exact: true }).click();
  await expect(positions(page)).toHaveText(['p3', 'p1']);
  await name.fill('First course');
  await page.getByRole('button', { name: 'Save query' }).click();
  await expect(saved.locator('.open')).toHaveText(['First course']);

  const waiting = page.waitForEvent('download');
  await saved.getByRole('button', { name: 'Export' }).click();
  const file = JSON.parse(await readFile(await (await waiting).path(), 'utf8'));
  expect(JSON.stringify(file)).not.toContain('127.0.0.1');

  await saved.getByRole('button', { name: 'Delete First course' }).click();
  await expect(saved.locator('.open')).toHaveCount(0);
  await importFile(page, file);
  await expect(saved.getByRole('status')).toHaveText('Added 1 query.');
  await importFile(page, file);
  await expect(saved.getByRole('status')).toContainText('here already');
  await importFile(page, { something: 'else' });
  await expect(saved.getByRole('alert')).toContainText('neither');
});

test('suggests the types and tags of a playground model', async ({ page, start }) => {
  const { url } = await start();
  await connect(page, url);
  await importFile(page, {
    dcbModelVersion: '10.0',
    name: 'Shop',
    eventDefinitions: [{ name: 'OrderPlaced' }],
    customTypeDefinitions: [{ name: 'OrderId', isTag: true, tagSchema: 'order:{value}' }],
  });
  await expect(page.getByText('“Shop” added 1 event type and 1 kind of tags')).toBeVisible();
  await page.getByRole('button', { name: 'Add item' }).click();
  await page.getByLabel('Add event type').click();
  await expect(suggestions(page)).toHaveText(['OrderPlaced']);
  await page.getByRole('combobox', { name: 'Add tag' }).click();
  await expect(suggestions(page)).toHaveText([/^order:/]);
});

test('goes to a position and lists from there in both directions', async ({ page, start }) => {
  const server = await start({ events: courses });
  await connect(page, server.url);
  const position = page.getByLabel('Go to position');
  await position.fill('p99');
  await position.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('No event has the position p99.');

  await position.fill('p3');
  await position.press('Enter');
  await expect(details(page)).toContainText('StudentSubscribed');
  await expect(positions(page)).toHaveText(['p2', 'p1']);
  await expect(live(page)).toHaveCount(0);

  await page.getByLabel('Order').selectOption('oldest');
  await expect(positions(page)).toHaveText(['p4', 'p5']);
  await expect(live(page)).toBeVisible();
  await server.append('New');
  await expect(positions(page)).toHaveText(['p4', 'p5', 'p6']);

  await positions(page).nth(1).click();
  await page.getByRole('button', { name: 'List events from here' }).click();
  await expect(positions(page)).toHaveText(['p6']);
  await page.getByRole('button', { name: 'Show all' }).click();
  await expect(rows(page)).toHaveCount(6);
});

test('stays usable with 40,000 events of 58 types', async ({ page, start }) => {
  const events = eventsOf(40_000).map((event, index) => ({ ...event, type: `Type${(index % 58) + 1}` }));
  const { url } = await start({ events });
  await connect(page, url);
  await expect(page.getByTestId('count')).toHaveText('100 loaded, more available');
  await page.getByRole('button', { name: 'Count all' }).click();
  await expect(page.getByText('40,000 when counted')).toBeVisible({ timeout: 20_000 });

  await page.getByRole('button', { name: 'Add item' }).click();
  const type = page.getByLabel('Add event type');
  await type.fill('Type58');
  await page.getByRole('option', { name: 'Type58' }).click();
  await page.getByRole('button', { name: 'Count all' }).click();
  await expect(page.getByText('689 when counted')).toBeVisible();

  // Counting has read every event, so it also knows their tags.
  await page.getByRole('combobox', { name: 'Add tag' }).fill('39');
  await expect(suggestions(page).first()).toHaveText('number:39');
  await page.getByRole('combobox', { name: 'Add tag' }).fill('number:58');
  await suggestions(page).first().click();
  await expect(positions(page)).toHaveText(['p58']);
});
