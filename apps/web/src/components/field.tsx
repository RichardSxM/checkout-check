import type { ReactNode } from 'react';
import { Icon } from './Icon.tsx';

/** What every field has. The name is also the `id` of the control, so the list of mistakes can link to it. */
export interface FieldProps {
  name: string;
  label: string;
  help?: ReactNode;
  /** Says "(niet verplicht)" in the label. Without it the field is announced as required. */
  isOptional?: boolean;
}

export const labelText = ({ label, isOptional }: FieldProps) => (isOptional ? `${label} (niet verplicht)` : label);

export const FIELD = 'grid w-full max-w-text gap-1';
export const LABEL = 'font-bold';
export const HELP = 'text-muted';
export const CONTROL =
  'min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-text aria-invalid:border-problem';
/** The label around a radio button or checkbox. All of it can be pressed. */
export const CHOICE = 'group inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-3 py-2';
/** The box you see. The real control is hidden, so this one shows the focus. */
export const BOX =
  'grid size-6 shrink-0 place-items-center border border-border bg-surface text-on-action group-data-hovered:bg-subtle group-data-invalid:border-problem group-data-focus-visible:focus-ring';

export const MISTAKE = 'text-problem';
export const mistakeText = (message: string) => (
  <span className="flex gap-2">
    <Icon shape="problem" />
    {message}
  </span>
);
