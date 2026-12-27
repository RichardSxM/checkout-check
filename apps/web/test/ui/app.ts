import { type ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { type Browser, type BrowserContext, type BrowserContextOptions, chromium, type Page } from 'playwright-core';

const WEB = fileURLToPath(new URL('../../', import.meta.url));

/** A closed port on this computer. It wins over `apps/web/.env`, so these tests never reach the real database. */
const NO_DATABASE = 'postgresql://niemand:niets@127.0.0.1:1/geen';

export interface App {
  url: string;
  stop: () => Promise<void>;
}

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer().once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => (address && typeof address === 'object' ? done(address.port) : fail(new Error('No port'))));
    });
  });
}

async function start(args: (port: number) => string[]): Promise<App> {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const child: ChildProcess = spawn(process.execPath, args(port), {
    cwd: WEB,
    env: { ...process.env, DATABASE_URL: NO_DATABASE, PORT: String(port), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const keep = (part: Buffer) => {
    output = (output + part).slice(-4000);
  };
  child.stdout?.on('data', keep);
  child.stderr?.on('data', keep);
  const stop = () =>
    new Promise<void>((done) => {
      if (child.exitCode !== null || child.signalCode !== null) return done();
      child.once('exit', () => done());
      child.kill();
      setTimeout(() => child.kill('SIGKILL'), 3_000).unref();
    });
  for (const end = Date.now() + 60_000; Date.now() < end; ) {
    if (child.exitCode !== null) break;
    if (
      await fetch(url).then(
        () => true,
        () => false,
      )
    )
      return { url, stop };
    await new Promise((done) => setTimeout(done, 150));
  }
  await stop();
  throw new Error(`The app did not start:\n${output}`);
}

export const BUILT = fileURLToPath(new URL('../../.output/server/index.mjs', import.meta.url));
export const startBuilt = () => start(() => [BUILT]);
export const startDevelopment = () =>
  start((port) => ['node_modules/vite/bin/vite.js', 'dev', '--host', '127.0.0.1', '--port', `${port}`, '--strictPort']);

export const launch = (): Promise<Browser> => chromium.launch({ channel: 'chrome' });

const contexts = new Map<string, Promise<BrowserContext>>();

/**
 * Opens a page and waits until it reacts. Pages with the same options share a cache, because the development server
 * sends over 200 files per page.
 */
export async function open(browser: Browser, url: string, options: BrowserContextOptions = {}): Promise<Page> {
  const key = JSON.stringify(options);
  const context =
    contexts.get(key) ?? browser.newContext({ locale: 'nl-NL', viewport: { width: 1280, height: 900 }, ...options });
  contexts.set(key, context);
  const page = await (await context).newPage();
  page.setDefaultTimeout(30_000);
  await page.goto(url);
  if (options.javaScriptEnabled !== false) await ready(page);
  return page;
}

export const ready = (page: Page) => page.waitForSelector('html[data-ready]', { state: 'attached' });

/** What has focus now, by its name and role as far as the page itself says them. */
export const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    const clone = el?.cloneNode(true) as Element | undefined;
    for (const hidden of clone?.querySelectorAll('[aria-hidden="true"], .invisible') ?? []) hidden.remove();
    return { tag: el?.tagName.toLowerCase(), id: el?.id, role: el?.getAttribute('role'), text: clone?.textContent };
  });
