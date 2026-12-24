import { createServerFn } from '@tanstack/react-start';
import { sql } from 'drizzle-orm';
import { db } from './db.server.ts';

export const databaseStatus = createServerFn().handler(async (): Promise<'connected' | 'unavailable'> => {
  try {
    await db().execute(sql`select 1`);
    return 'connected';
  } catch (error) {
    // Drizzle puts the real reason in "cause". The visitor only sees that it failed.
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    console.error('Database check failed:', cause instanceof Error ? cause.message : 'unknown error');
    return 'unavailable';
  }
});
