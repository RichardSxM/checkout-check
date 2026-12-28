import { type Ref, useId } from 'react';
import { WENT_WRONG } from '../page-title.ts';
import { Icon } from './Icon.tsx';

export interface Mistake {
  /** The name of the field, which is also the `id` of its control. Leave it out when no single field is wrong. */
  field?: string;
  message: string;
}

function focusField(field: string) {
  const control = document.getElementById(field);
  // In a group of radio buttons the first option has the id, but the chosen one is where Tab would go.
  const chosen =
    control instanceof HTMLInputElement && control.type === 'radio'
      ? control.closest('[role="radiogroup"]')?.querySelector<HTMLElement>('input:checked')
      : null;
  (chosen ?? control)?.focus();
}

/** `Form` shows this and puts focus on it. */
export function ErrorSummary({ mistakes, ref }: { mistakes: Mistake[]; ref?: Ref<HTMLElement> }) {
  const heading = useId();
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby={heading}
      className="w-full max-w-text rounded-md border border-problem bg-problem-soft p-4"
    >
      <h2 id={heading} className="flex items-center gap-3 text-problem">
        <Icon shape="problem" />
        {WENT_WRONG}
      </h2>
      <ul>
        {mistakes.map(({ field, message }) => (
          <li key={field ?? message}>
            {field === undefined ? (
              <p className="py-2">{message}</p>
            ) : (
              <a
                href={`#${field}`}
                onClick={(event) => {
                  event.preventDefault();
                  focusField(field);
                }}
                className="inline-flex min-h-11 min-w-11 items-center text-problem underline underline-offset-4 hover:decoration-2"
              >
                {message}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
