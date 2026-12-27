import type { ScanResult } from '@checkout-check/scanner/types.ts';
import { and, asc, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  type Actor,
  Cursor,
  type Database,
  Id,
  PAGE_SIZE,
  page,
  Refused,
  type Transaction,
  transact,
  withAgency,
} from './agency.server.ts';
import { permissionState } from './permissions.server.ts';
import { shops } from './schema/agency.ts';
import { journeys, journeyVersions } from './schema/journeys.ts';
import { CERTAINTIES, checkpoints, findings, SEVERITIES, type STOP_REASONS, scans } from './schema/scans.ts';
import { findShop, lockActiveShop, lockShop } from './shop-guard.server.ts';

/** Puts a scan in the queue. When one is already queued or running, that one comes back instead. */
export async function requestScan(actor: Actor, input: { journeyId: string }) {
  const journeyId = Id.parse(input.journeyId);
  return withAgency(actor, async ({ tx, agencyId, userId }) => {
    const [journey] = await tx
      .select()
      .from(journeys)
      .where(and(eq(journeys.id, journeyId), isNull(journeys.archivedAt)));
    if (!journey) throw new Refused('not-found');
    const shop = await lockActiveShop(tx, journey.shopId);

    const { state, permission } = await permissionState(tx, shop);
    if (state === 'blocked') throw new Refused('blocked');
    const [current] = await tx
      .select()
      .from(scans)
      .where(and(eq(scans.journeyId, journeyId), inArray(scans.status, ['queued', 'running'])));
    if (current) return { scan: current, isNew: false };

    const [version] = await tx
      .select()
      .from(journeyVersions)
      .where(eq(journeyVersions.journeyId, journeyId))
      .orderBy(desc(journeyVersions.number))
      .limit(1);
    if (!version) throw new Refused('not-found');
    if (version.fillsForms && !permission) throw new Refused('permission-needed');

    const [scan] = await tx
      .insert(scans)
      .values({
        agencyId,
        shopId: shop.id,
        journeyId,
        journeyVersionId: version.id,
        permissionId: permission?.id,
        baseUrl: shop.baseUrl,
        requestedBy: userId,
      })
      .returning();
    return { scan, isNew: true };
  });
}

/** For the scan job, which has no person. Feature 7 decides how the job proves which scan it is. */
async function withScan<T>(
  database: Database,
  scanId: string,
  work: (context: {
    tx: Transaction;
    agencyClosed: boolean;
    shop: Awaited<ReturnType<typeof lockShop>>;
    scan: typeof scans.$inferSelect;
  }) => Promise<T>,
): Promise<T> {
  return transact(database, async (tx) => {
    const [entry] = await tx.select({ closed: sql<boolean>`closed` }).from(sql`enter_scan(${scanId})`);
    if (!entry) throw new Refused('not-found');
    const read = async () => (await tx.select().from(scans).where(eq(scans.id, scanId)))[0];
    const found = await read();
    if (!found) throw new Refused('not-found');
    const shop = await lockShop(tx, found.shopId);
    // Read again, because it can have changed while we waited for the lock.
    return work({ tx, agencyClosed: entry.closed, shop, scan: await read() });
  });
}

/** Checks everything once more, because time passes in the queue. Gives back a running or a cancelled scan. */
export async function startScan(database: Database, input: { scanId: string }) {
  const scanId = Id.parse(input.scanId);
  return withScan(database, scanId, async ({ tx, agencyClosed, shop, scan }) => {
    if (scan.status !== 'queued') throw new Refused('not-queued');
    const { state, permission } = await permissionState(tx, shop);
    const [version] = await tx.select().from(journeyVersions).where(eq(journeyVersions.id, scan.journeyVersionId));

    let stopReason: (typeof STOP_REASONS)[number] | undefined;
    if (agencyClosed) stopReason = 'agency-closed';
    else if (shop.archivedAt) stopReason = 'shop-archived';
    else if (state === 'blocked') stopReason = 'permission-withdrawn';
    else if (shop.baseUrl !== scan.baseUrl) stopReason = 'address-changed';
    else if (version.fillsForms && !permission) stopReason = 'permission-expired';

    const now = sql`now()`;
    const [updated] = await tx
      .update(scans)
      .set(
        stopReason
          ? { status: 'cancelled', endedAt: now, stopReason }
          : { status: 'running', startedAt: now, permissionId: permission?.id ?? null },
      )
      .where(eq(scans.id, scanId))
      .returning();
    return updated;
  });
}

