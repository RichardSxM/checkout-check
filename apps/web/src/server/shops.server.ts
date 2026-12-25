import { and, desc, eq, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { type Actor, Cursor, PAGE_SIZE, page, Refused, type Transaction, withAgency } from './agency.server.ts';
import { PLATFORMS, shops } from './schema/agency.ts';

const Name = z.string().trim().min(1).max(200);
const NewShop = z.object({ name: Name, address: z.string().trim().max(2000), platform: z.enum(PLATFORMS).optional() });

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
