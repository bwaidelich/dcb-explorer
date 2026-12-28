import type { Page } from '@playwright/test';
import { sampleEvents } from '../spec/conformance/src/sample-events.js';
import { eventsOf } from '../tests/memory-server';
import { expect, rows, test } from './fixtures';

const configure = (page: Page, body: string) => page.route('**/config.json', (route) => route.fulfill({ contentType: 'application/json', body }));
const cards = (page: Page) => page.getByRole('article');

test('opens the demo with a dashboard, and keeps what was changed there', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open the demo' }).click();
  await expect(cards(page)).toHaveCount(6);
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await expect(cards(page).getByRole('alert')).toHaveCount(0);

  const students = page.getByRole('article', { name: 'Latest Students' });
  await students.hover();
  await students.getByRole('button', { name: 'Remove', exact: true }).click();
  await students.getByRole('button', { name: 'Really remove' }).click();
  await expect(cards(page)).toHaveCount(5);
  await page.reload();
  await expect(cards(page)).toHaveCount(5);

  await page.getByRole('link', { name: 'Events' }).click();
  await expect(page.getByTestId('count')).toContainText('more available');
  const count = await rows(page).count();
  await expect.poll(() => rows(page).count(), { timeout: 10_000 }).toBeGreaterThan(count);
});

test('changes between a store and the demo', async ({ page, start }) => {
  const { url } = await start({ events: eventsOf(3) });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open the demo' }).click();
  await page.getByRole('button', { name: 'Demo' }).click();
  await expect(page.getByRole('dialog', { name: 'Event store' })).toContainText('Made up events');
  await page.getByRole('button', { name: 'Other address…' }).click();
  await page.getByLabel('Address').fill(url);
  await page.getByRole('button', { name: 'Connect' }).click();
  await page.getByRole('link', { name: 'Events' }).click();
  await expect(rows(page)).toHaveCount(3);
  await page.getByRole('button', { name: 'Memory' }).click();
  await page.getByRole('button', { name: 'Demo made up events' }).click();
  await expect(page.getByRole('button', { name: 'Demo' })).toBeVisible();
});

test('connects to the configured store without asking', async ({ page, start }) => {
  const { url } = await start({ events: sampleEvents });
  await configure(page, JSON.stringify({ store: url }));
  await page.goto('/');
  await expect(rows(page)).toHaveCount(10);
  await page.getByRole('button', { name: 'Memory' }).click();
  await expect(page.getByRole('dialog', { name: 'Event store' })).toContainText(url);
  await expect(page.getByText('Change store')).toHaveCount(0);
});

test('asks only for the token of the configured store', async ({ page, start }) => {
  const { url } = await start({ events: sampleEvents, token: 'secret' });
  await configure(page, JSON.stringify({ store: url }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('This store requires a token.');
  await expect(page.getByLabel('Address')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open the demo' })).toHaveCount(0);
  await page.getByLabel('Token').fill('secret');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(rows(page)).toHaveCount(10);
  await page.reload();
  await expect(rows(page)).toHaveCount(10);
});

test('says when the configuration is wrong', async ({ page }) => {
  await configure(page, '{ "store": "localhost:8080" }');
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('"store" in config.json has to be an address');
});

test('works below a path', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    const { protocol, pathname } = new URL(request.url());
    if (protocol === 'http:' && !pathname.startsWith('/dcb-explorer/')) outside.push(pathname);
  });
  await page.route('**/dcb-explorer/**', async (route) =>
    route.fulfill({ response: await route.fetch({ url: route.request().url().replace('/dcb-explorer/', '/') }) }),
  );
  await page.goto('/dcb-explorer/');
  await page.getByRole('button', { name: 'Open the demo' }).click();
  await expect(cards(page)).toHaveCount(6);
  expect(outside).toEqual([]);
});
