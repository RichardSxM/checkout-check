import { Link, useLocation, useMatches, useRouter } from '@tanstack/react-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { focusHeading } from '../focus-heading.ts';
import { currentItem, type PageLink } from '../frame.ts';
import { messagesAfterMove } from '../messages.ts';
import { PRODUCT_NAME } from '../product.ts';
import { Button } from './Button.tsx';
import { MessageArea } from './Message.tsx';

const NO_MENU: PageLink[] = [];
// The router marks a link as current on every page below it too. That is only right for the page itself.
const EXACT = { exact: true };
const BAR_LINK = [
  'inline-flex min-h-11 min-w-11 items-center border-b-3 border-transparent px-3 text-text hover:underline',
  'aria-[current=page]:border-action aria-[current=page]:font-bold',
  // High contrast mode shows transparent borders, and then every item would have the line of the current one.
  'forced-colors:underline forced-colors:not-aria-[current=page]:border-[Canvas]',
].join(' ');

/** Around every page, and mounted once in `__root.tsx`, so messages survive a move. */
export function PageFrame({ children }: { children: ReactNode }) {
  const router = useRouter();
  const menu = useMatches({ select: (all) => all.findLast((match) => match.context?.menu)?.context.menu }) ?? NO_MENU;
  const account = useMatches({ select: (all) => all.findLast((match) => match.context?.account)?.context.account });
  const pathname = useLocation({ select: (location) => location.pathname });
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);

  useEffect(
    () =>
      router.subscribe('onRendered', ({ pathChanged, hrefChanged }) => {
        // Loading the same page again is not a move.
        if (hrefChanged) messagesAfterMove(pathChanged);
        if (!pathChanged) return;
        setOpen(false);
        focusHeading({ preventScroll: true });
      }),
    [router],
  );

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      // Anywhere else on the page, Escape is not about the menu.
      if (event.key !== 'Escape' || !header.current?.contains(document.activeElement)) return;
      setOpen(false);
      header.current.querySelector<HTMLElement>('#menuknop')?.focus();
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);

  const items = menu.map((item) => ({
    ...item,
    address: router.buildLocation({ to: item.to, params: item.params ?? {} }).pathname,
  }));
  const current = currentItem(
    items.map((item) => item.address),
    pathname,
  );
  return (
    <>
      <a
        href="#inhoud"
        className="absolute top-2 left-2 z-20 inline-flex min-h-11 items-center rounded-md border border-action bg-surface px-4 text-action underline not-focus:sr-only"
      >
        Naar de inhoud
      </a>
      <header ref={header} className="border-divider border-b bg-surface">
        <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          <Link
            to="/"
            activeOptions={EXACT}
            className="inline-flex min-h-11 items-center font-bold text-action hover:underline forced-colors:underline"
          >
            {PRODUCT_NAME}
          </Link>
          {menu.length > 0 && (
            <>
              <div className="ml-auto md:hidden">
                <Button
                  id="menuknop"
                  look="secondary"
                  aria-expanded={open}
                  aria-controls="menu"
                  onPress={() => setOpen(!open)}
                >
                  Menu
                </Button>
              </div>
              <nav id="menu" aria-label="Hoofdmenu" className={`max-md:w-full ${open ? '' : 'max-md:hidden'}`}>
                <ul className="flex flex-wrap max-md:flex-col max-md:items-start md:gap-2">
                  {items.map(({ label, to, params, address }) => (
                    <li key={address}>
                      <Link
                        to={to}
                        params={params ?? {}}
                        activeOptions={EXACT}
                        aria-current={address === current ? 'page' : undefined}
                        onClick={(event) => {
                          // A move closes the menu, but this one goes nowhere. With a key held it opens a new tab.
                          if (!open || address !== pathname || event.metaKey || event.ctrlKey || event.shiftKey) return;
                          setOpen(false);
                          focusHeading();
                        }}
                        className={BAR_LINK}
                      >
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </>
          )}
          {account && (
            <Link
              to={account.to}
              params={account.params ?? {}}
              activeOptions={EXACT}
              className={`${BAR_LINK} md:ml-auto`}
            >
              {account.label}
            </Link>
          )}
        </div>
      </header>
      <div className="mx-auto max-w-page px-4 pb-16">
        <MessageArea />
        <main id="inhoud" tabIndex={-1} className="pt-8">
          {children}
        </main>
      </div>
    </>
  );
}
