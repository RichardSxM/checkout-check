import { createFileRoute } from '@tanstack/react-router';
import { Breadcrumbs } from '../../components/Breadcrumbs.tsx';
import { TextLink } from '../../components/TextLink.tsx';
import { pageHead } from '../../page-title.ts';

export const Route = createFileRoute('/voorbeelden/tweede')({
  head: pageHead('Tweede voorbeeld'),
  component: Second,
});

function Second() {
  return (
    <div className="grid gap-4">
      <Breadcrumbs parents={[{ label: 'Voorbeelden', to: '/voorbeelden' }]} current="Tweede voorbeeld" />
      <h1>Tweede voorbeeld</h1>
      <p>
        Deze pagina is er om naartoe te gaan. Je kunt ook{' '}
        <TextLink to="/voorbeelden">terug naar de onderdelen</TextLink>.
      </p>
    </div>
  );
}
