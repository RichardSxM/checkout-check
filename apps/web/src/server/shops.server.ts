import { and, desc, eq, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { type Actor, Cursor, Id, PAGE_SIZE, page, Refused, typedText, withAgency } from './agency.server.ts';
import { blockAddress, endPermission, isBlockedAddress, permissionState } from './permissions.server.ts';
import { PLATFORMS, shops } from './schema/agency.ts';
import { lockActiveShop, lockShop, stopScans } from './shop-guard.server.ts';

const Name = typedText(200).min(1);
const NewShop = z.object({ name: Name, address: typedText(2000), platform: z.enum(PLATFORMS).optional() });
const ChangedShop = NewShop.partial().extend({ shopId: Id, platform: z.enum(PLATFORMS).nullable().optional() });

/** Keeps only scheme, host and port, so the same shop is always written the same way. */
function toBaseUrl(address: string): string {
  const url = URL.parse(address);
  if (!url || !['http:', 'https:'].includes(url.protocol)) throw new Refused('invalid-address');
  url.hostname = url.hostname.replace(/\.+$/, ''); // a dot at the end leads to the same site
  return url.origin;
}

export async function createShop(actor: Actor, input: z.input<typeof NewShop>) {
  const { name, address, platform } = NewShop.parse(input);
  const baseUrl = toBaseUrl(address);
  return withAgency(actor, async ({ tx, agencyId, userId }) => {
    const [shop] = await tx.insert(shops).values({ agencyId, name, baseUrl, platform, createdBy: userId }).returning();
    return shop;
  });
}

/**
 * Another address is another site, so the permission for the old one ends and its scans stop.
 * A client's no moves along with the shop. A shop without one cannot move to a blocked address,
 * because after a typing mistake the block would follow it back to its own address.
 */
export async function updateShop(actor: Actor, input: z.input<typeof ChangedShop>) {
  const { shopId, name, address, platform } = ChangedShop.parse(input);
  const baseUrl = address === undefined ? undefined : toBaseUrl(address);
  return withAgency(actor, async (visit) => {
    const shop = await lockActiveShop(visit.tx, shopId);
    const moves = baseUrl !== undefined && baseUrl !== shop.baseUrl;
    const wasBlocked = moves && (await permissionState(visit.tx, shop)).state === 'blocked';
    const values = { name: name ?? shop.name, baseUrl: baseUrl ?? shop.baseUrl, platform };
    const [updated] = await visit.tx.update(shops).set(values).where(eq(shops.id, shopId)).returning();
    if (moves) {
      // Only now, so "address in use" comes first and a withdrawal at the same moment is not missed.
      if (wasBlocked) await blockAddress(visit, updated);
      else if (await isBlockedAddress(visit.tx, updated.baseUrl)) throw new Refused('address-blocked');
      await endPermission(visit, shopId, 'address-changed');
      await stopScans(visit.tx, shopId, 'address-changed');
    }
    return updated;
  });
}

export async function listShops(actor: Actor, input: { cursor?: string } = {}) {
  const cursor = Cursor.parse(input.cursor);
  return withAgency(actor, async ({ tx }) =>
    page(
      await tx
        .select()
        .from(shops)
        .where(and(isNull(shops.archivedAt), cursor ? lt(shops.id, cursor) : undefined))
        .orderBy(desc(shops.id))
        .limit(PAGE_SIZE + 1),
    ),
  );
}

/** Only an owner. It disappears at once and can be restored for 30 days. */
export async function archiveShop(actor: Actor, input: { shopId: string }) {
  const shopId = Id.parse(input.shopId);
  return withAgency(actor, async ({ tx, userId, role }) => {
    if (role !== 'owner') throw new Refused('no-access');
    await lockActiveShop(tx, shopId);
    await stopScans(tx, shopId, 'shop-archived');
    const values = { archivedAt: sql`now()`, archivedBy: userId };
    const [shop] = await tx.update(shops).set(values).where(eq(shops.id, shopId)).returning();
    return shop;
  });
}

export async function restoreShop(actor: Actor, input: { shopId: string }) {
  const shopId = Id.parse(input.shopId);
  return withAgency(actor, async ({ tx, role, isOperator }) => {
    if (role !== 'owner' && !isOperator) throw new Refused('no-access');
    const { archivedAt } = await lockShop(tx, shopId);
    if (!archivedAt) throw new Refused('not-archived');
    const [shop] = await tx
      .update(shops)
      .set({ archivedAt: null, archivedBy: null })
      .where(and(eq(shops.id, shopId), canBeRestored))
      .returning();
    if (!shop) throw new Refused('too-late');
    return shop;
  });
}

const canBeRestored = sql`now() < restore_until(${shops.archivedAt})`;
const daysLeft = sql<number>`ceil(extract(epoch from restore_until(${shops.archivedAt}) - now()) / 86400)::integer`;

export async function listArchivedShops(actor: Actor, input: { cursor?: string } = {}) {
  const cursor = Cursor.parse(input.cursor);
  return withAgency(actor, async ({ tx }) => {
    const rows = await tx
      .select({ shop: shops, daysLeft })
      .from(shops)
      .where(and(isNotNull(shops.archivedAt), canBeRestored, cursor ? lt(shops.id, cursor) : undefined))
      .orderBy(desc(shops.id))
      .limit(PAGE_SIZE + 1);
    return page(rows.map((row) => ({ ...row.shop, daysLeft: row.daysLeft })));
  });
}
