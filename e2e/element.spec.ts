import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { sampleEvents } from '../spec/conformance/src/sample-events.js';
import { eventsOf } from '../tests/memory-server';
import { expect, rows, test } from './fixtures';

const APP = 'http://app.test';
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
/** Styles that applications really have, and some that only want to disturb. */
const HOST_STYLE = `
  html, body { margin: 0; height: 100%; }
  body { display: grid; grid-template-columns: 256px 1fr; font: italic 20px/2 serif; color: red; letter-spacing: 3px; text-align: right; }
  main { overflow-y: auto; height: 100vh; }
  * { box-sizing: content-box; }
  button, input, h1, table, td, .panel, .btn, .widget { background: lime !important; border: 5px solid blue !important; padding: 20px !important; }
  .hidden, [hidden] { display: none; }`;

/** An application with a login, a strict policy, and the API of the store at /admin/store. */
async function openApp(page: Page, storeUrl: string, element: string): Promise<{ signedIn: boolean; requests: string[] }> {
  const app = { signedIn: true, requests: [] as string[] };
  await page.context().addCookies([{ name: 'session', value: 'abc', url: APP, httpOnly: true, sameSite: 'Lax' }]);
  await page.route(`${APP}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    app.requests.push(pathname);
    if (pathname === '/login') return route.fulfill({ contentType: 'text/html', body: '<h1>Login</h1>' });
    if (pathname === '/host.css') return route.fulfill({ contentType: 'text/css', body: HOST_STYLE });
    if (pathname.startsWith('/dcb-explorer/')) {
      const file = pathname.replace('/dcb-explorer/', '');
      return route.fulfill({ contentType: TYPES[extname(file)] ?? '', body: await readFile(`dist-element/${file}`) });
    }
    if (pathname.startsWith('/admin/store')) {
      const cookies = (await route.request().allHeaders()).cookie ?? '';
      if (!app.signedIn || !cookies.includes('session=abc')) return route.fulfill({ status: 401, body: 'Unauthorized' });
      const path = pathname.replace('/admin/store', '');
      const response = await route.fetch({ url: storeUrl + path });
      if (path !== '/') return route.fulfill({ response });
      // Like the PHP server, which answers in one piece.
      const info = await response.json();
      return route.fulfill({ response, json: { ...info, capabilities: { ...info.capabilities, subscribe: false } } });
    }
    return route.fulfill({
      contentType: 'text/html',
      headers: { 'content-security-policy': "default-src 'self'" },
      body: `<!doctype html><title>Admin</title><link rel="stylesheet" href="/host.css">
        <script type="module" src="/dcb-explorer/dcb-explorer.js"></script><nav>Menu</nav><main>${element}</main>`,
    });
  });
  await page.goto(`${APP}/admin#section`);
  return app;
}
const explorer = (page: Page) => page.locator('dcb-explorer');
const set = (page: Page, name: string, value: string | null) =>
  explorer(page).evaluate((element, { name, value }) => (value === null ? element.removeAttribute(name) : element.setAttribute(name, value)), { name, value });
const stored = (page: Page, storage: 'localStorage' | 'sessionStorage') =>
  page.evaluate((storage) => Object.keys(window[storage]).filter((key) => key.includes('.values:')).length, storage);

test('works in an application with the session of its login', async ({ page, start }) => {
  const { url } = await start({ events: sampleEvents });
  await openApp(page, url, '<dcb-explorer store="/admin/store"></dcb-explorer>');
  await expect(rows(page)).toHaveCount(10);

  // The page around it stays as it is, and does not change how the explorer looks.
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page).toHaveTitle('Admin');
  await expect(page).toHaveURL(`${APP}/admin#section`);
  const button = page.getByRole('button', { name: 'New widget' });
  await expect(button).toHaveCSS('letter-spacing', 'normal');
  await expect(button).toHaveCSS('font-style', 'normal');
  await expect(button).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  expect(await page.evaluate(() => document.fonts.ready.then((fonts) => [...fonts].filter(({ status }) => status === 'loaded').length))).toBeGreaterThan(0);

  await button.click();
  const source = page.getByLabel('Projection');
  await source.press('ControlOrMeta+a');
  await page.keyboard.type('untagged projection Students: integer = 0 {\n  on StudentReg');
  await page.keyboard.press('Tab');
  await page.keyboard.type('=> increment 1\n}');
  await page.getByRole('button', { name: 'Add widget' }).click();
  await expect(page.getByRole('article', { name: 'Students' })).toBeVisible();

  // Whoever signs in next must not find the values.
  await expect.poll(async () => (await explorer(page).evaluate((element) => element.remove()), stored(page, 'sessionStorage'))).toBe(1);
  expect(await stored(page, 'localStorage')).toBe(0);
});

test('shows the menu of the store below its button', async ({ page, start }) => {
  const { url } = await start({ events: eventsOf(1) });
  await openApp(page, url, '<dcb-explorer store="/admin/store"></dcb-explorer>');
  const button = page.getByRole('button', { name: 'Memory' });
  await button.click();
  const [menu, below] = [await page.getByRole('dialog', { name: 'Event store' }).boundingBox(), await button.boundingBox()];
  expect(menu!.y).toBeCloseTo(below!.y + below!.height + 6, 0);
  expect(menu!.x + menu!.width).toBeCloseTo(below!.x + below!.width, 0);
  await expect(page.getByText('Change store')).toHaveCount(0);
});

