import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq, getTableName, inArray, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { transact } from '../../src/server/agency.server.ts';
import { closeAgency, listClosedAgencies, restoreAgency } from '../../src/server/closing.server.ts';
import { saveJourney } from '../../src/server/journeys.server.ts';
import { getPermissions, recordPermission, withdrawPermission } from '../../src/server/permissions.server.ts';
import { getScan, listScans, requestScan, saveScanResult, startScan } from '../../src/server/scans.server.ts';
import { operatorAccessLog, permissions, shops } from '../../src/server/schema/agency.ts';
import { member, organization, user } from '../../src/server/schema/auth.ts';
import { journeys, journeyVersions } from '../../src/server/schema/journeys.ts';
import { checkpoints, findings, scans } from '../../src/server/schema/scans.ts';
import { archiveShop, createShop, listArchivedShops, listShops, restoreShop } from '../../src/server/shops.server.ts';
import { denied, refused, t } from './database.ts';

const DAY = 86_400_000;
const ago = (days: number, extra = 0) => new Date(Date.now() - days * DAY + extra);
const steps = [
  { action: 'goto', path: '/' },
  { action: 'checkpoint', name: 'Home' },
];
const result = {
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

/** A shop with a row in every table: a permission, a journey, a finished, a running and a queued scan. */
async function fullShop() {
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
type FullShop = Awaited<ReturnType<typeof fullShop>>;

const TABLES = [shops, permissions, journeys, journeyVersions, scans, checkpoints, findings, operatorAccessLog];
const rowsLeft = (agencyId: string) =>
  t.asOwner(async (db) => {
    const counts: Record<string, number> = {};
    for (const table of TABLES as (PgTable & { agencyId: typeof shops.agencyId })[]) {
      counts[getTableName(table)] = await db.$count(table, eq(table.agencyId, agencyId));
    }
    return counts;
  });
const purge = () => t.asOwner((db) => db.execute(sql`select * from purge_expired()`));
const age = (table: 'shop' | 'agency', id: string, at: Date) =>
  t.asOwner(async (db) => {
    if (table === 'shop') await db.update(shops).set({ archivedAt: at }).where(eq(shops.id, id));
    else await db.update(organization).set({ closedAt: at }).where(eq(organization.id, id));
  });

async function assertStopped(s: FullShop, reason: string) {
  const [running, queued] = [await s.scan(s.running), await s.scan(s.queued)];
  assert.deepEqual(
    [running.status, running.stopReason, queued.status, queued.stopReason],
    ['running', reason, 'cancelled', reason],
  );
}

test('AC-16: an owner archives a shop, it disappears at once, and can come back', async () => {
  const s = await fullShop();
  const { shopId } = s;
  for (const actor of [s.member, s.operator])
    await assert.rejects(archiveShop(actor, { shopId }), refused('no-access'));
  await assert.rejects(restoreShop(s.owner, { shopId }), refused('not-archived'));
  await archiveShop(s.owner, { shopId });

  assert.deepEqual([(await listShops(s.member)).items, (await listScans(s.member)).items], [[], []]);
  await assert.rejects(getScan(s.member, { scanId: s.finished }), refused('not-found'));
  await assert.rejects(getPermissions(s.member, { shopId }), refused('not-found'));
  await assertStopped(s, 'shop-archived');
  assert.deepEqual(
    (await listArchivedShops(s.member)).items.map((x) => [x.id, x.daysLeft]),
    [[shopId, 30]],
  );

  await assert.rejects(restoreShop(s.member, { shopId }), refused('no-access'));
  const again = await createShop(s.member, { name: 'Nieuw', address: 'https://shop.test' });
  await assert.rejects(restoreShop(s.owner, { shopId }), refused('address-in-use'));
  await archiveShop(s.owner, { shopId: again.id });
  assert.equal((await restoreShop(s.operator, { shopId })).archivedAt, null);
  assert.equal((await getScan(s.member, { scanId: s.finished })).findings.length, 1);
});

test('AC-9: an archived shop that comes back does not lift a later withdrawal', async () => {
  const s = await fullShop();
  await archiveShop(s.owner, { shopId: s.shopId });
  const again = await createShop(s.member, { name: 'Nieuw', address: 'https://shop.test' });
  await recordPermission(s.member, {
    shopId: again.id,
    kind: 'own-site',
    grantedByName: 'Klant',
    grantedOn: '2026-01-01',
  });
  await withdrawPermission(s.member, { shopId: again.id });
  await archiveShop(s.owner, { shopId: again.id });
  await restoreShop(s.owner, { shopId: s.shopId });
  assert.equal((await getPermissions(s.member, { shopId: s.shopId })).state, 'blocked');
});

test('AC-16: after 30 days, and not before, a shop is deleted for good with everything below it', async () => {
  const [s, other] = [await fullShop(), await fullShop()];
  const before = await rowsLeft(other.id);
  assert.ok(
    Object.values(before).every((count) => count > 0),
    JSON.stringify(before),
  );
  await archiveShop(s.owner, { shopId: s.shopId });

  await age('shop', s.shopId, ago(30, 60_000));
  await purge();
  assert.equal((await listArchivedShops(s.member)).items[0].daysLeft, 1);
  await age('shop', s.shopId, ago(30));
  assert.deepEqual((await listArchivedShops(s.member)).items, []);
  await assert.rejects(restoreShop(s.owner, { shopId: s.shopId }), refused('too-late'));
  await purge();

  const { operator_access_log: visits, ...left } = await rowsLeft(s.id);
  assert.ok(
    Object.values(left).every((count) => count === 0),
    JSON.stringify(left),
  );
  assert.equal(visits, 1);
  assert.deepEqual(await rowsLeft(other.id), before);
});

test('AC-16: an owner closes the agency, nobody can enter it, and an owner or operator restores it', async () => {
  const s = await fullShop();
  for (const actor of [s.member, s.operator]) await assert.rejects(closeAgency(actor), refused('no-access'));
  assert.equal((await closeAgency(s.owner)).closedBy, s.owner.userId);
  await assertStopped(s, 'agency-closed');
  for (const actor of [s.owner, s.member, s.operator]) await assert.rejects(listShops(actor), refused('no-access'));
  assert.equal((await saveScanResult(t.db, { scanId: s.running, result })).status, 'partial');

  const own = (userId: string) => listClosedAgencies(t.db, { userId });
  assert.deepEqual(await own(s.owner.userId), [{ id: s.id, name: 'Bureau', daysLeft: 30 }]);
  assert.deepEqual(await own(s.member.userId), []);
  assert.ok((await own(s.operator.userId)).some((agency) => agency.id === s.id));

  await assert.rejects(restoreAgency(s.member), refused('no-access'));
  await restoreAgency(s.owner);
  await assert.rejects(restoreAgency(s.owner), refused('no-access')); // it is open
  assert.equal((await listShops(s.member)).items.length, 1);
  await closeAgency(s.owner);
  assert.equal((await restoreAgency(s.operator)).closedAt, null);
});

test('AC-16: after 30 days a closed agency is deleted for good, and the people stay', async () => {
  const [s, other] = [await fullShop(), await fullShop()];
  const before = await rowsLeft(other.id);
  await closeAgency(s.owner);
  await age('agency', s.id, ago(30, 60_000));
  await purge();
  assert.equal((await listClosedAgencies(t.db, { userId: s.owner.userId }))[0].daysLeft, 1);
  await age('agency', s.id, ago(30));
  await assert.rejects(restoreAgency(s.owner), refused('too-late'));
  await purge();

  assert.ok(Object.values(await rowsLeft(s.id)).every((count) => count === 0));
  assert.deepEqual(await rowsLeft(other.id), before);
  assert.equal(await t.db.$count(user, inArray(user.id, [s.owner.userId, s.member.userId])), 2);
  await t.db.delete(user).where(eq(user.id, s.owner.userId)); // no longer the last owner of anything
  await assert.rejects(t.db.execute(sql`select * from purge_expired()`), denied(/permission denied/));
});

test('AC-17: a deleted person disappears from scans and permissions, the client who gave permission stays', async () => {
  const s = await fullShop();
  await withdrawPermission(s.member, { shopId: s.shopId });
  await t.db.delete(user).where(eq(user.id, s.member.userId));
  const { history } = await getPermissions(s.owner, { shopId: s.shopId });
  assert.deepEqual([history[0].recordedBy, history[0].endedBy], [null, null]);
  assert.deepEqual([history[0].grantedByName, history[0].endReason], ['Klant Voorbeeld', 'withdrawn']);
  const { scan } = await getScan(s.owner, { scanId: s.finished });
  assert.deepEqual([scan.requestedBy, scan.status], [null, 'finished']);
});

test('AC-18: an agency keeps an owner, also when it is closed', async () => {
  const s = await fullShop();
  const leave = () => transact(t.db, (tx) => tx.delete(user).where(eq(user.id, s.owner.userId)));
  const demote = () =>
    transact(t.db, (tx) => tx.update(member).set({ role: 'member' }).where(eq(member.userId, s.owner.userId)));
  await assert.rejects(leave(), refused('last-owner'));
  await assert.rejects(demote(), refused('last-owner'));
  await closeAgency(s.owner);
  await assert.rejects(leave(), refused('last-owner'));
  await restoreAgency(s.owner);

  await t.db.update(member).set({ role: 'owner' }).where(eq(member.userId, s.member.userId));
  await leave();
  assert.equal((await listShops(s.member)).items.length, 1);
});
