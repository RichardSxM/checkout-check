import { and, desc, eq, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { type Actor, Cursor, Id, PAGE_SIZE, page, Refused, withAgency } from './agency.server.ts';
import { endPermission } from './permissions.server.ts';
import { PLATFORMS, shops } from './schema/agency.ts';
import { lockActiveShop, stopScans } from './shop-guard.server.ts';

const Name = z.string().trim().min(1).max(200);
const NewShop = z.object({ name: Name, address: z.string().trim().max(2000), platform: z.enum(PLATFORMS).optional() });
const ChangedShop = NewShop.partial().extend({ shopId: Id, platform: z.enum(PLATFORMS).nullable().optional() });

/** Keeps only scheme, host and port, so the same shop is always written the same way. */
function toBaseUrl(address: string): string {
  const url = URL.parse(address);
  if (!url || !['http:', 'https:'].includes(url.protocol)) throw new Refused('invalid-address');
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

/** Another address is another site, so the permission for the old one ends and its scans stop. */
export async function updateShop(actor: Actor, input: z.input<typeof ChangedShop>) {
  const { shopId, name, address, platform } = ChangedShop.parse(input);
  const baseUrl = address === undefined ? undefined : toBaseUrl(address);
  return withAgency(actor, async (visit) => {
    const shop = await lockActiveShop(visit.tx, shopId);
    const values = { name: name ?? shop.name, baseUrl: baseUrl ?? shop.baseUrl, platform };
    const [updated] = await visit.tx.update(shops).set(values).where(eq(shops.id, shopId)).returning();
    if (updated.baseUrl !== shop.baseUrl) {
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
