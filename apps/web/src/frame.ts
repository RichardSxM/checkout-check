import type { LinkProps } from '@tanstack/react-router';

export interface PageLink {
  label: string;
  to: NonNullable<LinkProps['to']>;
}

/** What a route can give the page frame through its route context. The deepest route that gives it wins. */
export interface FrameContext {
  menu?: PageLink[];
  account?: PageLink;
}

/** The address of the menu item that belongs to this page: the longest one that matches per whole part. */
export function currentItem(menu: PageLink[], pathname: string): string | undefined {
  const path = pathname.replace(/(.)\/$/, '$1');
  return menu
    .map((item) => item.to)
    .filter((to) => path === to || (to !== '/' && path.startsWith(`${to}/`)))
    .sort((a, b) => b.length - a.length)[0];
}
