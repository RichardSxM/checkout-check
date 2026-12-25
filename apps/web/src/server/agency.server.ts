import { DrizzleQueryError, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { z } from 'zod';

export type Database = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type RefusalCode =
  | 'no-access'
  | 'not-found'
  | 'address-in-use'
  | 'invalid-address'
  | 'archived'
  | 'date-in-future'
  | 'end-date-in-past'
  | 'nothing-to-withdraw'
  | 'name-in-use'
  | 'invalid-steps'
  | 'double-checkpoint'
  | 'blocked'
  | 'permission-needed'
  | 'not-queued'
  | 'not-running'
  | 'not-archived'
  | 'too-late'
  | 'last-owner';

/** The app understood the request and says no. The code tells a screen which message to show. */
export class Refused extends Error {
  code: RefusalCode;
  constructor(code: RefusalCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'Refused';
    this.code = code;
  }
}

/** Limits in the database that a person can run into. */
const LIMITS: Record<string, RefusalCode> = {
  shops_active_address: 'address-in-use',
  journeys_active_name: 'name-in-use',
  agency_last_owner: 'last-owner',
};
const DEADLOCK = '40P01';

/** Drizzle puts the real database error in "cause". */
const databaseError = (error: unknown) =>
  (error instanceof DrizzleQueryError ? error.cause : error) as { code?: string; constraint?: string } | undefined;

/** Runs the work in one transaction, and once more when two transactions waited for each other. */
export async function transact<T>(database: Database, work: (tx: Transaction) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await database.transaction(work, { isolationLevel: 'read committed' });
    } catch (error) {
      const cause = databaseError(error);
      if (cause?.code === DEADLOCK && attempt === 1) continue;
      const refusal = LIMITS[cause?.constraint ?? ''];
      throw refusal ? new Refused(refusal) : error;
    }
  }
}

/** Who asks, and for which agency. Feature 5 takes the person from the session. */
export interface Actor {
  db: Database;
  userId: string;
  agencyId: string;
}

export interface Visit extends Omit<Actor, 'db'> {
  tx: Transaction;
  /** Empty for an operator who is not a member. */
  role: 'owner' | 'member' | null;
  isOperator: boolean;
}

export const Id = z.uuid();

/** The only way to the tables of an agency. The database hides everything that belongs to another one. */
export async function withAgency<T>(actor: Actor, work: (visit: Visit) => Promise<T>): Promise<T> {
  const userId = Id.parse(actor.userId);
  const agencyId = Id.parse(actor.agencyId);
  // First and on its own, so an operator's visit stays on record when the work fails.
  await actor.db.execute(sql`select log_operator_visit(${userId}, ${agencyId})`);
  return transact(actor.db, async (tx) => {
    const [entry] = await tx
      .select({ role: sql<Visit['role']>`member_role`, isOperator: sql<boolean>`operator` })
      .from(sql`enter_agency(${userId}, ${agencyId})`);
    if (!entry) throw new Refused('no-access');
    return work({ tx, userId, agencyId, ...entry });
  });
}

export const PAGE_SIZE = 50;
/** The id of the last row that was shown. Ids sort by time, so the next page holds older rows. */
export const Cursor = Id.optional();

export function page<T extends { id: string }>(rows: T[]): { items: T[]; nextCursor: string | null } {
  const items = rows.slice(0, PAGE_SIZE);
  return { items, nextCursor: rows.length > PAGE_SIZE ? (items.at(-1)?.id ?? null) : null };
}
