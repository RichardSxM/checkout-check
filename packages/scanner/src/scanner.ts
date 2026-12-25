import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type LaunchOptions, type Page } from 'playwright-core';
import { axeCheck, keyboardCheck, missingStatus, reflowCheck } from './checks.ts';
import { resolvePath } from './journey.ts';
import { installHelpers } from './page-helpers.ts';
import { assertSafeClick, blockPaymentPages } from './safety.ts';
import type { Journey, ScanResult, Step } from './types.ts';

const settle = async (page: Page) => {
  // One hanging image or tracker must not stop the scan, so waiting for "load" is limited.
  await page.waitForLoadState('load', { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(700); // be gentle with the shop, and let late scripts render
};

async function runStep(page: Page, step: Step, journey: Journey, outDir: string, result: ScanResult): Promise<void> {
  switch (step.action) {
    case 'goto': {
      const response = await page.goto(resolvePath(journey.baseUrl, step.path), { waitUntil: 'domcontentloaded' });
      if (response && !response.ok()) throw new Error(`${step.path} answered with HTTP ${response.status()}`);
      return settle(page);
    }
    case 'click': {
      const target = page.locator(step.selector);
      await target.waitFor({ state: 'visible' });
      await assertSafeClick(target, step.notFinal);
      if (!step.expectStatus) {
        await target.click();
        return settle(page);
      }
      const element = await target.evaluate((el) => {
        window.__cc.watchStatus();
        return window.__cc.describe(el);
      });
      const before = page.url();
      await target.click();
      await page.waitForTimeout(1500);
      if (page.url() === before && !(await page.evaluate(() => window.__cc.statusSeen()))) {
        result.findings.push(...missingStatus(`Na klik op ${step.selector}`, element));
      }
      return settle(page);
    }
    case 'fill':
      return page.locator(step.selector).fill(step.value);
    case 'select':
      await page.locator(step.selector).selectOption(step.value);
      return;
    case 'press':
      await page.keyboard.press(step.key);
      return page.waitForTimeout(200);
    case 'waitFor':
      return page.locator(step.selector).waitFor({ state: 'visible' });
    case 'checkpoint': {
      const screenshot = `stap-${result.checkpoints.length + 1}.jpg`;
      await page.screenshot({ path: join(outDir, screenshot), type: 'jpeg', quality: 70 });
      result.findings.push(...(await axeCheck(page, step.name)));
      const keyboard = await keyboardCheck(page, step.name);
      result.findings.push(...keyboard.findings, ...(await reflowCheck(page, step.name)));
      result.checkpoints.push({
        name: step.name,
        url: page.url(),
        title: await page.title(),
        screenshot,
        tabStops: keyboard.tabStops,
        tabLimitReached: keyboard.limitReached,
      });
    }
  }
}

/** The default uses the installed Chrome, so there is no separate browser download. The scan server passes its own. */
const INSTALLED_CHROME: LaunchOptions = { channel: 'chrome' };

export async function scan(
  journey: Journey,
  outDir: string,
  log: (line: string) => void = () => {},
  launch: LaunchOptions = INSTALLED_CHROME,
): Promise<ScanResult> {
  await mkdir(outDir, { recursive: true });
  const result: ScanResult = {
    journey: journey.name,
    baseUrl: journey.baseUrl,
    startedAt: new Date().toISOString(),
    completed: false,
    checkpoints: [],
    findings: [],
  };
  const browser = await chromium.launch(launch);
  try {
    const context = await browser.newContext({
      locale: 'nl-NL',
      viewport: { width: 1280, height: 900 },
      reducedMotion: 'reduce',
    });
    await context.addInitScript(installHelpers);
    await blockPaymentPages(context);
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    for (const [i, step] of journey.steps.entries()) {
      log(
        `${i + 1}/${journey.steps.length} ${step.action} ${'name' in step ? step.name : 'selector' in step ? step.selector : 'path' in step ? step.path : ''}`,
      );
      try {
        await runStep(page, step, journey, outDir, result);
      } catch (error) {
        const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
        result.error = `Stap ${i + 1} (${step.action}): ${message}`;
        return result;
      }
    }
    result.completed = true;
    return result;
  } finally {
    await browser.close();
  }
}
