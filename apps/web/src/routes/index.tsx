import { createFileRoute } from '@tanstack/react-router';
import { databaseStatus } from '../server/status.functions.ts';

// A placeholder until sign in exists. It proves that the app, the server and the database work together.
export const Route = createFileRoute('/')({ loader: () => databaseStatus(), component: Home });

function Home() {
  const status = Route.useLoaderData();
  return (
    <main>
      <h1>checkout-check</h1>
      <p>Database: {status === 'connected' ? 'verbonden' : 'niet bereikbaar'}</p>
    </main>
  );
}
