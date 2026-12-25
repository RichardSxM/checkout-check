export interface FocusInfo {
  key: string;
  selector: string;
  html: string;
  name: string;
  visible: boolean;
  frame: boolean /** Shows a text cursor, which counts as visible focus. */;
  caret: boolean;
  style: string;
}
interface Helpers {
  describe(el: Element): { selector: string; html: string };
  active(): FocusInfo | null;
  styleOf(key: string): string | null;
  /** Makes the next Tab start at the top of the page. */
  toTop(): void;
  mouseOnly(): { selector: string; html: string; detail: string }[];
  watchStatus(): void;
  statusSeen(): boolean;
}
declare global {
  interface Window {
    __cc: Helpers;
  }
}

/** Runs inside the page before its own scripts. It must not use anything from outside this function. */
export function installHelpers(): void {
  const FOCUSABLE =
    'a[href], button, input, select, textarea, summary, iframe, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
  const keys = new Map<string, Element>();
  const ids = new WeakMap<Element, string>();
  let next = 0;
  let announced = false;
  let focusBefore: Element | null = null;

  const selectorOf = (el: Element): string => {
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && node !== document.documentElement && parts.length < 5) {
      if (node.id && document.querySelectorAll(`#${CSS.escape(node.id)}`).length === 1) {
        parts.unshift(`#${CSS.escape(node.id)}`);
        break;
      }
      const tag = node.tagName;
      const same: Element[] = node.parentElement
        ? [...node.parentElement.children].filter((c) => c.tagName === tag)
        : [];
      parts.unshift(tag.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(node) + 1})` : ''));
      node = node.parentElement;
    }
    return parts.join(' > ');
  };
  const describe = (el: Element) => ({
    selector: selectorOf(el),
    html: el.outerHTML.replace(/\s+/g, ' ').slice(0, 240),
  });
  const visible = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const deepActive = (): Element | null => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  };
  const nameOf = (el: Element): string =>
    (
      el.getAttribute('aria-label') ||
      (el as HTMLInputElement).labels?.[0]?.textContent ||
      el.textContent ||
      el.getAttribute('title') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);

  // Focus styles can sit on the element, a pseudo-element or a wrapper (:focus-within).
  const look = (el: Element): string => {
    const props = [
      'outlineStyle',
      'outlineWidth',
      'outlineColor',
      'boxShadow',
      'borderColor',
      'borderWidth',
      'backgroundColor',
      'color',
      'textDecorationLine',
      'opacity',
      'transform',
    ] as const;
    const read = (e: Element, pseudo?: string) => {
      const s = getComputedStyle(e, pseudo);
      return props.map((p) => s[p]).join('|');
    };
    const out = [read(el), read(el, '::before'), read(el, '::after')];
    let parent = el.parentElement;
    for (let i = 0; i < 3 && parent; i++, parent = parent.parentElement) out.push(read(parent));
    // Custom checkboxes style the next element. Skip it if it can take focus itself, or its own outline would count here.
    const sibling = el.nextElementSibling;
    if (sibling && !sibling.matches(FOCUSABLE) && !sibling.querySelector(FOCUSABLE)) out.push(read(sibling));
    return out.join('~');
  };

  const hasCaret = (el: Element): boolean => {
    const typed =
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLElement && el.isContentEditable) ||
      (el instanceof HTMLInputElement &&
        ['text', 'email', 'tel', 'number', 'password', 'search', 'url'].includes(el.type));
    const color = getComputedStyle(el).caretColor;
    return typed && !(el as HTMLInputElement).readOnly && !/^rgba\(.*, 0\)$/.test(color);
  };

  const LIVE = '[aria-live="polite"], [aria-live="assertive"], [role="status"], [role="alert"], [role="log"], output';

  window.__cc = {
    describe,
    active() {
      const el = deepActive();
      if (!el || el === document.body || el === document.documentElement) return null;
      let key = ids.get(el);
      if (!key) {
        key = String(next++);
        ids.set(el, key);
        keys.set(key, el);
      }
      return {
        key,
        ...describe(el),
        name: nameOf(el),
        visible: visible(el),
        frame: el.tagName === 'IFRAME',
        caret: hasCaret(el),
        style: look(el),
      };
    },
    styleOf(key) {
      const el = keys.get(key);
      return el?.isConnected ? look(el) : null;
    },
    toTop() {
      const start = document.createElement('span');
      start.tabIndex = -1;
      document.body.prepend(start);
      start.focus({ preventScroll: true });
      start.remove();
    },
    mouseOnly() {
      const found = [];
      for (const el of document.body.querySelectorAll('*')) {
        if (getComputedStyle(el).cursor !== 'pointer') continue;
        if (el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer') continue;
        if (
          el.closest(FOCUSABLE) ||
          el.querySelector(FOCUSABLE) ||
          el.closest('label, [aria-hidden="true"], [inert], [disabled]')
        )
          continue;
        // Roving tabindex: one item is a tab stop and the arrow keys reach the others.
        if (
          el.closest(
            '[role="radiogroup"], [role="tablist"], [role="listbox"], [role="menu"], [role="menubar"], [role="grid"]',
          )
        )
          continue;
        if (!visible(el)) continue;
        found.push({ ...describe(el), detail: nameOf(el) });
        if (found.length === 25) break;
      }
      return found;
    },
    watchStatus() {
      announced = false;
      focusBefore = deepActive();
      new MutationObserver((records) => {
        for (const r of records) {
          const host = r.target instanceof Element ? r.target : r.target.parentElement;
          if (host?.closest(LIVE)?.textContent?.trim()) announced = true;
          for (const n of r.addedNodes) {
            if (n instanceof Element && (n.matches('[role="alert"]') || n.querySelector('[role="alert"]')))
              announced = true;
          }
        }
      }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    },
    statusSeen() {
      const now = deepActive();
      // Moving focus into a dialog also tells a screen reader user what happened.
      return announced || (now !== focusBefore && !!now?.closest('dialog, [role="dialog"], [role="alertdialog"]'));
    },
  };
}
