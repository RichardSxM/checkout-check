import { and, desc, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { type Actor, Cursor, PAGE_SIZE, page, Refused, withAgency } from './agency.server.ts';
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
