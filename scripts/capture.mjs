/**
 * Records the README media from the production build.
 *
 *   npm run build && npm run capture
 *
 * Needs a Chromium-based browser and ffmpeg. The browser is taken from CHROME_PATH, then
 * from an installed Chrome, then from a Playwright-managed Chromium.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(new URL('..', import.meta.url).pathname);
const media = resolve(root, 'docs/media');
const tmp = resolve(tmpdir(), 'crossflow', 'capture');
const port = 4442;
const origin = `http://localhost:${port}/`;
const ffmpeg =
  process.env.FFMPEG_PATH ??
  (existsSync('/usr/local/bin/ffmpeg') ? '/usr/local/bin/ffmpeg' : 'ffmpeg');

const titleOf = (html) => /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';

async function launch() {
  const attempts = [
    process.env.CHROME_PATH && { executablePath: process.env.CHROME_PATH },
    existsSync('/usr/bin/google-chrome') && { executablePath: '/usr/bin/google-chrome' },
    { channel: 'chrome' },
    {},
  ].filter(Boolean);
  let lastError;
  for (const options of attempts) {
    try {
      return await chromium.launch({ ...options, args: ['--no-sandbox'] });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`No usable browser found. Set CHROME_PATH.\n${lastError}`);
}

/** The title of whatever answers on the port, or null if nothing does. */
async function servedTitle() {
  try {
    const response = await fetch(origin);
    return titleOf(await response.text());
  } catch {
    return null;
  }
}

function startPreview() {
  // Vite is started directly, not through npx, so that killing this process stops the server.
  return spawn(
    process.execPath,
    [
      resolve(root, 'node_modules/vite/bin/vite.js'),
      'preview',
      '--port',
      String(port),
      '--strictPort',
    ],
    { cwd: root, stdio: 'ignore' },
  );
}

