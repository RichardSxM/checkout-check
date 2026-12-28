import { createFileRoute, notFound } from '@tanstack/react-router';
import type { FrameContext } from '../../frame.ts';

// Every component in every state, for the tests and for whoever builds a page. Not there in the built app.
export const Route = createFileRoute('/voorbeelden')({
  beforeLoad: (): FrameContext => {
    if (!import.meta.env.DEV) throw notFound();
    return {
      menu: [
        { label: 'Onderdelen', to: '/voorbeelden' },
        { label: 'Tweede pagina', to: '/voorbeelden/tweede' },
        { label: 'Theewinkel', to: '/voorbeelden/winkel/$winkel', params: { winkel: 'theewinkel' } },
      ],
      account: { label: 'Account', to: '/voorbeelden/tweede' },
    };
  },
});
