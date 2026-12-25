import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { type Actor, Id, Refused, type Transaction, type Visit, withAgency } from './agency.server.ts';
import { type END_REASONS, PERMISSION_KINDS, permissions } from './schema/agency.ts';
import { findShop, lockActiveShop, stopScans } from './shop-guard.server.ts';

const NewPermission = z.object({
  shopId: Id,
  kind: z.enum(PERMISSION_KINDS),
  grantedByName: z.string().trim().min(1).max(200),
  grantedOn: z.iso.date(),
  expiresOn: z.iso.date().optional(),
  note: z.string().trim().max(2000).optional(),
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
  const newest = async (condition: ReturnType<typeof eq>) => {
    const [row] = await tx
      .select({ permission: permissions, today })
      .from(permissions)
      .where(condition)
      .orderBy(desc(permissions.number))
      .limit(1);
    return row;
  };
  const own = await newest(eq(permissions.shopId, shop.id));
  // Also looks at archived shops, or adding the same shop again would undo the client's no.
  const forAddress = await newest(eq(permissions.baseUrl, shop.baseUrl));

  if ([own, forAddress].some((row) => row?.permission.endReason === 'withdrawn')) {
    return { state: 'blocked', permission: null };
  }
  const valid = own && !own.permission.endedAt && (!own.permission.expiresOn || own.permission.expiresOn >= own.today);
  return valid ? { state: own.permission.kind, permission: own.permission } : { state: 'none', permission: null };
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
    await lockActiveShop(visit.tx, shopId);
    if (!(await endPermission(visit, shopId, 'withdrawn'))) throw new Refused('nothing-to-withdraw');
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
