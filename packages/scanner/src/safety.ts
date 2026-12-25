import type { BrowserContext, Locator } from 'playwright-core';

/** Buttons that place or pay for an order. There is deliberately no override. */
const FINAL =
  /\b(betaal|betalen|betaling|pay|payment|place\s+(your\s+)?order|plaats\s+(je\s+|uw\s+)?bestelling|bestelling\s+(plaatsen|afronden|bevestigen)|buy\s+now|koop\s+nu|complete\s+(order|purchase)|confirm\s+order)\b/i;
/** Often "go to checkout", sometimes "place the order". The step must say which. */
const AMBIGUOUS = /^\s*(bestellen|bestel(\s+nu)?|afronden|bevestigen|order(\s+now)?|confirm)\s*$/i;

const PAYMENT_HOSTS =
  /(^|\.)(mollie\.com|adyen\.com|stripe\.com|paypal\.com|klarna\.com|buckaroo\.nl|multisafepay\.com|pay\.nl|ideal\.nl|wero-wallet\.eu|worldline\.com|ogone\.com|riverty\.com)$/i;

export function clickRisk(labels: string[]): 'final' | 'ambiguous' | 'ok' {
  if (labels.some((l) => FINAL.test(l))) return 'final';
  if (labels.some((l) => AMBIGUOUS.test(l))) return 'ambiguous';
  return 'ok';
}

export const isPaymentHost = (host: string): boolean => PAYMENT_HOSTS.test(host);

export async function assertSafeClick(target: Locator, notFinal = false): Promise<void> {
  const labels = await target.evaluate((el) => {
    const control = el.closest('button, a, input, [role="button"]') ?? el;
    return [
      control.textContent,
      control.getAttribute('aria-label'),
      control.getAttribute('title'),
      control instanceof HTMLInputElement ? control.value : null,
      ...[...control.querySelectorAll('img')].map((img) => img.alt),
    ]
      .filter((s): s is string => !!s?.trim())
      .map((s) => s.replace(/\s+/g, ' ').trim());
  });
  const risk = clickRisk(labels);
  if (risk === 'final')
    throw new Error(`Refused to click "${labels[0]}": it looks like it places or pays for an order`);
  if (risk === 'ambiguous' && !notFinal) {
    throw new Error(
      `Refused to click "${labels[0]}": check by hand that it does not place an order, then add "notFinal": true`,
    );
  }
}

/** Second safety net: never open a payment provider as a page. Embedded payment fields still load. */
export async function blockPaymentPages(context: BrowserContext): Promise<void> {
  await context.route(
    (url) => isPaymentHost(url.hostname),
    async (route) => {
      const request = route.request();
      let topLevel = request.isNavigationRequest();
      if (topLevel) {
        try {
          topLevel = request.frame().parentFrame() === null;
        } catch {
          /* a new tab: treat as top level */
        }
      }
      await (topLevel ? route.abort('blockedbyclient') : route.continue());
    },
  );
}
