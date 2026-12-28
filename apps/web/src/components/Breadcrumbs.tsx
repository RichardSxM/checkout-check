import type { PageLink } from '../frame.ts';
import { TextLink } from './TextLink.tsx';

/** The way to this page. `current` is the page itself, so it is not a link. */
export function Breadcrumbs({ parents, current }: { parents: PageLink[]; current: string }) {
  return (
    <nav aria-label="Kruimelpad">
      <ol className="flex flex-wrap items-center gap-x-2">
        {parents.map(({ label, to, params }) => (
          <li key={label} className="flex items-center gap-2">
            <TextLink to={to} params={params ?? {}} className="inline-flex min-h-11 min-w-11 items-center">
              {label}
            </TextLink>
            <span aria-hidden="true">/</span>
          </li>
        ))}
        <li>
          <span aria-current="page" className="inline-flex min-h-11 items-center text-muted">
            {current}
          </span>
        </li>
      </ol>
    </nav>
  );
}
