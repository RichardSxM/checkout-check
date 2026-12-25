import { eq, sql } from 'drizzle-orm';
import { type Actor, type Database, Id, Refused, type Transaction, transact } from './agency.server.ts';
import { organization } from './schema/auth.ts';

/**
 * `withAgency` refuses a closed agency, and closing needs its own lock.
 * So these use database functions that check the person themselves.
 */
async function readAgency(tx: Transaction, agencyId: string) {
  const [agency] = await tx.select().from(organization).where(eq(organization.id, agencyId));
  return agency;
}

/** Only an owner. It disappears at once, its scans stop, and it can be restored for 30 days. */
export async function closeAgency(actor: Actor) {
  const [userId, agencyId] = [Id.parse(actor.userId), Id.parse(actor.agencyId)];
  return transact(actor.db, async (tx) => {
    const [row] = await tx
      .select({ closed: sql<boolean>`closed` })
      .from(sql`close_agency(${userId}, ${agencyId}) closed`);
    if (!row.closed) throw new Refused('no-access');
    return readAgency(tx, agencyId);
  });
}

export async function restoreAgency(actor: Actor) {
  const [userId, agencyId] = [Id.parse(actor.userId), Id.parse(actor.agencyId)];
  return transact(actor.db, async (tx) => {
    const [row] = await tx
      .select({ outcome: sql<'restored' | 'no-access' | 'too-late'>`outcome` })
      .from(sql`restore_agency(${userId}, ${agencyId}) outcome`);
    if (row.outcome !== 'restored') throw new Refused(row.outcome);
    return readAgency(tx, agencyId);
  });
}

/** An owner sees their own closed agencies, an operator sees all of them. */
export async function listClosedAgencies(database: Database, input: { userId: string }) {
  const userId = Id.parse(input.userId);
  return database
    .select({ id: sql<string>`agency_id`, name: sql<string>`agency_name`, daysLeft: sql<number>`days_left` })
    .from(sql`list_closed_agencies(${userId})`);
}
