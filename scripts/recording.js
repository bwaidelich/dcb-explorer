// Records the demo of the built page for the README: npm run recording. Needs ffmpeg with libwebp.
import { chromium } from '@playwright/test';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { preview } from 'vite';

const TICK_MS = 50;

/** Every frame is a screenshot with the time it stays, so a slow machine gives the same recording. */
class Recording {
  frames = [];
  at = { x: 700, y: 420 };

  constructor(page, directory) {
    this.page = page;
    this.directory = directory;
  }

  /** Screenshots have no pointer, so the page gets one. As a popover it can be above dialogs. */
  async start() {
    await this.page.evaluate(() => {
      const pointer = document.createElement('div');
      pointer.id = 'pointer';
      pointer.popover = 'manual';
      pointer.setAttribute('aria-hidden', 'true');
      Object.assign(pointer.style, { inset: 'auto', margin: '0', padding: '0', border: '0', background: 'none', overflow: 'visible', pointerEvents: 'none' });
      pointer.innerHTML =
        '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2v20l5-4.6 3.4 7.6 3.6-1.6-3.4-7.4h7z" fill="#111" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>';
      document.body.append(pointer);
    });
  }

  async show(milliseconds) {
    await this.page.evaluate(({ x, y }) => {
      const pointer = document.getElementById('pointer');
      pointer.hidePopover();
      pointer.showPopover();
      Object.assign(pointer.style, { left: `${x - 2}px`, top: `${y - 2}px` });
    }, this.at);
    const file = join(this.directory, `${String(this.frames.length).padStart(4, '0')}.png`);
    await this.page.screenshot({ path: file });
    this.frames.push({ file, milliseconds });
  }

  async moveTo(target, { ticks = 10, place = 0.5 } = {}) {
    const box = await target.boundingBox();
    const from = this.at;
    const to = { x: box.x + box.width * place, y: box.y + box.height / 2 };
    for (let tick = 1; tick <= ticks; tick++) {
      const part = tick / ticks;
      const eased = part * part * (3 - 2 * part);
      this.at = { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
      await this.page.mouse.move(this.at.x, this.at.y);
      await this.show(TICK_MS);
    }
  }

  async click(target, options) {
    await this.moveTo(target, options);
    await this.show(250);
    await this.page.mouse.down();
    await this.page.mouse.up();
  }

  async type(text) {
    for (const part of text.match(/[^]{1,3}/g)) {
      await this.page.keyboard.type(part);
      await this.show(TICK_MS);
    }
  }

  async scroll(target) {
    for (;;) {
      const [before, distance] = await target.evaluate((element) => [scrollY, element.getBoundingClientRect().bottom + 24 - innerHeight]);
      if (distance <= 0) return;
      await this.page.evaluate((by) => scrollBy(0, by), Math.min(distance, 90));
      if ((await this.page.evaluate(() => scrollY)) === before) return;
      await this.show(TICK_MS);
    }
  }

  async save(file) {
    const list = this.frames.map(({ file, milliseconds }) => `file '${file}'\nduration ${milliseconds / 1000}`);
    // The last one again, because ffmpeg ignores its duration otherwise.
    await writeFile(join(this.directory, 'frames.txt'), [...list, `file '${this.frames.at(-1).file}'`].join('\n'));
    const encoding = ['-fps_mode', 'passthrough', '-c:v', 'libwebp_anim', '-quality', '70', '-compression_level', '6', '-loop', '0'];
    await promisify(execFile)('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', join(this.directory, 'frames.txt'), ...encoding, file]);
  }
}

async function tour(page, recording) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open the demo' }).click();
  await page.getByText('Live', { exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await recording.start();
  await recording.show(1500);

  const add = page.getByRole('button', { name: 'New widget' });
  await recording.scroll(add);
  await recording.click(add);
  await recording.show(600);
  await page.getByLabel('Projection').press('ControlOrMeta+a');
  await recording.type('projection Dropouts (tag courseId: CourseId): integer = 0 {\n  on StudentUn');
  await recording.show(600);
  await page.keyboard.press('Tab');
  await recording.show(300);
  await recording.type('=> increment 1\n}');
  await page.getByLabel('Preview').getByText('robotics').waitFor();
  await recording.show(900);
  await recording.click(page.getByRole('button', { name: 'Share' }));
  await recording.show(1200);
  await recording.click(page.getByRole('button', { name: 'Add widget' }));
  const widget = page.getByRole('article', { name: 'Dropouts' });
  await widget.waitFor();
  await recording.scroll(widget);
  await recording.show(900);

  await recording.moveTo(widget.getByRole('heading'), { place: 0.15 });
  await page.mouse.down();
  await recording.moveTo(page.getByRole('article', { name: 'Course Capacity' }), { ticks: 14 });
  await page.mouse.up();
  await recording.show(1200);

  await page.evaluate(() => scrollTo(0, 0));
  await recording.show(300);
  await recording.click(page.getByRole('link', { name: 'Events' }));
  await page.getByTestId('count').waitFor();
  await recording.show(900);
  await recording.click(page.getByRole('combobox', { name: 'Add filter' }));
  await recording.type('#rob');
  await recording.show(600);
  await recording.click(page.getByRole('option').first(), { place: 0.2 });
  await page.waitForLoadState('networkidle');
  await recording.show(900);
  await recording.click(page.getByRole('button', { name: 'StudentSubscribedToCourse', pressed: false }).nth(1));
  await recording.show(3000);
}

const server = await preview({ preview: { port: 4174, strictPort: true } });
const browser = await chromium.launch();
try {
  for (const colorScheme of ['light', 'dark']) {
    const page = await browser.newPage({
      baseURL: 'http://localhost:4174',
      viewport: { width: 1200, height: 800 },
      deviceScaleFactor: 1.5,
      colorScheme,
      locale: 'en-US',
      reducedMotion: 'reduce',
    });
    const directory = await mkdtemp(join(tmpdir(), 'dcb-explorer-'));
    const recording = new Recording(page, directory);
    await tour(page, recording);
    await recording.save(`docs/tour-${colorScheme}.webp`);
    await page.close();
    await rm(directory, { recursive: true });
  }
} finally {
  await browser.close();
  await server.close();
}
