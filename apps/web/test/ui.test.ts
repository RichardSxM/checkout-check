import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, type TestContext, test } from 'node:test';
import { axeCheck } from '@checkout-check/scanner/checks.ts';
import { parseJourney } from '@checkout-check/scanner/journey.ts';
import { scan } from '@checkout-check/scanner/scanner.ts';
import type { Browser, Page } from 'playwright-core';
import { type App, BUILT, focused, launch, open, ready, startBuilt, startDevelopment } from './ui/app.ts';

// All browser tests of the app are in this one file, because several development servers would share one Vite cache.
// They run one after the other: on a small computer, running them at once takes longer and gives false alarms.
let app: App;
let browser: Browser;
before(async () => {
  [app, browser] = await Promise.all([startDevelopment(), launch()]);
  // The first time Vite finds a package it reloads the page. Do that now, and not halfway through a test.
  for (const path of ['/voorbeelden', '/voorbeelden/tweede', '/voorbeelden/fout', '/voorbeelden']) {
    const page = await open(browser, app.url + path);
    await page.waitForLoadState('networkidle');
  }
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

/** Opens a page for one test. It closes with the test, because open pages slow down all the others. */
async function visit(t: TestContext, path = '/voorbeelden', options = {}) {
  const page = await open(browser, app.url + path, options);
  t.after(() => page.close());
  return page;
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const press = async (page: Page, name: string, key = 'Enter') => {
  await button(page, name).focus();
  await page.keyboard.press(key);
};
const focusedText = async (page: Page) => (await focused(page)).text;
const waitForFocus = (page: Page, selector: string) =>
  page.waitForFunction((wanted) => document.activeElement?.matches(wanted), selector);

/** The parts a person can press or type in. For a choice, its label counts too. */
const CONTROLS = 'a[href], button, select, textarea, input, section[tabindex="0"]';

/** Puts the whole page in its fullest state: mistakes in the form and a message at the top. */
async function fill(page: Page) {
  await page.locator('#versturen').click();
  await page.locator('form section').waitFor();
  await page.locator('#toon-gelukt').click();
  await page.locator('[role="status"] p').waitFor();
}

const fontLoads = (page: Page) =>
  page.evaluate(async () => (await document.fonts.load('16px "Atkinson Hyperlegible Next Variable"')).length > 0);

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

describe('the page frame', () => {
  test('every page has its own title, one h1, one main and the skip link first', async (t) => {
    for (const [path, status, title, heading] of [
      ['/', 200, 'Begin', 'checkout-check'],
      ['/voorbeelden', 200, 'Voorbeelden', 'Voorbeelden'],
      ['/voorbeelden/tweede', 200, 'Tweede voorbeeld', 'Tweede voorbeeld'],
      ['/voorbeelden/fout', 500, 'Er ging iets mis', 'Er ging iets mis'],
      ['/voorbeelden/fout?bij=tekenen', 200, 'Er ging iets mis', 'Er ging iets mis'],
      ['/bestaat-niet', 404, 'Pagina niet gevonden', 'Pagina niet gevonden'],
      ['/voorbeelden/bestaat-niet', 404, 'Pagina niet gevonden', 'Pagina niet gevonden'],
    ] as const) {
      assert.equal((await fetch(app.url + path)).status, status, path);
      const page = await visit(t, path);
      await page.waitForFunction((text) => document.querySelector('main h1')?.textContent === text, heading);
      assert.equal(await page.title(), `${title} · checkout-check`, path);
      assert.equal(await page.locator('head title').count(), 1, path);
      assert.equal(await page.locator('h1').count(), 1, path);
      assert.equal(await page.locator('main').count(), 1, path);
      assert.equal(await page.locator('header').count(), 1, path);
      assert.equal(await page.locator('html').getAttribute('lang'), 'nl', path);
      assert.ok(!(await page.locator('body').innerText()).includes('Expected:'), `${path} shows technical details`);
      await page.keyboard.press('Tab');
      assert.equal(await focusedText(page), 'Naar de inhoud', path);
      await page.keyboard.press('Enter');
      await waitForFocus(page, 'main');
    }
  });

  test('only asks its own server for things', async (t) => {
    const page = await visit(t, '/');
    const hosts = new Set<string>();
    page.on('request', (request) => hosts.add(new URL(request.url()).host));
    await page.goto(`${app.url}/voorbeelden`);
    await page.waitForLoadState('networkidle');
    assert.ok(await fontLoads(page));
    assert.deepEqual([...hosts].filter(Boolean), [new URL(app.url).host]);
  });

  test('the menu folds on a narrow screen and Escape gives focus back', async (t) => {
    const page = await visit(t, '/voorbeelden', { viewport: { width: 320, height: 800 } });
    const menu = page.getByRole('navigation', { name: 'Hoofdmenu' });
    const toggle = button(page, 'Menu');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await menu.isVisible(), false);
    await press(page, 'Menu');
    await menu.waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.deepEqual(await axeCheck(page, 'menu'), []);
    await page.keyboard.press('Tab');
    assert.equal(await focusedText(page), 'Onderdelen');
    await page.keyboard.press('Escape');
    await waitForFocus(page, '#menuknop');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await menu.isVisible(), false);

    // Escape in the page itself is not about the menu.
    await press(page, 'Menu');
    await page.locator('#winkelnaam').focus();
    await page.keyboard.press('Escape');
    assert.equal((await focused(page)).id, 'winkelnaam');
    assert.equal(await menu.isVisible(), true);
    // The page you are on: nothing opens, but the menu closes and focus doesn't get lost in it.
    await menu.getByRole('link', { name: 'Onderdelen' }).focus();
    await page.keyboard.press('Enter');
    await waitForFocus(page, 'h1');
    assert.equal(await menu.isVisible(), false);
  });

  test('menu items and breadcrumbs can have an address with a part that changes', async (t) => {
    const page = await visit(t);
    await page.locator('#menu').getByRole('link', { name: 'Theewinkel' }).click();
    await waitForFocus(page, 'h1');
    assert.equal(new URL(page.url()).pathname, '/voorbeelden/winkel/theewinkel');
    assert.deepEqual(await page.locator('#menu [aria-current="page"]').allTextContents(), ['Theewinkel']);
    await page.getByRole('navigation', { name: 'Kruimelpad' }).getByRole('link', { name: 'Fietsenzaak' }).click();
    await page.getByText('Dit is de pagina van fietsenzaak.').waitFor();
    assert.deepEqual(await page.locator('#menu [aria-current="page"]').allTextContents(), ['Onderdelen']);
  });

  test('moving to another page puts focus on its h1 and marks the menu item', async (t) => {
    const page = await visit(t);
    const current = () => page.locator('#menu [aria-current="page"]').allTextContents();
    assert.equal((await focused(page)).tag, 'body', 'the first load leaves focus alone');
    assert.deepEqual(await current(), ['Onderdelen']);
    for (const [link, path, heading] of [
      ['Tweede pagina', '/voorbeelden/tweede', 'Tweede voorbeeld'],
      ['Onderdelen', '/voorbeelden', 'Voorbeelden'],
    ] as const) {
      await page.locator('#menu').getByRole('link', { name: link }).focus();
      await page.keyboard.press('Enter');
      await waitForFocus(page, 'h1');
      assert.equal(await focusedText(page), heading);
      assert.equal(new URL(page.url()).pathname, path);
      assert.deepEqual(await current(), [link]);
    }
    // A line, and not only a colour.
    const line = (name: string) =>
      page
        .locator('#menu')
        .getByRole('link', { name })
        .evaluate((el) => getComputedStyle(el).borderBottomColor);
    assert.notEqual(await line('Onderdelen'), await line('Tweede pagina'));
  });

  test('a page that fails after a move shows the error page with focus on its h1', async (t) => {
    const page = await visit(t);
    for (const search of ['', '?bij=tekenen']) {
      await page.goto(`${app.url}/voorbeelden`);
      await ready(page);
      await page.evaluate((to) => {
        history.pushState({}, '', to);
      }, `/voorbeelden/fout${search}`);
      await page.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Er ging iets mis');
      await waitForFocus(page, 'h1');
      await page.waitForFunction(() => document.title === 'Er ging iets mis · checkout-check');
      await press(page, 'Probeer opnieuw');
      await waitForFocus(page, 'h1');
      await page.getByRole('link', { name: 'naar het begin' }).click();
      await page.waitForFunction(() => document.title === 'Begin · checkout-check');
    }
  });
});

describe('the components', () => {
  test('Tab reaches every control, and each shows a clear ring', async (t) => {
    const page = await visit(t);
    const seen: string[] = [];
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      await page.waitForTimeout(20);
      const stop = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const choice = el.matches('[type="radio"], [type="checkbox"]');
        const seenPart = choice ? el.closest('label')?.querySelector('span.border') : el;
        const style = seenPart && getComputedStyle(seenPart);
        return {
          name: el.id || el.textContent || el.tagName,
          ring: style && `${style.outlineStyle} ${style.outlineWidth} ${style.outlineOffset} ${style.outlineColor}`,
        };
      });
      if (!stop) break;
      seen.push(stop.name);
      assert.equal(stop.ring, 'solid 3px 2px rgb(20, 83, 45)', stop.name);
    }
    for (const id of ['winkelnaam', 'notitie', 'platform', 'toestemming', 'akkoord', 'versturen', 'open-verwijderen']) {
      assert.ok(seen.includes(id), `Tab never reached ${id}`);
    }
  });

  test('each control says its name, role and state', async (t) => {
    const page = await visit(t);
    const main = page.locator('main');
    const required = async (role: 'textbox' | 'combobox' | 'radiogroup' | 'checkbox', name: string) =>
      main.getByRole(role, { name, exact: true }).getAttribute('aria-required');
    assert.equal(await required('textbox', 'Naam van de winkel'), 'true');
    assert.equal(await required('textbox', 'Notitie (niet verplicht)'), null);
    assert.equal(await required('combobox', 'Platform'), 'true');
    assert.equal(await required('radiogroup', 'Wie gaf toestemming?'), 'true');
    assert.equal(await required('checkbox', 'Ik mag deze winkel testen'), 'true');

    const agree = main.getByRole('checkbox', { name: 'Ik mag deze winkel testen' });
    await agree.focus();
    await page.keyboard.press('Space');
    assert.equal(await agree.isChecked(), true);
    await main.getByRole('radio', { name: 'Het is onze eigen winkel' }).focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await main.getByRole('radio', { name: 'De klant, op papier' }).isChecked(), true);

    const progress = main.getByRole('progressbar', { name: 'Scan van Theewinkel' });
    assert.equal(await progress.getAttribute('aria-valuenow'), '40');
    assert.equal(
      await main.getByRole('progressbar', { name: 'Scan van Fietsenzaak' }).getAttribute('aria-valuenow'),
      null,
    );
    assert.equal(await button(page, 'Bezig').getAttribute('aria-disabled'), 'true');
    await main.getByRole('region', { name: 'Winkels en hun laatste scan' }).waitFor();
    await main.getByRole('table', { name: 'Winkels en hun laatste scan' }).waitFor();
    assert.equal(await main.getByRole('columnheader').count(), 4);
    assert.equal(await main.getByRole('rowheader', { name: 'Theewinkel' }).count(), 1);
    assert.deepEqual(await main.locator('ul').filter({ hasText: 'Wacht' }).getByRole('listitem').allTextContents(), [
      'Wacht',
      'Bezig',
      'Afgerond',
      'Niet afgerond',
      'Mislukt',
      'Gestopt',
    ]);

    await page.goto(`${app.url}/voorbeelden/tweede`);
    const trail = page.getByRole('navigation', { name: 'Kruimelpad' });
    assert.deepEqual(await trail.getByRole('link').allTextContents(), ['Voorbeelden']);
    assert.deepEqual(await trail.locator('[aria-current="page"]').allTextContents(), ['Tweede voorbeeld']);
  });

  test('a form with mistakes puts focus on the list, twice, and keeps what was typed', async (t) => {
    const page = await visit(t);
    await page.locator('#winkelnaam').fill('Mijn theewinkel');
    await page.getByRole('radio', { name: 'De klant, op papier' }).focus();
    await page.keyboard.press('Space');
    const width = () => page.locator('#versturen').evaluate((el) => el.getBoundingClientRect().width);
    const before = await width();
    for (const attempt of [1, 2]) {
      await page.locator('#versturen').focus();
      await page.keyboard.press('Enter');
      // Read in one go, because it is only busy for a moment.
      const busy = await page.waitForFunction(() => {
        const send = document.querySelector('#versturen[data-pending]');
        return send && { hasFocus: send === document.activeElement, width: send.getBoundingClientRect().width };
      });
      assert.deepEqual(await busy.jsonValue(), { hasFocus: true, width: before }, `attempt ${attempt}`);
      await waitForFocus(page, 'form section');
      assert.match((await focusedText(page)) ?? '', /^Er ging iets mis/);
    }
    for (const [link, id] of [
      ['Vul een adres in dat begint met https://', 'winkeladres'],
      ['Kies een platform', 'platform'],
      ['Bevestig dat je de winkel mag testen', 'akkoord'],
    ] as const) {
      await page.getByRole('link', { name: link }).focus();
      await page.keyboard.press('Enter');
      await waitForFocus(page, `#${id}`);
      const field = page.locator(`#${id}`);
      assert.equal(await field.getAttribute('aria-invalid'), 'true', id);
      const said = await field.evaluate((el) =>
        (el.getAttribute('aria-describedby') ?? '')
          .split(' ')
          .map((part) => document.getElementById(part)?.textContent)
          .join(' '),
      );
      assert.ok(said.includes(link), `${id} is described as "${said}"`);
    }
    // A group: the chosen option, and else the first.
    await page.getByRole('link', { name: 'Kies wie toestemming gaf' }).focus();
    await page.keyboard.press('Enter');
    await waitForFocus(page, 'input[value="klant"]');
    assert.equal(await page.locator('#winkelnaam').inputValue(), 'Mijn theewinkel');
    assert.equal(new URL(page.url()).search + new URL(page.url()).hash, '');
  });

  test('a link to a group without a choice goes to its first option', async (t) => {
    const page = await visit(t);
    await press(page, 'Winkel bewaren');
    await waitForFocus(page, 'form section');
    await page.getByRole('link', { name: 'Kies wie toestemming gaf' }).focus();
    await page.keyboard.press('Enter');
    await waitForFocus(page, 'input[value="eigen"]');
  });

  test('before React runs, the button can not send the form', async (t) => {
    const page = await visit(t, '/voorbeelden', { javaScriptEnabled: false });
    assert.equal(await page.locator('#versturen').getAttribute('type'), 'button');
    assert.equal(await page.locator('form').first().getAttribute('method'), 'post');
  });

  test('what someone fills in before React runs stays', async (t) => {
    const page = await browser.newPage();
    t.after(() => page.close());
    let release = () => {};
    const released = new Promise<void>((done) => {
      release = done;
    });
    await page.route('**', async (route) => {
      if (route.request().resourceType() === 'script') await released;
      await route.continue();
    });
    const problems: string[] = [];
    page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
    await page.goto(`${app.url}/voorbeelden`, { waitUntil: 'commit' });
    await page.locator('#notitie').fill('Eerst bellen');
    await page.locator('#platform').selectOption('woo');
    await page.getByText('De klant, op papier').click();
    await page.getByText('Ik mag deze winkel testen').click();
    await page.getByText('Stuur een bericht als de scan klaar is').click();
    // Last, so the cursor is still here when React takes over.
    await page.locator('#winkelnaam').fill('Mijn theewinkel');
    assert.equal(await page.locator('html[data-ready]').count(), 0, 'React must not run yet');
    release();
    await ready(page);
    assert.equal(await page.locator('#winkelnaam').inputValue(), 'Mijn theewinkel');
    assert.equal(await page.locator('#notitie').inputValue(), 'Eerst bellen');
    assert.equal(await page.locator('#platform').inputValue(), 'woo');
    assert.equal(await page.locator('input[value="klant"]').isChecked(), true);
    assert.equal(await page.locator('#akkoord').isChecked(), true);
    assert.equal(await page.locator('#bericht').isChecked(), false);
    assert.deepEqual(problems, []);
    // The person just types on.
    await page.keyboard.type('!');
    assert.equal(await page.locator('#winkelnaam').inputValue(), 'Mijn theewinkel!');
  });

  test('a mistake without a field is text, and a field shows only its first mistake', async (t) => {
    const page = await visit(t);
    await press(page, 'Winkel bewaren');
    await waitForFocus(page, 'form section');
    const items = page.locator('form section li');
    assert.equal(await items.count(), 5);
    assert.equal(await items.first().textContent(), 'Je kunt nu geen winkel toevoegen. Verwijder er eerst een.');
    assert.equal(await items.first().getByRole('link').count(), 0);
    assert.equal(await page.getByText('Dit adres is te kort').count(), 0);
  });

  test('a form that can not be sent says so, until it works', async (t) => {
    const page = await visit(t);
    await page.locator('#rapportnaam').fill('Mijn rapport');
    await press(page, 'Rapport bewaren');
    await waitForFocus(page, 'form section');
    assert.match((await focusedText(page)) ?? '', /Het versturen is niet gelukt/);
    assert.equal(await page.locator('#rapportnaam').inputValue(), 'Mijn rapport');
    await press(page, 'Rapport bewaren');
    await page.locator('[role="status"]').getByText('Het rapport is bewaard.').waitFor();
    assert.equal(await page.getByText('Het versturen is niet gelukt').count(), 0);
  });

  test('a message is read out each time, without moving focus', async (t) => {
    const page = await visit(t);
    await page.evaluate(() => {
      const read: string[] = [];
      Object.assign(window, { read });
      for (const part of document.querySelectorAll('[data-messages] [role]')) {
        new MutationObserver(() => {
          if (part.textContent) read.push(`${part.role}: ${part.textContent}`);
        }).observe(part, { childList: true, subtree: true, characterData: true });
      }
    });
    const read = (count: number) =>
      page
        .waitForFunction((n) => (window as unknown as { read: string[] }).read.length >= n, count)
        .then(() => page.evaluate(() => (window as unknown as { read: string[] }).read));
    const saved = 'status: Gelukt: De winkel Theewinkel is bewaard.';
    await press(page, 'Toon gelukt');
    assert.deepEqual(await read(1), [saved]);
    assert.equal(await focusedText(page), 'Toon gelukt');
    await page.keyboard.press('Space');
    assert.deepEqual(await read(2), [saved, saved]);
    await press(page, 'Toon informatie');
    await press(page, 'Toon waarschuwing');
    await press(page, 'Toon probleem');
    await page.getByRole('alert').getByText('Probleem: De winkel is niet bereikbaar. Controleer het adres.').waitFor();
    assert.equal(await page.locator('[data-messages] p').count(), 1, 'a new message replaces the old one');
    await press(page, 'Sluiten');
    await waitForFocus(page, 'h1');
    assert.equal(await page.locator('[data-messages]').innerText(), '');
  });

  test('a message can wait for the next page, and leaves on the move after that', async (t) => {
    const page = await visit(t);
    await press(page, 'Ga verder met een melding');
    await page.waitForURL('**/voorbeelden/tweede');
    await page.locator('[role="status"]').getByText('Je bent nu op de tweede pagina.').waitFor();
    assert.equal(await focusedText(page), 'Tweede voorbeeld');
    await page.locator('#menu').getByRole('link', { name: 'Onderdelen' }).click();
    await waitForFocus(page, 'h1');
    assert.equal(await page.locator('[data-messages]').innerText(), '');
  });

  test('a waiting message also shows when only the part after ? changes', async (t) => {
    const page = await visit(t);
    await page.evaluate(async () => {
      const { showMessage } = await import(/* @vite-ignore */ `${location.origin}/src/messages.ts`);
      showMessage('success', 'Het filter is bewaard.', { afterMove: true });
      history.pushState({}, '', '?filter=a');
    });
    const message = page.locator('[role="status"]').getByText('Het filter is bewaard.');
    await message.waitFor();
    await page.evaluate(() => history.pushState({}, '', '?filter=b'));
    await page.waitForTimeout(500);
    assert.equal(await message.isVisible(), true, 'a move within the page removes nothing');
  });

  test('a message never covers the control that has focus', async (t) => {
    const page = await visit(t, '/voorbeelden', { viewport: { width: 320, height: 500 } });
    await page.locator('#toon-gelukt').click();
    await page.locator('[role="status"] p').waitFor();
    await page.locator('#versturen').focus();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Shift+Tab');
      const covered = await page.evaluate(() => {
        const messages = document.querySelector('[data-messages]') as Element;
        const el = document.activeElement as Element;
        if (messages.contains(el)) return null;
        const [bar, own] = [messages.getBoundingClientRect(), el.getBoundingClientRect()];
        return bar.bottom > own.top && bar.top < own.bottom ? el.id || el.textContent : null;
      });
      assert.equal(covered, null);
    }
  });

  test('the dialog keeps focus inside, starts on the safe choice and gives focus back', async (t) => {
    const page = await visit(t);
    for (const [opener, role, first, second] of [
      ['Winkel verwijderen', 'alertdialog', 'Annuleren', 'Winkel verwijderen'],
      ['Scan stoppen', 'dialog', 'Scan stoppen', 'Annuleren'],
    ] as const) {
      await press(page, opener);
      const dialog = page.getByRole(role);
      await dialog.waitFor();
      assert.equal(await focusedText(page), first);
      for (const expected of [second, first, second]) {
        await page.keyboard.press('Tab');
        assert.equal(await focusedText(page), expected);
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await page.waitForFunction((name) => document.activeElement?.textContent?.startsWith(name), opener);
    }
  });

  test('the dialog stays open while busy, and says what failed', async (t) => {
    const page = await visit(t);
    await press(page, 'Venster dat mislukt');
    const dialog = page.getByRole('alertdialog', { name: 'Rapport verwijderen?' });
    await dialog.getByRole('button', { name: 'Rapport verwijderen' }).focus();
    await page.keyboard.press('Enter');
    await dialog.getByRole('button', { name: 'Bezig' }).waitFor();
    await page.keyboard.press('Escape');
    await dialog.getByRole('button', { name: 'Annuleren' }).click();
    assert.equal(await dialog.isVisible(), true, 'it can not be closed halfway');
    await dialog.getByRole('alert').getByText('Het rapport is niet verwijderd.').waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.textContent?.startsWith('Venster dat mislukt'));
  });

  test('after an action that works, focus goes back, or to the h1 when the button is gone', async (t) => {
    const page = await visit(t);
    await press(page, 'Scan stoppen');
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.textContent?.startsWith('Scan stoppen'));

    await press(page, 'Winkel verwijderen');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    await waitForFocus(page, 'h1');
    assert.equal(await page.locator('#open-verwijderen').count(), 0);

    // A dialog that leaves the page together with its row.
    await press(page, 'Rapport van november verwijderen');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    await waitForFocus(page, 'h1');
    assert.equal(await button(page, 'Rapport van november verwijderen').count(), 0);
  });
});

