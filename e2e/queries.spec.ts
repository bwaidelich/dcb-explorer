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
const filter = (page: Page) => page.getByRole('combobox', { name: 'Add filter' });
const editor = (page: Page) => page.getByRole('textbox', { name: 'Query', exact: true });
const saved = (page: Page) => page.getByRole('dialog', { name: 'Saved queries' });
const openSaved = (page: Page) => page.getByLabel('Filter', { exact: true }).locator('.queries').click();
const transfer = (page: Page) => page.getByRole('dialog', { name: 'Import and export' });

async function importText(page: Page, content: unknown) {
  if (!(await transfer(page).isVisible())) {
    await openSaved(page);
    await saved(page).getByRole('button', { name: 'Import and export…' }).click();
  }
  await transfer(page).getByRole('textbox').fill(JSON.stringify(content));
  await transfer(page).getByRole('button', { name: 'Import', exact: true }).click();
}

test('combines types and tags', async ({ page, start }) => {
  const server = await start({ events: courses });
  await connect(page, server.url);
  await expect(rows(page)).toHaveCount(5);

  await filter(page).fill('sub');
  await page.getByRole('option', { name: 'StudentSubscribed' }).click();
  await expect(positions(page)).toHaveText(['p4', 'p3']);

  await filter(page).fill('#cou');
  await filter(page).press('ArrowDown');
  await filter(page).press('Enter');
  await expect(filter(page)).toHaveValue('#course:');
  await page.getByRole('option', { name: 'course:c1' }).click();
  await expect(positions(page)).toHaveText(['p3']);

  // Nothing suggests what no event has yet, but it can be used.
  await page.getByRole('button', { name: 'Remove course:c1' }).click();
  await filter(page).fill('Later');
  await filter(page).press('Enter');
  await expect(live(page)).toBeVisible();
  await server.append('Ignored', 'Later');
  await expect(positions(page)).toHaveText(['p7', 'p4', 'p3']);

  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(rows(page)).toHaveCount(7);
});

test('takes a typed query with several items', async ({ page, start }) => {
  const { url } = await start({ events: courses });
  await connect(page, url);
  // The suggestions come from the events that were read.
  await expect(rows(page)).toHaveCount(5);
  await filter(page).fill('CourseArchived');
  await filter(page).press('Enter');
  await page.getByRole('button', { name: 'Advanced' }).click();
  await expect(editor(page)).toHaveValue('CourseArchived');
  await expect(editor(page)).toBeFocused();

  // The list keeps its events until a name is complete.
  await page.keyboard.press('End');
  await page.keyboard.type(' | Studen');
  await expect(suggestions(page)).toHaveText(['StudentSubscribed', /^student:/, 'student:s1']);
  await expect(positions(page)).toHaveText(['p5']);
  await page.keyboard.press('Enter');
  await expect(editor(page)).toHaveValue('CourseArchived | StudentSubscribed ');
  await expect(positions(page)).toHaveText(['p5', 'p4', 'p3']);

  await page.keyboard.type('#cou');
  await page.keyboard.press('Tab');
  await expect(editor(page)).toHaveValue('CourseArchived | StudentSubscribed #course:');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await expect(positions(page)).toHaveText(['p5', 'p4']);

  await page.keyboard.press('Enter');
  await page.keyboard.type('or #course:c1 ');
  await expect(positions(page)).toHaveText(['p5', 'p4', 'p3', 'p1']);
  await expect(page.locator('.code-input .token.or')).toHaveText('or');

  await page.keyboard.type('CourseDefined Other ');
  await expect(page.getByRole('alert')).toContainText('only one type');
  await expect(rows(page)).toHaveCount(4);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor(page)).not.toHaveValue(/Other $/);

  await editor(page).fill('#course:c1 or CourseArchived');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(positions(page)).toHaveText(['p5', 'p3', 'p1']);
  await page.getByRole('button', { name: 'Simple' }).click();
  await page.getByTitle('Edit this query').click();
  await expect(editor(page)).toHaveValue('#course:c1\nor CourseArchived');
});

test('keeps the colors exactly below the typed text', async ({ page, start }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { url } = await start({ events: courses });
  await connect(page, url);
  await page.getByRole('button', { name: 'Advanced' }).click();
  await editor(page).fill(`${'CourseDefined | '.repeat(12)}CourseArchived #${'long'.repeat(30)}\nor #"a b"\n`);
  const sizes = await page.locator('.code-input').evaluate((element) => {
    const [pre, area] = [element.querySelector('pre')!, element.querySelector('textarea')!];
    return { pre: [pre.clientWidth, pre.clientHeight], area: [area.clientWidth, area.scrollHeight] };
  });
  expect(sizes.area).toEqual(sizes.pre);
});

test('filters by a clicked tag', async ({ page, start }) => {
  const { url } = await start({ events: courses });
  await connect(page, url);
  await rows(page).first().getByRole('button', { name: 'course:c2' }).click();
  await expect(positions(page)).toHaveText(['p5', 'p4', 'p2']);
  await page.getByRole('button', { name: 'StudentSubscribed' }).click();
  await details(page).getByRole('button', { name: 'student:s1' }).click();
  await expect(positions(page)).toHaveText(['p4']);
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(rows(page)).toHaveCount(5);
});

