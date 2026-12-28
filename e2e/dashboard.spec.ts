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

const perCourse = 'projection Capacity (tag courseId: CourseId): integer = 0 {\n  on CourseDefined => set event.data.capacity\n}';

test('shows a value in the way that was chosen', async ({ page, start }) => {
  const server = await start({ events: [...events, course('c3', 5), course('c4', 60)] });
  await connect(page, server.url);
  await expect(rows(page)).toHaveCount(7);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'New widget' }).click();
  await source(page).fill('untagged projection Total: integer = 0 {\n  on CourseDefined => increment event.data.capacity\n}');

  const preview = page.getByRole('region', { name: 'Preview' });
  const choice = page.getByRole('group', { name: 'Show as' });
  await expect(choice.getByRole('button')).toHaveText(['Number with trend', 'Number', 'Line chart', 'Change per day', 'Goal', 'JSON']);
  await expect(preview.locator('.big')).toHaveText('100');
  await choice.getByRole('button', { name: 'Goal' }).click();
  await page.getByLabel('Goal', { exact: true }).fill('200');
  await expect(preview).toContainText('50 % of the goal');
  await page.getByRole('button', { name: 'Add widget' }).click();
  await expect(widget(page, 'Total')).toContainText('100 of 200');

  // The choice fits the type of the projection.
  await widget(page, 'Total').getByRole('button', { name: 'Edit' }).click();
  await source(page).fill(perCourse);
  await expect(choice.getByRole('button', { name: 'Bars' })).toHaveAttribute('aria-pressed', 'true');
  await expect(preview.locator('dt')).toHaveText(['c4', 'c2', 'c1', 'c3']);
  await choice.getByRole('button', { name: 'Total' }).click();
  await expect(preview).toContainText('Average25');
  await choice.getByRole('button', { name: 'Share' }).click();
  await expect(preview.getByRole('img')).toHaveAttribute('aria-label', 'c4 60 %, c2 25 %, c1 10 %, c3 5 %');
  await choice.getByRole('button', { name: 'Distribution' }).click();
  await expect(preview.getByRole('img')).toHaveAttribute('aria-label', /^CourseId by value: 0–9: 1, 10–19: 1, 20–29: 1/);
  await choice.getByRole('button', { name: 'One tag' }).click();
  await page.getByLabel('CourseId', { exact: true }).fill('c2');
  await expect(preview.locator('.big')).toHaveText('25');
  await choice.getByRole('button', { name: 'Table' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  const table = widget(page, 'Capacity').getByRole('table');
  await expect(table.locator('tbody td:first-child')).toHaveText(['c4', 'c3', 'c2', 'c1']);
  await table.getByRole('button', { name: 'Value' }).click();
  await expect(table.locator('tbody td:first-child')).toHaveText(['c4', 'c2', 'c1', 'c3']);
  await expect(table.getByRole('columnheader', { name: 'Value' })).toHaveAttribute('aria-sort', 'descending');

  await page.goto('/');
  await expect(widget(page, 'Capacity').getByRole('table')).toBeVisible();
});

test('shows lists, records and answers', async ({ page, start }) => {
  const { url } = await start({ events: [{ type: 'Opened', tags: [], data: '{"at":"2026-01-02T03:04:05Z","who":{"name":"Ada","age":36}}' }] });
  await connect(page, url);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  const record = 'record Person { name: string, age: integer }\n';
  await add(page, 'untagged projection IsOpen: boolean = false {\n  on Opened => set true\n}');
  await expect(widget(page, 'Is Open').locator('.big')).toHaveText('Yes');
  await add(page, `${record}untagged projection Host: Person = null {\n  on Opened => set event.data.who\n}`);
  await expect(widget(page, 'Host').locator('dl')).toHaveText('nameAdaage36');
  await add(page, `${record}untagged projection Guests: Person[] = [] {\n  on Opened => append event.data.who\n}`);
  await expect(widget(page, 'Guests').locator('tbody td')).toHaveText(['Ada', '36']);
  await page.getByRole('button', { name: 'New widget' }).click();
  await source(page).fill('untagged projection Since: string = null {\n  on Opened => set event.data.at\n}');
  await page.getByRole('button', { name: 'Date and age' }).click();
  await page.getByRole('button', { name: 'Add widget' }).click();
  await expect(widget(page, 'Since').locator('time')).toHaveText(/ago$/);
});