describe('for everyone', () => {
  test('everything to press is big enough, and no text is small', async (t) => {
    for (const width of [1280, 320]) {
      const page = await visit(t, '/voorbeelden', { viewport: { width, height: 900 } });
      await fill(page);
      if (width === 320) await button(page, 'Menu').click();
      await page.locator('#open-verwijderen').click();
      await page.getByRole('alertdialog').waitFor();
      const small = await page.evaluate((controls) => {
        const found: string[] = [];
        for (const el of document.querySelectorAll(controls)) {
          if (el.matches('p a') || !el.checkVisibility() || el.matches('.not-focus\\:sr-only')) continue;
          const part = el.matches('[type="radio"], [type="checkbox"]') ? el.closest('label') : el;
          const { width, height } = (part ?? el).getBoundingClientRect();
          if (width < 44 || height < 44) found.push(`${el.id || el.textContent}: ${width} by ${height}`);
        }
        const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) {
          const parent = texts.currentNode.parentElement;
          if (!texts.currentNode.textContent?.trim() || !parent || parent.matches('script, style')) continue;
          const size = Number.parseFloat(getComputedStyle(parent).fontSize);
          if (size < 16) found.push(`${texts.currentNode.textContent}: ${size}px text`);
        }
        return found;
      }, CONTROLS);
      assert.deepEqual(small, [], `at ${width}px`);
    }
  });

  test('nothing scrolls sideways at 320 px, except the table in its own part', async (t) => {
    const page = await visit(t, '/voorbeelden', { viewport: { width: 320, height: 800 } });
    await fill(page);
    assert.equal(await sideways(page), 0);
    const table = page.getByRole('region', { name: 'Winkels en hun laatste scan' });
    assert.ok(await table.evaluate((el) => el.scrollWidth > el.clientWidth));
    await table.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => (document.activeElement?.scrollLeft ?? 0) > 0);
    await page.locator('#open-verwijderen').click();
    await page.getByRole('alertdialog').waitFor();
    assert.equal(await sideways(page), 0);
  });

  test('text of twice the size fits', async (t) => {
    const page = await visit(t);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fill(page);
    assert.equal(await sideways(page), 0);
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter((el) => {
          const style = getComputedStyle(el);
          if (!el.textContent?.trim() || !el.checkVisibility() || el.closest('section[tabindex="0"]')) return false;
          if (el.matches('.not-focus\\:sr-only, select, script') || el.getBoundingClientRect().width <= 1) return false;
          const wide = style.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1;
          const high = style.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 1;
          return wide || high;
        })
        .map((el) => el.outerHTML.slice(0, 120)),
    );
    assert.deepEqual(cut, []);
  });

  test('in high contrast mode every control keeps its border or underline, and its ring', async (t) => {
    const page = await visit(t, '/voorbeelden', { forcedColors: 'active' });
    await fill(page);
    const bare = await page.evaluate((controls) => {
      const found: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(controls)) {
        if (!el.checkVisibility()) continue;
        const choice = el.matches('[type="radio"], [type="checkbox"]');
        const part = choice ? el.closest('label')?.querySelector('span.border') : el;
        if (!part) continue;
        const style = getComputedStyle(part);
        const border = Number.parseFloat(style.borderTopWidth) > 0 && !/^rgba\(.*, 0\)$/.test(style.borderTopColor);
        if (!border && !style.textDecorationLine.includes('underline')) found.push(el.id || (el.textContent ?? ''));
      }
      return found;
    }, CONTROLS);
    assert.deepEqual(bare, []);
    const line = (current: boolean) =>
      page
        .locator(`#menu a${current ? '[aria-current]' : ':not([aria-current])'}`)
        .first()
        .evaluate((el) => getComputedStyle(el).borderBottomColor);
    assert.notEqual(await line(true), await line(false), 'the current menu item keeps a line of its own');
    for (const id of ['winkelnaam', 'versturen', 'akkoord']) {
      await page.locator(`#${id}`).focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const ring = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const part = el.matches('[type="checkbox"]') ? el.closest('label')?.querySelector('span.border') : el;
        return part && `${getComputedStyle(part).outlineStyle} ${getComputedStyle(part).outlineWidth}`;
      });
      assert.equal(ring, 'solid 3px', id);
    }
  });

  test('nothing moves for who asks for less movement', async (t) => {
    const page = await visit(t, '/voorbeelden', { reducedMotion: 'reduce' });
    await fill(page);
    const moving = await page.evaluate(() =>
      [...document.querySelectorAll('*')]
        .filter((el) => {
          const { transitionDuration, animationDuration } = getComputedStyle(el);
          return /[1-9]/.test(transitionDuration + animationDuration);
        })
        .map((el) => el.outerHTML.slice(0, 120)),
    );
    assert.deepEqual(moving, []);
  });
});