test('shows only the events of a query, and follows its attributes', async ({ page, start }) => {
  const { url } = await start({ events: sampleEvents });
  const app = await openApp(page, url, '<dcb-explorer store="/admin/store" view="events" query="CourseDefined"></dcb-explorer>');
  await expect(rows(page).first()).toContainText('CourseDefined');
  const courses = await rows(page).count();
  expect(courses).toBeLessThan(10);
  await expect(page.getByRole('navigation', { name: 'Views' })).toHaveCount(0);

  await set(page, 'query', '');
  await expect(rows(page)).toHaveCount(10);
  await set(page, 'query', 'CourseDefined |');
  await expect(page.getByRole('alert')).toContainText('The attribute "query": An event type has to follow');
  await set(page, 'query', 'CourseDefined');
  await expect(rows(page)).toHaveCount(courses);

  await set(page, 'view', 'dashboard');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await set(page, 'view', null);
  await expect(page.getByRole('navigation', { name: 'Views' })).toBeVisible();

  const before = app.requests.length;
  await set(page, 'store', '/admin/store/?');
  await expect(page.getByRole('alert')).toBeVisible();
  await set(page, 'store', '/admin/store');
  await expect(rows(page)).not.toHaveCount(0);
  expect(app.requests.length).toBeGreaterThan(before);
});

test('says that a session has ended, and forgets its values', async ({ page, start }) => {
  const { url } = await start({ events: sampleEvents });
  const app = await openApp(page, url, '<dcb-explorer store="/admin/store"></dcb-explorer>');
  await expect(rows(page)).toHaveCount(10);
  await page.evaluate((key) => sessionStorage.setItem(key, '{}'), `dcb-explorer.values:${APP}/admin/store#x`);
  app.signedIn = false;
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('You are not signed in, or your session has ended.');
  await expect(page.getByLabel('Token')).toHaveCount(0);
  expect(await stored(page, 'sessionStorage')).toBe(0);
  app.signedIn = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(rows(page)).toHaveCount(10);
});

test('stops asking once it is removed, and goes on when it is only moved', async ({ page, start }) => {
  const { url } = await start({ events: eventsOf(3) });
  const app = await openApp(page, url, '<dcb-explorer store="/admin/store"></dcb-explorer><div id="other"></div>');
  await expect(rows(page)).toHaveCount(3);
  const count = () => app.requests.filter((path) => path === '/admin/store/').length;
  await explorer(page).evaluate((element) => document.getElementById('other')!.append(element));
  await expect(rows(page)).toHaveCount(3);
  expect(count()).toBe(1);

  await explorer(page).evaluate((element) => element.remove());
  await page.waitForTimeout(200);
  const before = app.requests.length;
  await page.waitForTimeout(3500);
  expect(app.requests.length).toBe(before);
});

test('has the layout of the room it gets, and the colors it is told', async ({ page, start }) => {
  const { url } = await start({ events: eventsOf(3) });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1100, height: 800 });
  await openApp(page, url, '<dcb-explorer store="/admin/store"></dcb-explorer>');
  await rows(page).first().locator('.type').click();
  // 844 pixels beside the menu.
  await expect(page.getByRole('dialog', { name: 'Event', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  const inside = page.locator('dcb-explorer .explorer');
  await expect(inside).toHaveCSS('background-color', 'rgb(245, 246, 247)');
  await set(page, 'theme', 'auto');
  await expect(inside).toHaveCSS('background-color', 'rgb(26, 28, 35)');
  await set(page, 'theme', 'light');
  await expect(inside).toHaveCSS('background-color', 'rgb(245, 246, 247)');
  await explorer(page).evaluate((element) => {
    element.style.setProperty('--dcb-background', 'rgb(1, 2, 3)');
    element.style.setProperty('--dcb-font', 'Georgia');
  });
  await expect(inside).toHaveCSS('background-color', 'rgb(1, 2, 3)');
  await expect(inside).toHaveCSS('font-family', /^Georgia/);
});

test('needs a store', async ({ page, start }) => {
  const { url } = await start({ events: [] });
  await openApp(page, url, '<dcb-explorer></dcb-explorer>');
  await expect(page.getByRole('alert')).toContainText('The attribute "store" has to be an address');
});

test('scrolls what is around it while a widget is moved', async ({ page, start }) => {
  const { url } = await start({ events: sampleEvents });
  await page.setViewportSize({ width: 700, height: 500 });
  await openApp(page, url, '');
  const widgets = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ id: name, source: `untagged projection ${name}: integer = 0 {\n  on CourseDefined => increment 1\n}` }));
  await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [`dcb-explorer.dashboard:${APP}/admin/store`, JSON.stringify(widgets)]);
  await page.locator('main').evaluate((main) => (main.innerHTML = '<dcb-explorer store="/admin/store" view="dashboard"></dcb-explorer>'));
  await expect(page.getByRole('article')).toHaveCount(5);
  const title = (await page.getByRole('heading', { name: 'A', exact: true }).boundingBox())!;
  await page.mouse.move(title.x + 5, title.y + 10);
  await page.mouse.down();
  await page.mouse.move(title.x + 5, 480, { steps: 5 });
  await expect.poll(() => page.locator('main').evaluate(({ scrollTop }) => scrollTop)).toBeGreaterThan(200);
  await page.mouse.up();
  await expect(page.getByRole('article').first()).not.toHaveAccessibleName('A');
});
