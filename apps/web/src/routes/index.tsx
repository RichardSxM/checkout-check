import { createFileRoute } from '@tanstack/react-router';
import { pageHead } from '../page-title.ts';
import { PRODUCT_NAME } from '../product.ts';
import { databaseStatus } from '../server/status.functions.ts';

// A placeholder until sign in exists. It proves that the app, the server and the database work together.
export const Route = createFileRoute('/')({
  loader: () => databaseStatus(),
  head: pageHead('Begin'),
  component: Home,
});

function Home() {
  const status = Route.useLoaderData();
  return (
    <div className="grid gap-4">
      <h1>{PRODUCT_NAME}</h1>
      <p>Database: {status === 'connected' ? 'verbonden' : 'niet bereikbaar'}</p>
    </div>
  );
}
