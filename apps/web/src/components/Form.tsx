import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { Form as AriaForm } from 'react-aria-components/Form';
import { FormBusy } from './Button.tsx';
import { ErrorSummary, type Mistake } from './ErrorSummary.tsx';

const Mistakes = createContext<Mistake[]>([]);

/** The message for one field, if it has a mistake. */
export const useMistake = (field: string): string | undefined =>
  useContext(Mistakes).find((mistake) => mistake.field === field)?.message;

const FAILED: Mistake[] = [
  { message: 'Het versturen is niet gelukt. Wat je hebt ingevuld staat er nog. Probeer het opnieuw.' },
];

/** Checks often find several mistakes in one field. One at a time is enough. */
const firstOfEach = (mistakes: Mistake[]) =>
  mistakes.filter(
    ({ field, message }, i) =>
      mistakes.findIndex((other) => other.field === field && (field || other.message === message)) === i,
  );

export interface FormProps {
  /** Checks and sends what was typed. Give back the mistakes, in the order of the form, or an empty list.
   * Only the first one of each field shows. */
  onSubmit: (data: FormData) => Mistake[] | Promise<Mistake[]>;
  children: ReactNode;
}

/** The name of a field is also its `id`, so a name can only be used once on a page. */
export function Form({ onSubmit, children }: FormProps) {
  const [mistakes, setMistakes] = useState<Mistake[]>([]);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const sending = useRef(false);
  const summary = useRef<HTMLElement>(null);

  // On the attempt and not on the mistakes, because the same mistakes twice must also be heard twice.
  useEffect(() => {
    if (attempt > 0) summary.current?.focus();
  }, [attempt]);

  async function send(form: HTMLFormElement) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    let found: Mistake[];
    try {
      found = firstOfEach(await onSubmit(new FormData(form)));
    } catch (error) {
      console.error(error);
      // In the list and not as a message, because the top of the page can be far away.
      found = FAILED;
    }
    setMistakes(found);
    if (found.length) setAttempt((before) => before + 1);
    sending.current = false;
    setBusy(false);
  }

  return (
    <AriaForm
      // With "native" the browser would stop the form itself, and the summary would never show.
      validationBehavior="aria"
      // Only used before React runs. It keeps what was typed out of the address.
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        void send(event.currentTarget);
      }}
      className="grid justify-items-start gap-4"
    >
      {mistakes.length > 0 && <ErrorSummary ref={summary} mistakes={mistakes} />}
      <Mistakes.Provider value={mistakes}>
        <FormBusy.Provider value={busy}>{children}</FormBusy.Provider>
      </Mistakes.Provider>
    </AriaForm>
  );
}
