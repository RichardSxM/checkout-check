import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from '@tanstack/react-router';
import { type ReactNode, Suspense, useEffect } from 'react';
import { I18nProvider } from 'react-aria-components/I18nProvider';
import { NotFoundPage, PlainErrorPage } from '../components/ErrorPages.tsx';
import { PageFrame } from '../components/PageFrame.tsx';
import type { FrameContext } from '../frame.ts';
import { pageHead } from '../page-title.ts';
import styles from '../styles.css?url';

const title = pageHead('Begin');

export const Route = createRootRouteWithContext<FrameContext>()({
  head: (context) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      ...title(context).meta,
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', href: 'data:,' },
    ],
  }),
  shellComponent: Document,
  component: Root,
  notFoundComponent: NotFoundPage,
  errorComponent: PlainErrorPage,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="nl">
      <head>
        <HeadContent />
      </head>
      <body>
        <I18nProvider locale="nl-NL">{children}</I18nProvider>
        <Scripts />
      </body>
    </html>
  );
}

function Root() {
  return (
    <PageFrame>
      <Outlet />
      <Suspense>
        <Ready />
      </Suspense>
    </PageFrame>
  );
}

/**
 * Tests wait for `data-ready`: from then on the page reacts. The router puts each page in a Suspense of its own, which
 * React wakes up after the frame and in the order of the page. So this one also has its own, right behind the page.
 */
function Ready() {
  useEffect(() => {
    document.documentElement.dataset.ready = '';
  }, []);
  return null;
}
