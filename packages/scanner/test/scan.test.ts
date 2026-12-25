import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { axeCheck } from '../src/checks.ts';
import { demoJourney, startDemoShop } from '../src/demo-shop.ts';
import { parseJourney } from '../src/journey.ts';
import { renderReport } from '../src/report.ts';
import { scan } from '../src/scanner.ts';

let shop: Awaited<ReturnType<typeof startDemoShop>>;
let dir: string;
before(async () => {
  shop = await startDemoShop();
  dir = await mkdtemp(join(tmpdir(), 'checkout-check-'));
});
after(async () => {
  await shop.close();
  await rm(dir, { recursive: true, force: true });
});

// Each scan has its own browser and output folder, so they can run side by side.
describe('scans', { concurrency: 5 }, () => {
  test('finds every planted mistake, and the report itself is accessible', async () => {
    const result = await scan(parseJourney(demoJourney(shop.url, 'bad')), join(dir, 'bad'));
    assert.equal(result.error, undefined);
    const rules = new Set(result.findings.map((f) => f.rule));
    for (const rule of [
      'image-alt',
      'button-name',
      'label-content-name-mismatch',
      'color-contrast',
      'label',
      'keyboard-unreachable',
      'focus-not-visible',
      'focus-on-hidden',
      'status-not-announced',
      'reflow',
    ]) {
      assert.ok(rules.has(rule), `missing ${rule}; found ${[...rules].join(', ')}`);
    }
    const focus = result.findings
      .filter((f) => f.rule === 'focus-not-visible')
      .flatMap((f) => f.elements.map((e) => e.selector));
    assert.deepEqual(focus, ['#add']);

    const file = join(dir, 'bad', 'report.html');
    await writeFile(file, renderReport(result));
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      const page = await (await browser.newContext()).newPage();
      await page.goto(pathToFileURL(file).href);
      const own = (await axeCheck(page, 'report')).filter((f) => f.certainty === 'detected');
      assert.deepEqual(
        own.map((f) => f.rule),
        [],
      );
    } finally {
      await browser.close();
    }
  });

  test('reports nothing on the correct shop', async () => {
    const result = await scan(parseJourney(demoJourney(shop.url, 'good')), join(dir, 'good'));
    assert.equal(result.error, undefined);
    assert.deepEqual(
      result.findings.map((f) => `${f.rule} ${f.elements[0]?.selector}`),
      [],
    );
  });

  test('finishes when a resource on the page never loads', async () => {
    const steps = [
      { action: 'goto', path: '/good/slow' },
      { action: 'checkpoint', name: 'Trage pagina' },
    ];
    const result = await scan(
      parseJourney({ name: 'Slow', baseUrl: shop.url, permission: 'own-site', steps }),
      join(dir, 'slow'),
    );
    assert.equal(result.error, undefined);
    assert.equal(result.checkpoints[0]?.tabLimitReached, false);
  });

  test('checks the whole page after a cookie bar at the end is dismissed', async () => {
    const steps = [
      { action: 'goto', path: '/good/consent' },
      { action: 'click', selector: '#reject' },
      { action: 'checkpoint', name: 'Na cookies' },
    ];
    const result = await scan(
      parseJourney({ name: 'Consent', baseUrl: shop.url, permission: 'own-site', steps }),
      join(dir, 'consent'),
    );
    assert.equal(result.error, undefined);
    assert.equal(result.checkpoints[0]?.tabStops, 2);
  });

  test('stops before placing an order and says the scan is incomplete', async () => {
    const journey = demoJourney(shop.url, 'good');
    journey.steps.push({ action: 'click', selector: '#pay' });
    const result = await scan(parseJourney(journey), join(dir, 'stop'));
    assert.equal(result.completed, false);
    assert.match(result.error ?? '', /Refused to click/);
  });
});
