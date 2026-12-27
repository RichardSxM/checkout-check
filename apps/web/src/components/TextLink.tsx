import { createLink } from '@tanstack/react-router';
import type { ComponentProps } from 'react';

function Anchor({ className = '', ...props }: ComponentProps<'a'>) {
  return (
    <a
      {...props}
      className={`text-action underline underline-offset-4 hover:text-action-strong hover:decoration-2 ${className}`}
    />
  );
}

const RouterLink = createLink(Anchor);

/** For running text. A link on its own line needs `className="inline-flex min-h-11 items-center"`, to be big enough. */
export const TextLink = ((props) => (
  // Otherwise the router also marks a link as the current page on every page below it.
  <RouterLink activeOptions={{ exact: true }} {...props} />
)) as typeof RouterLink;