async function waitForServer(expected) {
  for (let i = 0; i < 50; i++) {
    const served = await servedTitle();
    if (served !== null) {
      // A different project on this port would otherwise end up in the pictures.
      if (served !== expected) {
        throw new Error(`Port ${port} serves "${served}", not "${expected}".`);
      }
      return;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('The preview server did not start.');
}

function frameDir(name) {
  const dir = resolve(tmp, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** ffmpeg wants every frame the same size, so the area is fixed once. */
async function clipOf(locator) {
  const box = await locator.boundingBox();
  return {
    x: Math.floor(box.x),
    y: Math.floor(box.y),
    width: Math.ceil(box.width),
    height: Math.ceil(box.height),
  };
}

function toGif(dir, output, { fps, width, colours }) {
  const filter =
    `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];` +
    `[a]palettegen=max_colors=${colours}:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
  const result = spawnSync(
    ffmpeg,
    [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      resolve(dir, '%04d.png'),
      '-vf',
      filter,
      '-loop',
      '0',
      output,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  if (result.status !== 0) throw new Error(`ffmpeg failed:\n${result.stderr}`);
  return `${(statSync(output).size / 1e6).toFixed(2)} MB`;
}

if (!existsSync(resolve(root, 'dist/index.html'))) {
  throw new Error('dist/ is missing. Run "npm run build" first.');
}
const expectedTitle = titleOf(readFileSync(resolve(root, 'dist/index.html'), 'utf8'));
const already = await servedTitle();
if (already !== null) {
  // Whatever is there was not started by this script. It is left alone, and nothing is recorded.
  throw new Error(
    `Port ${port} is already in use (it serves "${already}"). Stop that server and try again.`,
  );
}

const server = startPreview();
let browser;
try {
  await waitForServer(expectedTitle);
  browser = await launch();
  mkdirSync(media, { recursive: true });

  const settle = (page) =>
    page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
  const open = async (context, query = '') => {
    const page = await context.newPage();
    await page.goto(origin + query);
    await page.evaluate(() => document.fonts.ready);
    if ((await page.title()) !== expectedTitle) throw new Error('Wrong page on the port.');
    return page;
  };
  /**
   * With reduced motion the page opens on the finished rush. Space replays it from the
   * start, and the first "." pauses it; every further "." is one simulated second.
   */
  const rewind = async (page) => {
    await page.keyboard.press(' ');
    await page.keyboard.press('.');
    await settle(page);
    const clock = await page.locator('#clock b').first().textContent();
    if (!/^0:0\d$/.test(clock)) throw new Error(`Could not restart the rush (clock at ${clock}).`);
  };
  const advance = async (page, seconds) => {
    for (let i = 0; i < seconds; i++) await page.keyboard.press('.');
    await settle(page);
  };

  // Hero: the default rush, two simulated seconds per frame. The viewport is narrow enough
  // to fold the settings away and wide enough to keep the three junctions side by side.
  {
    const context = await browser.newContext({
      viewport: { width: 940, height: 1200 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await open(context, '?car=24');
    await rewind(page);
    await advance(page, 40);
    const dir = frameDir('hero');
    const clip = await clipOf(page.locator('#lanes'));
    let frame = 0;
    const shoot = async () => {
      const path = resolve(dir, `${String(frame++).padStart(4, '0')}.png`);
      await page.screenshot({ path, clip });
    };
    for (let i = 0; i < 130; i++) {
      await advance(page, 2);
      await shoot();
    }
    for (let i = 0; i < 12; i++) await shoot();
    const size = toGif(dir, resolve(media, 'hero.gif'), { fps: 10, width: 860, colours: 64 });
    console.log(`hero.gif: ${frame} frames, ${size}`);
    await context.close();
  }

  // The demand curves filling in as the worker reports back.
  {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    const page = await open(context);
    const dir = frameDir('curves');
    const grid = page.locator('.curve-grid');
    // Scrolling the panel into view is what starts the runs.
    await page.locator('#curve-key').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const clip = await clipOf(grid);
    clip.height = Math.min(clip.height, 520);
    let frame = 0;
    const shoot = async () => {
      const path = resolve(dir, `${String(frame++).padStart(4, '0')}.png`);
      await page.screenshot({ path, clip });
    };
    for (let i = 0; i < 900; i++) {
      await shoot();
      const done = await page.evaluate(
        () =>
          document.getElementById('demand-summary').textContent.length > 0 &&
          document.getElementById('balance-summary').textContent.length > 0,
      );
      if (done) break;
      await page.waitForTimeout(120);
    }
    for (let i = 0; i < 30; i++) await shoot();
    const size = toGif(dir, resolve(media, 'curves.gif'), { fps: 10, width: 1000, colours: 48 });
    console.log(`curves.gif: ${frame} frames, ${size}`);
    await context.close();
  }

  // Stills: the default rush four minutes in, light; one driver followed on a busy main
  // road, dark.
  {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await open(context);
    await rewind(page);
    await advance(page, 240);
    await page.waitForTimeout(300);
    await page.locator('#stage').screenshot({ path: resolve(media, 'run-light.png') });
    await context.close();
    console.log('run-light.png');
  }
  {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    const page = await open(context, '?n=80&e=520&s=80&w=520&split=0.7&ped=1&car=30');
    await rewind(page);
    await advance(page, 200);
    await page.waitForTimeout(300);
    await page.locator('#stage').screenshot({ path: resolve(media, 'follow-dark.png') });
    await context.close();
    console.log('follow-dark.png');
  }

  // Social preview: the SVG is rendered inside the app's page, which has the fonts loaded.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 640 } });
    const page = await open(context);
    const svg = readFileSync(resolve(media, 'social-preview.svg'), 'utf8');
    await page.evaluate((markup) => {
      document.body.innerHTML = markup;
      document.body.style.margin = '0';
      document.body.style.overflow = 'hidden';
    }, svg);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(media, 'social-preview.png') });
    await page.screenshot({ path: resolve(root, 'public/social-preview.png') });
    await context.close();
    console.log('social-preview.png');
  }
} finally {
  await browser?.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
