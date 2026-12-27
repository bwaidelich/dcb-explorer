import { expect, test as base, type Page } from '@playwright/test';
import { sampleEvents } from '../spec/conformance/src/sample-events.js';
import { eventsOf, startMemoryServer, type MemoryServer } from '../tests/memory-server';

type Start = (options?: Record<string, unknown>) => Promise<MemoryServer>;

const test = base.extend<{ start: Start }>({
  start: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (/Content Security Policy|svelte/i.test(message.text())) problems.push(message.text());
    });
    const servers: MemoryServer[] = [];
    await use(async (options = {}) => {
      const server = await startMemoryServer({ allowedOrigins: ['http://localhost:4173'], ...options });
      servers.push(server);
      return server;
    });
    await Promise.all(servers.map((server) => server.close()));
    expect(problems).toEqual([]);
  },
});

async function connect(page: Page, url: string, token = '') {
  await page.goto('/');
  await page.getByLabel('Address').fill(url);
  await page.getByLabel('Token').fill(token);
  await page.getByRole('button', { name: 'Connect' }).click();
}
const rows = (page: Page) => page.locator('tbody tr');
const details = (page: Page) => page.getByLabel('Event details');

test('lists the sample events, newest first, and shows every kind of data', async ({ page, start }) => {
  const { url } = await start({ events: sampleEvents });
  await connect(page, url);
  await expect(rows(page)).toHaveCount(10);
  await expect(rows(page).first()).toContainText('LegacyEventImported');

  await page.getByRole('button', { name: 'LegacyEventImported' }).click();
  await expect(details(page)).toContainText('not valid JSON');
  await expect(details(page)).toContainText('{ not quite JSON');

  await page.getByRole('button', { name: 'CourseImageUploaded' }).click();
  await expect(details(page)).toContainText('image/png');
  const download = page.waitForEvent('download');
  await details(page).getByRole('button', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toBe('event-p9.bin');

  await page.getByRole('button', { name: 'CourseNoteAdded' }).click();
  await expect(details(page)).toContainText('Moved to *B 12*.');

  await rows(page).filter({ hasText: 'p6' }).click();
  await expect(details(page)).toContainText('correlationId');
  await expect(details(page).locator('pre')).toHaveText('{\n  "courseId": "c1",\n  "studentId": "s2"\n}');
});

for (const subscribe of [true, false]) {
  test(`shows new events ${subscribe ? 'from the stream' : 'by asking'}`, async ({ page, start }) => {
    const server = await start({ events: eventsOf(1), capabilities: { subscribe } });
    await connect(page, server.url);
    await expect(page.getByText('Live', { exact: subscribe })).toBeVisible();
    await server.append('First', 'Second');
    await expect(rows(page).locator('.type')).toHaveText(['Second', 'First', 'Counted']);
  });
}

test('fills an empty store', async ({ page, start }) => {
  const server = await start();
  await connect(page, server.url);
  await expect(page.getByText('This store has no events yet.')).toBeVisible();
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await server.append('First');
  await expect(rows(page)).toHaveCount(1);
});

test('loads further pages in both orders', async ({ page, start }) => {
  const server = await start({ events: eventsOf(150) });
  await connect(page, server.url);
  await expect(page.getByTestId('count')).toHaveText('100 loaded, more available');
  await server.append('New');
  await expect(rows(page)).toHaveCount(101);
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(page.getByTestId('count')).toHaveText('151 loaded');
  await expect(rows(page).last()).toContainText('p1');

  await page.getByLabel('Order').selectOption('oldest');
  await expect(rows(page).first()).toContainText('p1');
  await expect(page.getByTestId('count')).toHaveText('100 loaded, more available');
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await server.append('Last');
  await expect(rows(page).last()).toContainText('Last');
});

test('reads forwards if the store cannot read backwards', async ({ page, start }) => {
  const { url } = await start({ events: eventsOf(3), capabilities: { readBackwards: false } });
  await connect(page, url);
  await expect(rows(page).first()).toContainText('p1');
  await expect(page.getByLabel('Order')).toHaveValue('oldest');
});

test('does not interpret events as HTML', async ({ page, start }) => {
  const html = '<img src=x onerror="document.title=1">';
  const { url } = await start({ events: [{ type: html, tags: [html], data: html, contentType: 'text/html' }] });
  await connect(page, url);
  await rows(page).click();
  await expect(details(page).locator('pre')).toHaveText(html);
  await expect(page.locator('main img')).toHaveCount(0);
});

test('asks for a token and keeps it out of permanent storage', async ({ page, start }) => {
  const { url } = await start({ token: 'secret', events: eventsOf(1) });
  await connect(page, url);
  await expect(page.getByRole('alert')).toContainText('This store requires a token.');
  await page.getByLabel('Token').fill('secret');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(rows(page)).toHaveCount(1);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('secret');

  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Change store' }).click();
  await expect(page.getByRole('heading', { name: 'Connect' })).toBeVisible();
});

test('explains what to do if the store does not allow the page', async ({ page, start }) => {
  const { url } = await start({ allowedOrigins: [] });
  await connect(page, url);
  await expect(page.getByRole('alert')).toContainText('--allow-origin http://localhost:4173');
  await page.getByLabel('Address').fill('ftp://x');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByRole('alert')).toContainText('http://');
});

test('recovers when the connection breaks', async ({ page, start }) => {
  const server = await start({ events: eventsOf(1) });
  await connect(page, server.url);
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  server.drop();
  await expect(page.getByText('Connection lost')).toBeVisible();
  await server.append('Later');
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
});