/**
 * Text from someone else's website. Postgres refuses a zero character and half an emoji,
 * and one odd character must not make a whole scan impossible to save.
 */
const PageText = z.string().transform((text) => text.replaceAll('\0', '').toWellFormed());

const Result = z.object({
  completed: z.boolean(),
  error: PageText.optional(),
  checkpoints: z.array(
    z.object({
      name: PageText,
      url: PageText,
      title: PageText,
      tabStops: z.int().min(0),
      tabLimitReached: z.boolean(),
    }),
  ),
  findings: z.array(
    z.object({
      checkpoint: PageText,
      rule: PageText,
      criteria: z.array(PageText),
      title: PageText,
      fix: PageText,
      severity: z.enum(SEVERITIES),
      certainty: z.enum(CERTAINTIES),
      wcag22Only: z.boolean(),
      helpUrl: PageText.optional(),
      elements: z.array(z.object({ selector: PageText, html: PageText, detail: PageText.optional() })),
    }),
  ),
});

/** Saves everything or nothing, and only once. A scan that was asked to stop never counts as finished. */
export async function saveScanResult(database: Database, input: { scanId: string; result: ScanResult }) {
  const scanId = Id.parse(input.scanId);
  const result = Result.parse(input.result);
  return withScan(database, scanId, async ({ tx, scan }) => {
    const { agencyId } = scan;
    const finished = result.completed && !scan.stopRequestedAt;
    const [saved] = await tx
      .update(scans)
      .set({
        status: finished ? 'finished' : result.checkpoints.length > 0 ? 'partial' : 'failed',
        endedAt: sql`now()`,
        error: finished ? null : result.error,
      })
      .where(and(eq(scans.id, scanId), eq(scans.status, 'running')))
      .returning();
    if (!saved) throw new Refused('not-running');

    const rows = result.checkpoints.map((c, position) => ({ ...c, agencyId, scanId, position }));
    const places = rows.length > 0 ? await tx.insert(checkpoints).values(rows).returning() : [];
    const idByName = new Map(places.map((c) => [c.name, c.id]));
    if (result.findings.length > 0) {
      await tx.insert(findings).values(
        result.findings.map(({ checkpoint: location, ...finding }, position) => ({
          ...finding,
          agencyId,
          scanId,
          position,
          location,
          checkpointId: idByName.get(location),
        })),
      );
    }
    return saved;
  });
}

/** All scans of the agency, or of one shop. Scans of an archived shop are hidden. */
export async function listScans(actor: Actor, input: { shopId?: string; cursor?: string } = {}) {
  const { shopId, cursor } = z.object({ shopId: Id.optional(), cursor: Cursor }).parse(input);
  return withAgency(actor, async ({ tx }) => {
    if (shopId) await findShop(tx, shopId);
    const rows = await tx
      .select({ scan: scans })
      .from(scans)
      .innerJoin(shops, eq(shops.id, scans.shopId))
      .where(
        and(
          isNull(shops.archivedAt),
          shopId ? eq(scans.shopId, shopId) : undefined,
          cursor ? lt(scans.id, cursor) : undefined,
        ),
      )
      .orderBy(desc(scans.id))
      .limit(PAGE_SIZE + 1);
    return page(rows.map((row) => row.scan));
  });
}

export async function getScan(actor: Actor, input: { scanId: string }) {
  const scanId = Id.parse(input.scanId);
  return withAgency(actor, async ({ tx }) => {
    const [scan] = await tx.select().from(scans).where(eq(scans.id, scanId));
    if (!scan) throw new Refused('not-found');
    await findShop(tx, scan.shopId);
    return {
      scan,
      checkpoints: await tx
        .select()
        .from(checkpoints)
        .where(eq(checkpoints.scanId, scanId))
        .orderBy(asc(checkpoints.position)),
      findings: await tx.select().from(findings).where(eq(findings.scanId, scanId)).orderBy(asc(findings.position)),
    };
  });
}