/** The memory server records everything now, so the times are put in on the way: one day for each event, or none at all. */
async function recordDaily(page: Page, count: number, known = true) {
  await page.route('**/read', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const event of body.events) {
      const { position } = event;
      const index = Number(/\d+/.exec(position)![0]);
      if (known) event.recordedAt = new Date(Date.now() - (count - index) * 86_400_000).toISOString();
      else delete event.recordedAt;
    }
    await route.fulfill({ response, json: body });
  });
}
const totalCapacity = 'untagged projection Total: integer = 0 {\n  on CourseDefined => increment event.data.capacity\n}';

test('shows how a value changed over time', async ({ page, start }) => {
  const server = await start({ events: [course('c1', 10), course('c2', 25), course('c3', 5), course('c4', 60)] });
  await recordDaily(page, 4);
  await connect(page, server.url);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  const total = widget(page, 'Total');
  const show = async (name: string) => {
    await total.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: 'Save' }).click();
  };
  await add(page, totalCapacity);

  await show('Line chart');
  await expect(total.getByRole('img')).toHaveAttribute('aria-label', 'From 10 to 100');
  await expect(total.locator('.reading')).toHaveText(/^100\s+now$/);
  await total.locator('.hover').hover({ position: { x: 2, y: 20 } });
  await expect(total.locator('.reading b')).toHaveText('10');
  await show('Change per day');
  await expect(total.getByRole('img')).toHaveAttribute('aria-label', /: 0, .+: \+10, .+: \+25, .+: \+5, .+: \+60/);

  const latest = widget(page, 'Latest');
  await add(page, 'untagged projection Latest: string = null {\n  on CourseDefined => set event.data.name\n}');
  await latest.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Recent values' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(latest.getByRole('listitem').first()).toHaveText(/^Course c4/);
  await expect(latest.getByRole('listitem').last()).toHaveText(/^Course c1\s*[34] d ago$/);
  await server.appendEvents([course('c5', 1)]);
  await expect(latest.getByRole('listitem').first()).toHaveText(/^Course c5\s*just now$/);

  // Needs what was not kept before, so it is read again.
  const capacity = widget(page, 'Capacity');
  await add(page, perCourse);
  await capacity.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Trend per tag' }).click();
  await expect(page.getByRole('region', { name: 'Preview' }).locator('svg')).toHaveCount(5);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(capacity.locator('.trends svg')).toHaveCount(5);
  await expect(capacity.getByRole('listitem').first()).toHaveText(/^c4\s*60\s*$/);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('says that there are no days without times', async ({ page, start }) => {
  const { url } = await start({ events });
  await recordDaily(page, 5, false);
  await connect(page, url);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'New widget' }).click();
  await source(page).fill(totalCapacity);
  await page.getByRole('button', { name: 'Change per day' }).click();
  await expect(page.getByText('This store does not say when it recorded an event')).toBeVisible();
  await page.getByRole('button', { name: 'Line chart' }).click();
  await expect(page.getByText('First change')).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

const titles = (page: Page) => page.getByRole('article').getByRole('heading', { level: 2 });
async function addThree(page: Page, url: string) {
  await connect(page, url);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  for (const name of ['One', 'Two', 'Three']) await add(page, `untagged projection ${name}: integer = 0 {\n  on CourseDefined => increment 1\n}`);
  await expect(titles(page)).toHaveText(['One', 'Two', 'Three']);
}
const middle = async (page: Page, name: string) => {
  const { x, y, width, height } = (await widget(page, name).boundingBox())!;
  return [x + width / 2, y + height / 2] as const;
};

