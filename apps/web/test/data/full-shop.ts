import { eq, getTableName } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { withAgency } from '../../src/server/agency.server.ts';
import { saveJourney } from '../../src/server/journeys.server.ts';
import { recordPermission } from '../../src/server/permissions.server.ts';
import { requestScan, saveScanResult, startScan } from '../../src/server/scans.server.ts';
import { addressBlocks, operatorAccessLog, permissions, shops } from '../../src/server/schema/agency.ts';
import { journeys, journeyVersions } from '../../src/server/schema/journeys.ts';
import { checkpoints, findings, scans } from '../../src/server/schema/scans.ts';
import { createShop } from '../../src/server/shops.server.ts';
import { t } from './database.ts';

const steps = [
  { action: 'goto', path: '/' },
  { action: 'checkpoint', name: 'Home' },
];
export const result = {
  journey: 'Kijken',
  baseUrl: 'https://shop.test',
  startedAt: new Date().toISOString(),
  completed: true,
  checkpoints: [
    { name: 'Home', url: 'https://shop.test/', title: 'Home', screenshot: '', tabStops: 1, tabLimitReached: false },
  ],
  findings: [
    {
      checkpoint: 'Home',
      rule: 'image-alt',
      criteria: ['1.1.1'],
      title: 'Afbeelding zonder tekst',
      fix: 'Voeg een tekst toe',
      severity: 'serious' as const,
      certainty: 'detected' as const,
      wcag22Only: false,
      elements: [],
    },
  ],
};

/** A shop with a row in every table: a permission, a block on an earlier address, a journey, a finished, a running and a queued scan. */
export async function fullShop() {
  const agency = await t.agency();
  const operator = { ...(await t.agency()).member, agencyId: agency.id };
  await t.makeOperator(operator.userId);
  const { member: person } = agency;
  const { id: shopId } = await createShop(person, { name: 'Theepotten', address: 'https://shop.test' });
  await recordPermission(person, {
    shopId,
    kind: 'own-site',
    grantedByName: 'Klant Voorbeeld',
    grantedOn: '2026-01-01',
  });
  await withAgency(person, ({ tx }) =>
    tx.insert(addressBlocks).values({ agencyId: agency.id, shopId, baseUrl: 'https://eerder.test' }),
  );
  const request = async (name: string) => {
    const { journey } = await saveJourney(operator, { shopId, name, steps });
    return (await requestScan(person, { journeyId: journey.id })).scan.id;
  };
  const [finished, running, queued] = [await request('Een'), await request('Twee'), await request('Drie')];
  for (const scanId of [finished, running]) await startScan(t.db, { scanId });
  await saveScanResult(t.db, { scanId: finished, result });
  const scan = (id: string) => t.asOwner(async (db) => (await db.select().from(scans).where(eq(scans.id, id)))[0]);
  return { ...agency, operator, shopId, finished, running, queued, scan };
}
export type FullShop = Awaited<ReturnType<typeof fullShop>>;

const TABLES = [
  shops,
  permissions,
  addressBlocks,
  journeys,
  journeyVersions,
  scans,
  checkpoints,
  findings,
  operatorAccessLog,
];
export const rowsLeft = (agencyId: string) =>
  t.asOwner(async (db) => {
    const counts: Record<string, number> = {};
    for (const table of TABLES as (PgTable & { agencyId: typeof shops.agencyId })[]) {
      counts[getTableName(table)] = await db.$count(table, eq(table.agencyId, agencyId));
    }
    return counts;
  });
