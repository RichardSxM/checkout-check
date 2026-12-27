import { DrizzleQueryError, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { z } from 'zod';

export type Database = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type RefusalCode =
  | 'no-access'
  | 'not-found'
  | 'address-in-use'
  | 'address-blocked'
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

/**
 * A database error that is safe to log. The real one holds the query with everything that was typed in,
 * such as names and notes, so it is not kept as the cause either.
 */
export class DatabaseFailure extends Error {
  code: string | undefined;
  constraint: string | undefined;
  constructor({ code, constraint }: DatabaseReason) {
    super(`database error ${code ?? 'without a code'}${constraint ? ` on ${constraint}` : ''}`);
    this.name = 'DatabaseFailure';
    this.code = code;
    this.constraint = constraint;
  }
}

interface DatabaseReason {
  code?: string;
  constraint?: string;
}

/** Empty when the error did not come from the database. */
function databaseReason(error: unknown): DatabaseReason | undefined {
  // Drizzle puts the real error in "cause". One that only appears at the end of a transaction comes without Drizzle.
  if (error instanceof DrizzleQueryError) return (error.cause ?? {}) as DatabaseReason;
  return error instanceof Error && 'severity' in error ? (error as DatabaseReason) : undefined;
}

/** Runs the work in one transaction, and once more when two transactions waited for each other. */
export async function transact<T>(database: Database, work: (tx: Transaction) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await database.transaction(work, { isolationLevel: 'read committed' });
    } catch (error) {
      const reason = databaseReason(error);
      if (!reason) throw error;
      if (reason.code === DEADLOCK && attempt === 1) continue;
      const refusal = LIMITS[reason.constraint ?? ''];
      throw refusal ? new Refused(refusal) : new DatabaseFailure(reason);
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

/** Postgres cannot store a zero character. Also looks inside lists and objects. */
export const hasZeroCharacter = (value: unknown): boolean =>
  typeof value === 'string'
    ? value.includes('\0')
    : typeof value === 'object' && value !== null && Object.entries(value).flat().some(hasZeroCharacter);

/** Text that a person typed. */
export const typedText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((text) => !hasZeroCharacter(text), 'Has a zero character');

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
