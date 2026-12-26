import { after } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Actor, Database } from '../../src/server/agency.server.ts';
import { operators } from '../../src/server/schema/agency.ts';
import * as auth from '../../src/server/schema/auth.ts';

export const refused = (code: string) => ({ name: 'Refused', code });
/** The database says no to work of the app. The error only keeps the code and the name of the limit. */
export const failed = (code: string, constraint?: string) => ({ name: 'DatabaseFailure', code, constraint });
export const NOT_ALLOWED = '42501';
/** Raised by our own triggers, such as "this row is final". */
export const TRIGGER = 'P0001';
/** The database says no to a direct query. Drizzle puts the reason in "cause". */
export const denied = (reason: RegExp) => (error: Error) => reason.test(String((error.cause as Error)?.message));

/**
 * A real Postgres inside the test, with our own migrations. Its standard user skips all row rules,
 * so everything runs as the app role, except what goes through `asOwner`.
 */
async function startDatabase() {
  const client = new PGlite();
  const db: Database = drizzle(client);
  await migrate(drizzle(client), { migrationsFolder: new URL('../../drizzle', import.meta.url).pathname });
  await client.exec('set role checkout_app');

  async function asOwner<T>(work: (db: Database) => Promise<T>): Promise<T> {
    await client.exec('reset role');
    try {
      return await work(db);
    } finally {
      await client.exec('set role checkout_app');
    }
  }

  let count = 0;
  /** A new agency with one owner and one member. All names are made up. */
  async function agency() {
    return asOwner(async () => {
      const [owner, member] = await db
        .insert(auth.user)
        .values(['Eigenaar', 'Lid'].map((name) => ({ name, email: `${name}-${++count}@voorbeeld.test` })))
        .returning();
      const [organization] = await db
        .insert(auth.organization)
        .values({ name: 'Bureau', slug: `bureau-${count}`, createdAt: new Date() })
        .returning();
      const id = organization.id;
      await db.insert(auth.member).values([
        { organizationId: id, userId: owner.id, role: 'owner', createdAt: new Date() },
        { organizationId: id, userId: member.id, role: 'member', createdAt: new Date() },
      ]);
      const as = (userId: string): Actor => ({ db, userId, agencyId: id });
      return { id, owner: as(owner.id), member: as(member.id) };
    });
  }
  const makeOperator = (userId: string) => asOwner((db) => db.insert(operators).values({ userId }));
  return { client, db, asOwner, agency, makeOperator, close: () => client.close() };
}

/** One database for all tests in a run, because starting it takes seconds. Each test makes its own agencies. */
export const t = await startDatabase();
after(() => t.close());
