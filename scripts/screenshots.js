// Takes the pictures of the README from the demo of the built page: npm run screenshots
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const WIDGET = `projection Capacity (tag courseId: CourseId): integer = 0 {
  on CourseDefined => set event.data.capacity
  on CourseCapacityChanged => set event.data.capacity
}
projection Taken (tag courseId: CourseId): integer = 0 {
  on StudentSubscribedToCourse => increment 1
  on StudentUnsubscribedFromCourse => decrement 1
}
derived projection FreeSeats (tag courseId: CourseId): integer {
  Capacity(courseId) - Taken(courseId)
}`;

const server = await preview({ preview: { port: 4174, strictPort: true } });
const browser = await chromium.launch();
try {
  for (const colorScheme of ['light', 'dark']) {
    const page = await browser.newPage({
      baseURL: 'http://localhost:4174',
      viewport: { width: 1280, height: 990 },
      deviceScaleFactor: 2,
      colorScheme,
      locale: 'en-US',
      reducedMotion: 'reduce',
    });
    const take = async (name, part = page) => {
      await page.evaluate(() => document.fonts.ready);
      await part.screenshot({ path: `docs/${name}-${colorScheme}.png` });
    };
    await page.goto('/');
    await page.getByRole('button', { name: 'Open the demo' }).click();
    await page.getByText('Live', { exact: true }).waitFor();
    await take('dashboard');

    await page.getByRole('button', { name: 'New widget' }).click();
    await page.getByLabel('Projection').fill(WIDGET);
    await page.getByLabel('Preview').getByText('robotics').waitFor();
    await take('widget', page.getByRole('dialog'));
    await page.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('link', { name: 'Events' }).click();
    await page.getByRole('button', { name: 'StudentSubscribedToCourse', pressed: false }).nth(1).click();
    await take('events');
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
