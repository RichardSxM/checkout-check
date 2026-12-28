import { createRouter as createTanStackRouter } from '@tanstack/react-router';
import { ErrorPage, NotFoundPage } from './components/ErrorPages.tsx';
import { routeTree } from './routeTree.gen.ts';

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    context: {},
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: ErrorPage,
    defaultNotFoundComponent: NotFoundPage,
  });

  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