test('shows the tools of a widget only when they are needed', async ({ page, start }) => {
  const { url } = await start({ events });
  await addThree(page, url);
  const tools = widget(page, 'One').locator('.tools');
  await page.mouse.move(0, 0);
  await expect(tools).toHaveCSS('opacity', '0');
  await widget(page, 'One').hover();
  await expect(tools).toHaveCSS('opacity', '1');
  await page.mouse.move(0, 0);
  await expect(tools).toHaveCSS('opacity', '0');
  await tools.getByRole('button', { name: 'Edit' }).focus();
  await expect(tools).toHaveCSS('opacity', '1');
});

test('moves a widget with the mouse', async ({ page, start }) => {
  const { url } = await start({ events });
  await addThree(page, url);
  await widget(page, 'One').getByRole('heading').hover();
  await page.mouse.down();
  await page.mouse.move(...(await middle(page, 'Three')), { steps: 8 });
  await expect(titles(page)).toHaveText(['Two', 'Three', 'One']);
  // Goes back with Escape.
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(titles(page)).toHaveText(['One', 'Two', 'Three']);

  await widget(page, 'Three').hover();
  await widget(page, 'Three').getByRole('button', { name: 'Move', exact: true }).hover();
  await page.mouse.down();
  await page.mouse.move(...(await middle(page, 'One')), { steps: 8 });
  await page.mouse.up();
  await expect(titles(page)).toHaveText(['Three', 'One', 'Two']);
  await expect(page.locator('.dragged')).toHaveCount(0);
  await page.goto('/');
  await expect(titles(page)).toHaveText(['Three', 'One', 'Two']);
});

test('moves a widget with the keyboard', async ({ page, start }) => {
  const { url } = await start({ events });
  await addThree(page, url);
  const move = widget(page, 'One').getByRole('button', { name: 'Move', exact: true });
  await move.press('ArrowLeft');
  await move.press('ArrowRight');
  await expect(titles(page)).toHaveText(['Two', 'One', 'Three']);
  await expect(page.getByText('Moved to place 2 of 3')).toBeAttached();
  await expect(move).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(titles(page)).toHaveText(['Two', 'Three', 'One']);
});

test.describe('with touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('has a button for the tools, and moves a widget with a finger', async ({ page, start }) => {
    const { url } = await start({ events });
    await addThree(page, url);
    const one = widget(page, 'One');
    await expect(one.getByRole('button', { name: 'Remove', exact: true })).toBeHidden();
    await one.getByRole('button', { name: 'Edit, move or remove' }).tap();
    const box = (await one.getByRole('button', { name: 'Move', exact: true }).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);

    const touch = await page.context().newCDPSession(page);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [{ x, y: at }] });
    const [, target] = await middle(page, 'Two');
    await send('touchStart', y);
    for (let step = 1; step <= 6; step++) await send('touchMove', y + ((target - y) * step) / 6);
    await expect(titles(page)).toHaveText(['Two', 'One', 'Three']);
    await send('touchEnd');
    await expect(page.locator('.dragged')).toHaveCount(0);

    await page.getByRole('heading', { name: 'Dashboard' }).tap();
    await expect(one.getByRole('button', { name: 'Remove', exact: true })).toBeHidden();
  });
});

test('helps to find a property within another one', async ({ page, start }) => {
  const { url } = await start({ events: [{ type: 'ContractWasImported', tags: [], data: '{"contract":{"__type":"Lease"}}' }] });
  await connect(page, url);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'New widget' }).click();
  const source = (path: string) => `untagged projection Kind: string = null {\n  on ContractWasImported => set event.data.${path}\n}`;
  await page.getByLabel('Projection').fill(source('__type'));
  await expect(page.getByLabel('Preview')).toContainText('No ContractWasImported event has event.data.__type. There is event.data.contract.__type.');
  await page.getByLabel('Projection').fill(source('contract.__type'));
  await expect(page.getByLabel('Preview')).toContainText('Lease');
  await page.getByRole('button', { name: 'Add widget' }).click();
  await expect(page.getByRole('article', { name: 'Kind' })).toContainText('Lease');
});
