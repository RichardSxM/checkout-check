import { PRODUCT_NAME } from './product.ts';

const withProduct = (title: string) => `${title} · ${PRODUCT_NAME}`;
export const NOT_FOUND = 'Pagina niet gevonden';
export const WENT_WRONG = 'Er ging iets mis';
export const WENT_WRONG_TITLE = withProduct(WENT_WRONG);

interface MatchOutcome {
  status: string;
  _notFound?: boolean;
}

/** The `head` of a route. When the page can't be shown, the tab says that instead of the page's own title. */
export const pageHead =
  (title: string) =>
  ({ match }: { match: MatchOutcome }) => {
    const missing = match.status === 'notFound' || match._notFound;
    const shown = match.status === 'error' ? WENT_WRONG : missing ? NOT_FOUND : title;
    return { meta: [{ title: withProduct(shown) }] };
  };
