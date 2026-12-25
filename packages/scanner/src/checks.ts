import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from 'playwright-core';
import type { FocusInfo } from './page-helpers.ts';
import { RULES_NL } from './rules-nl.ts';
import type { Finding, FindingElement, Severity } from './types.ts';

const TAGS_21 = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
export const AXE_TAGS = [...TAGS_21, 'wcag22aa'];

/** "wcag412" becomes "4.1.2" and "wcag1410" becomes "1.4.10". */
export function criteriaFromTags(tags: string[]): string[] {
  return tags.flatMap((t) => {
    const m = /^wcag(\d)(\d)(\d{1,2})$/.exec(t);
    return m ? [`${m[1]}.${m[2]}.${m[3]}`] : [];
  });
}

export async function axeCheck(page: Page, checkpoint: string): Promise<Finding[]> {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const convert = (items: typeof results.violations, certainty: Finding['certainty']): Finding[] =>
    items.map((r) => ({
      checkpoint,
      rule: r.id,
      criteria: criteriaFromTags(r.tags),
      title: RULES_NL[r.id]?.[0] ?? r.help,
      fix: RULES_NL[r.id]?.[1] ?? r.description,
      severity: (r.impact ?? 'moderate') as Severity,
      certainty,
      wcag22Only: !r.tags.some((t) => TAGS_21.includes(t)),
      helpUrl: r.helpUrl,
      elements: r.nodes.map((n) => ({
        selector: n.target.flat().join(' '),
        html: n.html.slice(0, 240),
        detail: n.failureSummary && `Technische uitleg (Engels): ${n.failureSummary}`,
      })),
    }));
  return [...convert(results.violations, 'detected'), ...convert(results.incomplete, 'review')];
}

function own(
  checkpoint: string,
  rule: string,
  criterion: string,
  severity: Severity,
  title: string,
  fix: string,
  elements: FindingElement[],
): Finding[] {
  if (!elements.length) return [];
  return [
    { checkpoint, rule, criteria: [criterion], title, fix, severity, certainty: 'review', wcag22Only: false, elements },
  ];
}

export async function keyboardCheck(
  page: Page,
  checkpoint: string,
  maxTabs = 120,
): Promise<{ findings: Finding[]; tabStops: number; limitReached: boolean }> {
  const noIndicator: FindingElement[] = [];
  const hidden: FindingElement[] = [];
  const trapped: FindingElement[] = [];
  const seen = new Set<string>();
  let previous: FocusInfo | null = null;
  let repeats = 0;
  let limitReached = true;
  let wrapped = false;
  // The first three parts are the element itself, the rest is what surrounds it (see look()).
  const around = (style: string) => style.split('~').slice(3).join('~');

  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(40);
    const current = await page.evaluate(() => window.__cc.active());

    if (previous && current?.key !== previous.key && !previous.frame) {
      const after = await page.evaluate((key) => window.__cc.styleOf(key), previous.key);
      if (!previous.visible) {
        // A transparent input inside a styled box is fine if the box shows the focus.
        if (after === null || around(after) === around(previous.style)) {
          hidden.push({ selector: previous.selector, html: previous.html, detail: previous.name });
        }
      } else if (after !== null && after === previous.style && !previous.caret) {
        noIndicator.push({ selector: previous.selector, html: previous.html, detail: previous.name });
      }
    }
    if (!current) {
      // past the last element
      if (wrapped) {
        limitReached = false;
        break;
      }
      // An earlier click may have left us halfway down the page, so go round once from the top.
      wrapped = true;
      previous = null;
      await page.evaluate(() => window.__cc.toTop());
      continue;
    }
    if (current.key === previous?.key && !current.frame) {
      if (++repeats === 3) {
        trapped.push({ selector: current.selector, html: current.html, detail: current.name });
        limitReached = false;
        break;
      }
      continue;
    }
    repeats = 0;
    if (seen.has(current.key) && !current.frame) {
      limitReached = false;
      break;
    } // came full circle, for example inside a dialog
    seen.add(current.key);
    previous = current;
  }

  const mouseOnly = await page.evaluate(() => window.__cc.mouseOnly());
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  return {
    tabStops: seen.size,
    limitReached,
    findings: [
      ...own(
        checkpoint,
        'keyboard-unreachable',
        '2.1.1',
        'critical',
        'Onderdeel lijkt alleen met de muis te werken',
        'Gebruik een echte <button> of <a href>, zodat het onderdeel met Tab bereikbaar en met Enter te bedienen is.',
        mouseOnly,
      ),
      ...own(
        checkpoint,
        'keyboard-trap',
        '2.1.2',
        'critical',
        'Toetsenbordfocus lijkt vast te lopen',
        'Zorg dat de Tab-toets het onderdeel altijd kan verlaten.',
        trapped,
      ),
      ...own(
        checkpoint,
        'focus-not-visible',
        '2.4.7',
        'serious',
        'Geen zichtbare focus gevonden',
        'Geef het onderdeel met :focus-visible een duidelijke rand en verwijder outline: none.',
        noIndicator,
      ),
      ...own(
        checkpoint,
        'focus-on-hidden',
        '2.4.3',
        'serious',
        'Focus lijkt onzichtbaar: verborgen onderdeel of eigen keuzevakje zonder focusrand',
        'Staat het onderdeel buiten beeld, zoals een gesloten menu? Haal het uit de tabvolgorde met hidden, inert of display: none. Is het een eigen vormgegeven keuzevakje? Geef het zichtbare deel een focusrand.',
        hidden,
      ),
    ],
  };
}

export async function reflowCheck(page: Page, checkpoint: string): Promise<Finding[]> {
  const original = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 800 });
  await page.waitForTimeout(250);
  const elements = await page.evaluate(() => {
    if (document.documentElement.scrollWidth <= window.innerWidth + 2) return [];
    return [...document.body.querySelectorAll('*')]
      .filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > window.innerWidth + 2)
      .slice(0, 5)
      .map((el) => ({
        ...window.__cc.describe(el),
        detail: `Loopt door tot ${Math.round(el.getBoundingClientRect().right)}px`,
      }));
  });
  if (original) await page.setViewportSize(original);
  await page.waitForTimeout(100);
  return own(
    checkpoint,
    'reflow',
    '1.4.10',
    'serious',
    'Pagina schuift horizontaal op 320 pixels breed',
    'Laat de inhoud onder elkaar vallen op smalle schermen en vermijd vaste breedtes.',
    elements,
  );
}

export function missingStatus(checkpoint: string, element: FindingElement): Finding[] {
  return own(
    checkpoint,
    'status-not-announced',
    '4.1.3',
    'serious',
    'Melding na een actie lijkt niet te worden voorgelezen',
    'Zet de melding in een bestaand element met role="status", of verplaats de focus naar het geopende venster.',
    [element],
  );
}
