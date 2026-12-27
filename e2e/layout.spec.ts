import { sampleEvents } from '../spec/conformance/src/sample-events.js';
import { eventsOf } from '../tests/memory-server';
import { connect, details, expect, rows, test } from './fixtures';

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 900, height: 1000 };

for (const [name, viewport] of Object.entries({ phone: PHONE, tablet: TABLET })) {
  test(`shows the event over the list on a ${name}`, async ({ page, start }) => {
    await page.setViewportSize(viewport);
    const { url } = await start({ events: sampleEvents });
    await connect(page, url);
    await expect(details(page)).toBeHidden();
    await expect(rows(page).first().locator('time')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    const first = rows(page).first();
    await first.locator('.type').click();
    await expect(details(page)).toBeInViewport();
    await expect(details(page)).toContainText('Position');
    await details(page).getByRole('button', { name: 'Close' }).click();
    await expect(details(page)).toBeHidden();

    await first.locator('.type').click();
    await page.keyboard.press('Escape');
    await expect(details(page)).toBeHidden();

    // Clicking a tag shows its events, so the list has to be visible again.
    const tagged = rows(page).filter({ has: page.locator('.tag') }).first();
    await tagged.locator('.type').click();
    await details(page).locator('.tag').first().click();
    await expect(details(page)).toBeHidden();
  });
}

test('shows the age of events and the time on hover', async ({ page, start }) => {
  const { url } = await start({ events: sampleEvents });
  await connect(page, url);
  const time = rows(page).first().locator('time');
  await expect(time).toHaveText(/^(just now|(in )?\d+ (min|h|d|mo|y)( ago)?)$/);
  const at = new Date((await time.getAttribute('datetime'))!);
  await expect(time).toHaveAttribute('title', new RegExp(String(at.getFullYear())));
  await page.clock.install({ time: new Date(at.getTime() + 2 * 3600_000) });
  await page.reload();
  await expect(time).toHaveText('2 h ago');
  await page.clock.runFor(3600_000);
  await expect(time).toHaveText('3 h ago');
});

test('shows everything about the store and switches to another', async ({ page, start }) => {
  await page.setViewportSize(PHONE);
  const first = await start({ events: eventsOf(1) });
  const second = await start({ events: eventsOf(2), capabilities: { subscribe: false } });
  const store = page.getByRole('dialog', { name: 'Event store' });
  const openStore = () => page.getByRole('banner').getByRole('button', { name: 'Memory' }).click();

  await connect(page, first.url);
  await expect(rows(page)).toHaveCount(1);
  await openStore();
  await store.getByRole('button', { name: 'Other address…' }).click();
  await page.getByLabel('Address').fill(second.url);
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(rows(page)).toHaveCount(2);

  await openStore();
  await expect(store).toContainText(second.url);
  await expect(store).toContainText('DCB HTTP API 0.1');
  await expect(store).toContainText('Page size');
  await expect(store.getByRole('listitem').filter({ hasText: 'Subscribe' }).getByRole('img')).toHaveAccessibleName('Not supported:');
  await expect(store.getByRole('listitem').filter({ hasText: 'Metadata' }).getByRole('img')).toHaveAccessibleName('Supported:');
  await expect(store).toBeInViewport({ ratio: 1 });

  await store.getByRole('button', { name: first.url }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(store).toBeHidden();

  // A store that is gone leads to the form, which says why.
  await second.close();
  await openStore();
  await store.getByRole('button', { name: second.url }).click();
  await expect(page.getByRole('alert')).toContainText('did not answer');
  await expect(page.getByLabel('Address')).toHaveValue(second.url);
});

for (const [state, hint] of [
  ['denied', 'does not let this page access'],
  ['prompt', 'still waits for you'],
] as const) {
  test(`explains a permission that is ${state}`, async ({ page }) => {
    // The permission exists only for pages with https.
    await page.route('https://explorer.test/**', async (route) => {
      const { pathname } = new URL(route.request().url());
      await route.fulfill({ response: await route.fetch({ url: `http://localhost:4173${pathname}` }) });
    });
    await page.route('http://127.0.0.1:9/**', (route) => route.abort());
    await page.addInitScript((state) => {
      navigator.permissions.query = async () => ({ state }) as PermissionStatus;
    }, state);
    await page.goto('https://explorer.test/');
    await page.getByLabel('Address').fill('http://127.0.0.1:9');
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByRole('alert')).toContainText(hint);
  });
}
