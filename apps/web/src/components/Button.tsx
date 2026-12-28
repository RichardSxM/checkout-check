import { createContext, type ReactNode, useContext } from 'react';
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components/Button';
import { useReady } from '../use-ready.ts';

/** `Form` tells its send button that it is busy. */
export const FormBusy = createContext(false);

const LOOKS = {
  main: 'border-action bg-action text-on-action data-hovered:bg-action-strong data-pressed:bg-action-strong',
  secondary: 'border-border bg-surface text-text data-hovered:bg-subtle data-pressed:bg-subtle',
  danger: 'border-problem bg-problem text-on-action data-hovered:bg-problem-strong data-pressed:bg-problem-strong',
};

export interface ButtonProps
  extends Pick<
    AriaButtonProps,
    'type' | 'onPress' | 'autoFocus' | 'id' | 'aria-expanded' | 'aria-controls' | 'aria-label'
  > {
  look?: keyof typeof LOOKS;
  /** Keeps focus and width, says "Bezig" and ignores another press. */
  isBusy?: boolean;
  children: ReactNode;
}

/** There is no disabled state on purpose: say what is missing after the press. */
export function Button({ look = 'main', isBusy = false, type = 'button', children, ...props }: ButtonProps) {
  const formBusy = useContext(FormBusy);
  const ready = useReady();
  const busy = isBusy || (type === 'submit' && formBusy);
  return (
    <AriaButton
      {...props}
      // Before React runs, sending would reload the page and wipe what was typed.
      type={type === 'submit' && !ready ? 'button' : type}
      isPending={busy}
      className={`inline-grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-md border px-4 py-2 text-center font-bold transition-[color,background-color,border-color] data-pending:cursor-progress ${LOOKS[look]}`}
    >
      {/* Both texts take up room, so the width never changes. The invisible one has no part in the name. */}
      <span className={`col-start-1 row-start-1 ${busy ? 'invisible' : ''}`}>{children}</span>
      <span aria-hidden={!busy} className={`col-start-1 row-start-1 ${busy ? '' : 'invisible'}`}>
        Bezig
      </span>
    </AriaButton>
  );
}