test('copies the query as code and imports JSON', async ({ page, start, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { url } = await start({ events: courses });
  await connect(page, url);
  await importText(page, { items: [{ types: [] }] });
  await expect(transfer(page).getByRole('alert')).toContainText('"types" has to be a list');
  await importText(page, { items: [{ types: ['CourseArchived'] }, { tags: ['course:c1'] }] });
  await expect(transfer(page)).toBeHidden();
  await expect(positions(page)).toHaveText(['p5', 'p3', 'p1']);

  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole('button', { name: 'Advanced' }).click();
  await page.getByRole('button', { name: 'Copy JSON' }).click();
  await expect.poll(clipboard).toContain('"types": [');
  await page.getByRole('button', { name: 'Copy PHP' }).click();
  await expect.poll(clipboard).toContain("QueryItem::create(eventTypes: 'CourseArchived')");
});

test('saves, changes, exports, imports and deletes queries', async ({ page, start }) => {
  const { url } = await start({ events: courses });
  await connect(page, url);
  const name = saved(page).getByLabel('Name of the query');
  const names = saved(page).locator('li .open');

  await rows(page).last().getByRole('button', { name: 'course:c1' }).click();
  await openSaved(page);
  await name.fill('Course 1');
  await saved(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(saved(page)).toBeHidden();
  await openSaved(page);
  await saved(page).getByRole('button', { name: 'All events' }).click();
  await expect(rows(page)).toHaveCount(5);

  await page.reload();
  await openSaved(page);
  await saved(page).getByRole('button', { name: 'Course 1', exact: true }).click();
  await expect(positions(page)).toHaveText(['p3', 'p1']);
  await filter(page).fill('CourseDefined');
  await filter(page).press('Enter');
  await expect(page.locator('.queries')).toHaveText(/Course 1\s*changed/);
  await openSaved(page);
  await name.fill('First course');
  await saved(page).getByRole('button', { name: 'Save as new' }).click();
  await expect(page.locator('.queries')).toHaveText('First course');
  await openSaved(page);
  await expect(names).toHaveText(['All events', 'First course', 'Course 1']);
  await saved(page).getByRole('button', { name: 'Delete Course 1' }).click();
  await expect(names).toHaveText(['All events', 'First course']);

  await saved(page).getByRole('button', { name: 'Import and export…' }).click();
  const waiting = page.waitForEvent('download');
  await transfer(page).getByRole('button', { name: 'Export saved queries' }).click();
  const path = await (await waiting).path();
  const file = JSON.parse(await readFile(path, 'utf8'));
  expect(JSON.stringify(file)).not.toContain('127.0.0.1');
  await transfer(page).getByRole('button', { name: 'Close' }).click();

  await openSaved(page);
  await saved(page).getByRole('button', { name: 'Delete First course' }).click();
  await saved(page).getByRole('button', { name: 'Import and export…' }).click();
  await transfer(page).getByLabel('Choose file').setInputFiles({ name: 'file.json', mimeType: 'application/json', buffer: await readFile(path) });
  await expect(transfer(page).getByRole('textbox')).toHaveValue(/First course/);
  await transfer(page).getByRole('button', { name: 'Import', exact: true }).click();
  await expect(transfer(page).getByRole('status')).toHaveText('Added 1 query.');
  await importText(page, file);
  await expect(transfer(page).getByRole('status')).toContainText('here already');
  await importText(page, { something: 'else' });
  await expect(transfer(page).getByRole('alert')).toContainText('neither');
});

test('keeps a name typed right after the saved queries open', async ({ page, start }) => {
  const { url } = await start({ events: courses });
  await connect(page, url);
  await rows(page).last().getByRole('button', { name: 'course:c1' }).click();
  await expect(rows(page)).toHaveCount(2);
  // In one task, so that no event the browser queues on opening comes in between.
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('.queries')!.click();
    const input = document.querySelector<HTMLInputElement>('[aria-label="Name of the query"]')!;
    input.value = 'Course 1';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await saved(page).getByRole('button', { name: 'Save', exact: true }).click({ timeout: 5000 });
  await expect(page.locator('.queries')).toHaveText('Course 1');
});

test('suggests the types and tags of a playground model', async ({ page, start }) => {
  const { url } = await start();
  await connect(page, url);
  await importText(page, {
    dcbModelVersion: '10.0',
    name: 'Shop',
    eventDefinitions: [{ name: 'OrderPlaced' }],
    customTypeDefinitions: [{ name: 'OrderId', isTag: true, tagSchema: 'order:{value}' }],
  });
  await expect(page.getByText('“Shop” added 1 event type and 1 kind of tags')).toBeVisible();
  await page.keyboard.press('Escape');
  await filter(page).click();
  await expect(suggestions(page)).toHaveText(['OrderPlaced', /^order:/]);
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

  await filter(page).fill('Type58');
  await page.getByRole('option', { name: 'Type58' }).click();
  await page.getByRole('button', { name: 'Count all' }).click();
  await expect(page.getByText('689 when counted')).toBeVisible();

  // Counting has read every event, so it also knows their tags.
  await filter(page).fill('#39');
  await expect(suggestions(page).first()).toHaveText('number:39');
  await filter(page).fill('#number:58');
  await suggestions(page).first().click();
  await expect(positions(page)).toHaveText(['p58']);
});
