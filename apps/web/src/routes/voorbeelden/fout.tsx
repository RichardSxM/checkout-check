import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { pageHead } from '../../page-title.ts';

// Fails on purpose, to show the error page: while loading, or with "?bij=tekenen" while drawing.
export const Route = createFileRoute('/voorbeelden/fout')({
  validateSearch: z.object({ bij: z.enum(['laden', 'tekenen']).optional().catch(undefined) }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => {
    if (deps.bij !== 'tekenen') throw new Error('Expected: this page fails while loading');
  },
  head: pageHead('Fout'),
  component: Broken,
});

function Broken(): never {
  throw new Error('Expected: this page fails while drawing');
}
