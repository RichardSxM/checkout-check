import { createFileRoute } from '@tanstack/react-router';
import { Breadcrumbs } from '../../components/Breadcrumbs.tsx';
import { pageHead } from '../../page-title.ts';

/** Shows a menu item and breadcrumbs with a part of the address that changes. */
export const Route = createFileRoute('/voorbeelden/winkel/$winkel')({
  head: pageHead('Winkel'),
  component: Shop,
});

function Shop() {
  const { winkel } = Route.useParams();
  return (
    <div className="grid gap-4">
      <Breadcrumbs
        parents={[
          { label: 'Voorbeelden', to: '/voorbeelden' },
          { label: 'Fietsenzaak', to: '/voorbeelden/winkel/$winkel', params: { winkel: 'fietsenzaak' } },
        ]}
        current="Winkel"
      />
      <h1>Winkel</h1>
      <p>Dit is de pagina van {winkel}.</p>
    </div>
  );
}
