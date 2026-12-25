import { createRootRoute, HeadContent, Scripts } from '@tanstack/react-router';
import type { ReactNode } from 'react';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'checkout-check' },
    ],
    links: [{ rel: 'icon', href: 'data:,' }],
  }),
  shellComponent: Document,
  notFoundComponent: () => (
    <main>
      <h1>Pagina niet gevonden</h1>
      <p>
        <a href="/">Naar het begin</a>
      </p>
    </main>
  ),
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="nl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
