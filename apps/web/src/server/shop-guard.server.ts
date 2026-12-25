import { and, eq, isNull, sql } from 'drizzle-orm';
import { Refused, type Transaction } from './agency.server.ts';
import { shops } from './schema/agency.ts';
import { type STOP_REASONS, scans } from './schema/scans.ts';

/** A shop that still counts. An archived one is treated as if it is not there. */
export async function findShop(tx: Transaction, shopId: string) {
  const [shop] = await tx
    .select()
    .from(shops)
    .where(and(eq(shops.id, shopId), isNull(shops.archivedAt)));
  if (!shop) throw new Refused('not-found');
  return shop;
}

/**
 * Everything that decides whether a scan may run takes this lock first, and always after the agency's.
 * So a withdrawal and a new scan wait for each other and cannot miss each other.
 */
export async function lockShop(tx: Transaction, shopId: string) {
  const [shop] = await tx.select().from(shops).where(eq(shops.id, shopId)).for('no key update');
  if (!shop) throw new Refused('not-found');
  return shop;
}

export async function lockActiveShop(tx: Transaction, shopId: string) {
  const shop = await lockShop(tx, shopId);
  if (shop.archivedAt) throw new Refused('archived');
  return shop;
}

/** The shop must be locked. A queued scan ends at once, a running one is asked to stop. */
export async function stopScans(tx: Transaction, shopId: string, stopReason: (typeof STOP_REASONS)[number]) {
  const now = sql`now()`;
  await tx
    .update(scans)
    .set({ status: 'cancelled', endedAt: now, stopReason })
    .where(and(eq(scans.shopId, shopId), eq(scans.status, 'queued')));
  await tx
    .update(scans)
    .set({ stopRequestedAt: now, stopReason })
    .where(and(eq(scans.shopId, shopId), eq(scans.status, 'running'), isNull(scans.stopRequestedAt)));
}
