import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { guardedLaunch } from '../src/browser.ts';

interface Process {
  pid: string;
  parent: string;
  command: string;
  status: string;
}

async function processes(): Promise<Process[]> {
  const pids = (await readdir('/proc')).filter((name) => /^\d+$/.test(name));
  const found = await Promise.all(
    pids.map(async (pid) => {
      try {
        const [command, status] = await Promise.all([
          readFile(`/proc/${pid}/cmdline`, 'utf8'),
          readFile(`/proc/${pid}/status`, 'utf8'),
        ]);
        return {
          pid,
          parent: /^PPid:\s+(\d+)/m.exec(status)?.[1] ?? '0',
          command: command.replaceAll('\0', ' '),
          status,
        };
      } catch {
        return undefined;
      } // it stopped while we were looking
    }),
  );
  return found.filter((p) => p !== undefined);
}

// Only Linux shows this in /proc. The scan server runs Linux too.
test('the browser that opens unknown pages really runs in its sandbox', {
  skip: process.platform !== 'linux' && 'needs Linux',
}, async () => {
  const mark = `--checkout-check-test=${randomUUID()}`;
  const launch = guardedLaunch('http://127.0.0.1:9'); // about:blank needs no network
  const browser = await chromium.launch({ channel: 'chrome', ...launch, args: [...(launch.args ?? []), mark] });
  try {
    const page = await browser.newPage();
    await page.goto('about:blank');
    const all = await processes();
    const byPid = new Map(all.map((p) => [p.pid, p]));
    const isOurs = (p: Process | undefined): boolean =>
      !!p && (p.command.includes(mark) || isOurs(byPid.get(p.parent)));
    const renderers = all.filter((p) => p.command.includes('--type=renderer') && isOurs(p));
    assert.ok(renderers.length > 0, 'found the process that draws the page');
    for (const p of renderers) {
      assert.ok(!p.command.includes('--no-sandbox'), 'started without --no-sandbox');
      assert.match(p.status, /^Seccomp:\s+2$/m, 'system calls are filtered');
      assert.match(p.status, /^NSpid:\s+\d+\s+\d+/m, 'has its own process namespace');
    }
  } finally {
    await browser.close();
  }
});
