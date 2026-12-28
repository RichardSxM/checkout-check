import type { LinkProps } from '@tanstack/react-router';

export interface PageLink {
  label: string;
  to: NonNullable<LinkProps['to']>;
  /** For an address with a part that changes, such as `/winkels/$winkel`. */
  params?: Record<string, string>;
}

/** What a route can give the page frame through its route context. The deepest route that gives it wins. */
export interface FrameContext {
  menu?: PageLink[];
  account?: PageLink;
}

/** Which of the menu's addresses belongs to this page: the longest one that matches per whole part. */
export function currentItem(addresses: string[], pathname: string): string | undefined {
  const path = pathname.replace(/(.)\/$/, '$1');
  return addresses
    .filter((to) => path === to || (to !== '/' && path.startsWith(`${to}/`)))
    .sort((a, b) => b.length - a.length)[0];
}
