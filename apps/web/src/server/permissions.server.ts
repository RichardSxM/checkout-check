import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { type Actor, Id, Refused, type Transaction, typedText, type Visit, withAgency } from './agency.server.ts';
import { addressBlocks, type END_REASONS, PERMISSION_KINDS, permissions, siteOf } from './schema/agency.ts';
import { findShop, lockActiveShop, stopScans } from './shop-guard.server.ts';

const NewPermission = z.object({
  shopId: Id,
  kind: z.enum(PERMISSION_KINDS),
  grantedByName: typedText(200).min(1),
  grantedOn: z.iso.date(),
  expiresOn: z.iso.date().optional(),
  note: typedText(2000).optional(),
});

/** Agencies and shops are Dutch, so a day starts and ends in Dutch time. */
const today = sql<string>`(now() at time zone 'Europe/Amsterdam')::date::text`;

type Permission = typeof permissions.$inferSelect;
export type PermissionState =
  /** The client said no. No scans at all, until a new permission is recorded. */
  | { state: 'blocked'; permission: null }
  /** Only scans that do not fill in a form. */
  | { state: 'none'; permission: null }
  | { state: Permission['kind']; permission: Permission };

/** Worked out each time and never stored, because a stored one would be wrong the day after an end date. */
export async function permissionState(
  tx: Transaction,
  shop: { id: string; baseUrl: string },
): Promise<PermissionState> {
  const [newest] = await tx
    .select({ permission: permissions, today })
    .from(permissions)
    .where(eq(permissions.shopId, shop.id))
    .orderBy(desc(permissions.number))
    .limit(1);
  if (newest?.permission.endReason === 'withdrawn' || (await isBlockedAddress(tx, shop.baseUrl))) {
    return { state: 'blocked', permission: null };
  }
  if (!newest) return { state: 'none', permission: null };
  const { permission } = newest;
  const valid = !permission.endedAt && (!permission.expiresOn || permission.expiresOn >= newest.today);
  return valid ? { state: permission.kind, permission } : { state: 'none', permission: null };
}

const activeBlocks = (baseUrl: string) =>
  and(eq(siteOf(addressBlocks.baseUrl), siteOf(baseUrl)), isNull(addressBlocks.liftedAt));

/** Counts blocks of archived shops too, or adding the same shop again would undo the client's no. */
export async function isBlockedAddress(tx: Transaction, baseUrl: string): Promise<boolean> {
  return (
    (await tx.select({ id: addressBlocks.id }).from(addressBlocks).where(activeBlocks(baseUrl)).limit(1)).length > 0
  );
}

/** The shop must be locked. Does nothing when this shop already blocks its address. */
export async function blockAddress({ tx, agencyId }: Visit, shop: { id: string; baseUrl: string }) {
  await tx.insert(addressBlocks).values({ agencyId, shopId: shop.id, baseUrl: shop.baseUrl }).onConflictDoNothing();
}

/** The shop must be locked. Gives false when there was nothing to end. */
export async function endPermission(
  { tx, userId }: Visit,
  shopId: string,
  endReason: (typeof END_REASONS)[number],
): Promise<boolean> {
  const ended = await tx
    .update(permissions)
    .set({ endedAt: sql`now()`, endedBy: userId, endReason })
    .where(and(eq(permissions.shopId, shopId), isNull(permissions.endedAt)))
    .returning({ id: permissions.id });
  return ended.length > 0;
}

export async function recordPermission(actor: Actor, input: z.input<typeof NewPermission>) {
  const values = NewPermission.parse(input);
  return withAgency(actor, async (visit) => {
    const { tx, agencyId, userId } = visit;
    const shop = await lockActiveShop(tx, values.shopId);
    const [day] = await tx.select({ today }).from(sql`(select 1) as one`);
    if (values.grantedOn > day.today) throw new Refused('date-in-future');
    if (values.expiresOn && values.expiresOn < day.today) throw new Refused('end-date-in-past');
    await endPermission(visit, shop.id, 'replaced');
    await tx.update(addressBlocks).set({ liftedAt: sql`now()` }).where(activeBlocks(shop.baseUrl));
    const [permission] = await tx
      .insert(permissions)
      .values({ ...values, agencyId, baseUrl: shop.baseUrl, recordedBy: userId })
      .returning();
    return permission;
  });
}

export async function withdrawPermission(actor: Actor, input: { shopId: string }) {
  const shopId = Id.parse(input.shopId);
  return withAgency(actor, async (visit) => {
    const shop = await lockActiveShop(visit.tx, shopId);
    if (!(await endPermission(visit, shopId, 'withdrawn'))) throw new Refused('nothing-to-withdraw');
    await blockAddress(visit, shop);
    await stopScans(visit.tx, shopId, 'permission-withdrawn');
    return newestPermission(visit.tx, shopId);
  });
}

async function newestPermission(tx: Transaction, shopId: string) {
  const [permission] = await tx
    .select()
    .from(permissions)
    .where(eq(permissions.shopId, shopId))
    .orderBy(desc(permissions.number))
    .limit(1);
  return permission;
}

/** What may be scanned now, and the full history as proof. */
export async function getPermissions(actor: Actor, input: { shopId: string }) {
  const shopId = Id.parse(input.shopId);
  return withAgency(actor, async ({ tx }) => {
    const shop = await findShop(tx, shopId);
    const { state } = await permissionState(tx, shop);
    const history = await tx
      .select()
      .from(permissions)
      .where(eq(permissions.shopId, shopId))
      .orderBy(desc(permissions.number));
    return { state, history };
  });
}
