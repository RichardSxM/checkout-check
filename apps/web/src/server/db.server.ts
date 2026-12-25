import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { z } from 'zod';

const Env = z.object({ DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }) });

let database: NodePgDatabase | undefined;

/** Made on first use, so the app can start and show a clear message when the database is not set up. */
export function db(): NodePgDatabase {
  if (database) return database;
  const env = Env.safeParse(process.env);
  if (!env.success) throw new Error('DATABASE_URL is missing or is not a Postgres address'); // never print the value
  const pool = new pg.Pool({ connectionString: env.data.DATABASE_URL, max: 5, connectionTimeoutMillis: 10_000 });
  // Neon closes idle connections when it goes to sleep. Without this listener that would stop the app.
  pool.on('error', (error) => console.error('Idle database connection closed:', error.message));
  database = drizzle(pool);
  return database;
}

export async function checkDatabase(): Promise<'connected' | 'unavailable'> {
  try {
    await db().execute(sql`select 1`);
    return 'connected';
  } catch (error) {
    // Drizzle puts the real reason in "cause". The visitor only sees that it failed.
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    console.error('Database check failed:', cause instanceof Error ? cause.message : 'unknown error');
    return 'unavailable';
  }
}
