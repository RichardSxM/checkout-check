/** Puts focus on the page's only `h1`, so a screen reader reads where you are. */
export function focusHeading(options?: FocusOptions): void {
  const heading = document.querySelector<HTMLElement>('main h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus(options);
}

/**
 * For after an action that can remove the button it came from. The browser then drops focus altogether, and this puts it
 * on the `h1`. It waits a moment, because the page may still be drawing.
 */
export function rescueFocus(): void {
  setTimeout(() => {
    if (!document.activeElement || document.activeElement === document.body) focusHeading();
  }, 100);
}