describe('our own scanner', () => {
  test('our own scanner finds nothing, not even a point to check by hand', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'checkout-check-ui-'));
    try {
      const journey = parseJourney({
        name: 'Onze eigen onderdelen',
        baseUrl: app.url,
        permission: 'own-site',
        steps: [
          { action: 'goto', path: '/voorbeelden' },
          { action: 'waitFor', selector: 'html[data-ready]' },
          { action: 'checkpoint', name: 'Pagina' },
          // No expectStatus here: the scanner doesn't count focus on the list of mistakes as an announcement yet.
          { action: 'click', selector: '#versturen' },
          { action: 'waitFor', selector: 'form section' },
          { action: 'checkpoint', name: 'Formulier met fouten' },
          { action: 'click', selector: '#toon-gelukt', expectStatus: true },
          { action: 'checkpoint', name: 'Melding' },
          { action: 'click', selector: '#open-verwijderen' },
          { action: 'waitFor', selector: '[role="alertdialog"]' },
          { action: 'checkpoint', name: 'Venster' },
        ],
      });
      const result = await scan(journey, dir);
      assert.equal(result.error, undefined);
      assert.equal(result.completed, true);
      assert.deepEqual(
        result.findings.map((f) => `${f.checkpoint}: ${f.rule} ${f.elements[0]?.selector}`),
        [],
      );
      assert.deepEqual(
        result.checkpoints.map((c) => [c.name, c.tabLimitReached]),
        [
          ['Pagina', false],
          ['Formulier met fouten', false],
          ['Melding', false],
          ['Venster', false],
        ],
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

const noBuild = existsSync(BUILT) ? false : 'there is no built app: run "pnpm build" first';

test('the built app has no example pages and only asks its own server for things', { skip: noBuild }, async () => {
  const built = await startBuilt();
  try {
    for (const path of [
      '/voorbeelden',
      '/voorbeelden/tweede',
      '/voorbeelden/fout',
      '/voorbeelden/winkel/thee',
      '/bestaat-niet',
    ]) {
      const answer = await fetch(built.url + path);
      assert.equal(answer.status, 404, path);
      const html = await answer.text();
      assert.match(html, /<title>Pagina niet gevonden · checkout-check<\/title>/, path);
      assert.ok(!html.includes('Onderdelen'), `${path} shows the example menu`);
    }
    const page = await open(browser, `${built.url}/bestaat-niet`);
    const hosts = new Set<string>();
    page.on('request', (request) => hosts.add(new URL(request.url()).host));
    await page.goto(`${built.url}/`);
    await ready(page);
    await page.waitForLoadState('networkidle');
    assert.equal(await page.title(), 'Begin · checkout-check');
    assert.ok(await fontLoads(page));
    assert.deepEqual([...hosts].filter(Boolean), [new URL(built.url).host]);
  } finally {
    await built.stop();
  }
});
