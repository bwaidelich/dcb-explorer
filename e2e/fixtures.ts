import { expect, test as base, type Page } from '@playwright/test';
import { startMemoryServer, type MemoryServer } from '../tests/memory-server';

type Start = (options?: Record<string, unknown>) => Promise<MemoryServer>;

export const test = base.extend<{ start: Start }>({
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
    // Requests that are still on their way no longer matter.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await Promise.all(servers.map((server) => server.close()));
    expect(problems).toEqual([]);
  },
});

export async function connect(page: Page, url: string, token = '') {
  await page.goto('/');
  await page.getByLabel('Address').fill(url);
  await page.getByLabel('Token').fill(token);
  await page.getByRole('button', { name: 'Connect' }).click();
}
export const rows = (page: Page) => page.locator('tbody tr');
export const details = (page: Page) => page.getByLabel('Event details');
export { expect };
