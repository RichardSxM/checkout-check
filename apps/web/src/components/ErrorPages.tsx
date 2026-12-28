import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { rescueFocus } from '../focus-heading.ts';
import { NOT_FOUND, WENT_WRONG, WENT_WRONG_TITLE } from '../page-title.ts';
import { Button } from './Button.tsx';
import { TextLink } from './TextLink.tsx';

export function NotFoundPage() {
  return (
    <div className="grid gap-4">
      <h1>{NOT_FOUND}</h1>
      <p>Deze pagina bestaat niet, of niet meer. Controleer het adres.</p>
      <p>
        Of ga <TextLink to="/">naar het begin</TextLink>.
      </p>
    </div>
  );
}

/** When a page broke while drawing, the tab still has its old title. This puts it right, and back again on leaving. */
function useErrorTitle() {
  useEffect(() => {
    const before = document.title;
    if (before === WENT_WRONG_TITLE) return;
    document.title = WENT_WRONG_TITLE;
    return () => {
      if (document.title === WENT_WRONG_TITLE) document.title = before;
    };
  }, []);
}

/** Never shows what went wrong technically, because that can hold what someone typed. */
export function ErrorPage() {
  const router = useRouter();
  useErrorTitle();
  return (
    <div className="grid justify-items-start gap-4">
      <h1>{WENT_WRONG}</h1>
      <p>Dat ligt aan ons. Probeer het nog een keer.</p>
      <Button
        onPress={async () => {
          await router.invalidate();
          rescueFocus();
        }}
      >
        Probeer opnieuw
      </Button>
      <p>
        Blijft het misgaan? Ga dan <TextLink to="/">naar het begin</TextLink>.
      </p>
    </div>
  );
}

/** For when the page frame itself is broken, so it uses nothing that could break too. */
export function PlainErrorPage() {
  useErrorTitle();
  return (
    <main className="mx-auto grid max-w-page gap-4 p-4 pt-8">
      <h1>{WENT_WRONG}</h1>
      <p>
        Dat ligt aan ons. Ververs de pagina, of ga{' '}
        <a href="/" className="text-action underline">
          naar het begin
        </a>
        .
      </p>
    </main>
  );
}
