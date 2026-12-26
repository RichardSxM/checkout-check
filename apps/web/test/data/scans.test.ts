import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { demoJourney, startDemoShop } from '@checkout-check/scanner/demo-shop.ts';
import { parseJourney } from '@checkout-check/scanner/journey.ts';
import { scan as runScan } from '@checkout-check/scanner/scanner.ts';
import type { Finding, ScanResult } from '@checkout-check/scanner/types.ts';
import { eq } from 'drizzle-orm';
import { withAgency } from '../../src/server/agency.server.ts';
import { listJourneys, saveJourney } from '../../src/server/journeys.server.ts';
import { getPermissions, recordPermission, withdrawPermission } from '../../src/server/permissions.server.ts';
import { getScan, listScans, requestScan, saveScanResult, startScan } from '../../src/server/scans.server.ts';
import { permissions, shops } from '../../src/server/schema/agency.ts';
import { organization } from '../../src/server/schema/auth.ts';
import { journeys } from '../../src/server/schema/journeys.ts';
import { scans } from '../../src/server/schema/scans.ts';
import { archiveShop, createShop, listArchivedShops, updateShop } from '../../src/server/shops.server.ts';
import { failed, refused, TRIGGER, t } from './database.ts';

const given = { kind: 'written-permission', grantedByName: 'Klant Voorbeeld', grantedOn: '2026-01-01' } as const;
const { steps } = demoJourney('https://shop.test', 'good');

/** A shop with one journey that fills in a form and one that does not. */
async function shopWithJourneys(address = 'https://shop.test') {
  const agency = await t.agency();
  const operator = { ...(await t.agency()).member, agencyId: agency.id };
  await t.makeOperator(operator.userId);
  const shop = await createShop(agency.member, { name: 'Theepotten', address });
  const save = async (name: string, chosen: unknown[]) =>
    (await saveJourney(operator, { shopId: shop.id, name, steps: chosen })).journey.id;
  const [form, simple] = [await save('Met formulier', steps), await save('Zonder formulier', steps.slice(0, 2))];
  const { member } = agency;
  const start = async (journeyId: string) => {
    const { scan } = await requestScan(member, { journeyId });
    return startScan(t.db, { scanId: scan.id });
  };
  return {
    ...agency,
    operator,
    shop,
    form,
    simple,
    start,
    allow: () => recordPermission(member, { ...given, shopId: shop.id }),
    read: async (scanId: string) => (await getScan(member, { scanId })).scan,
  };
}

const finding: Finding = {
  checkpoint: 'Productpagina',
  rule: 'image-alt',
  criteria: ['1.1.1'],
  title: 'Afbeelding zonder tekst',
  fix: 'Voeg een tekst toe',
  severity: 'serious',
  certainty: 'detected',
  wcag22Only: false,
  elements: [{ selector: 'img', html: '<img>' }],
};
const checkpoint = {
  name: 'Productpagina',
  url: 'https://shop.test/',
  title: 'Theepot',
  tabStops: 3,
  tabLimitReached: false,
};
const result = (change: Partial<ScanResult> = {}): ScanResult => ({
  journey: 'Bestellen',
  baseUrl: 'https://shop.test',
  startedAt: new Date().toISOString(),
  completed: true,
  checkpoints: [{ ...checkpoint, screenshot: 'stap-1.jpg' }],
  findings: [finding],
  ...change,
});

test('AC-8, AC-9: what may be scanned follows the permission at every step', async () => {
  const s = await shopWithJourneys();
  const request = (journeyId: string) => requestScan(s.member, { journeyId });
  const finish = async (journeyId: string) => {
    const scan = await s.start(journeyId);
    await saveScanResult(t.db, { scanId: scan.id, result: result() });
    return scan;
  };

  await assert.rejects(request(s.form), refused('permission-needed'));
  assert.equal((await finish(s.simple)).permissionId, null);

  const { id } = await s.allow();
  assert.equal((await finish(s.form)).permissionId, id);

  await t.asOwner((db) =>
    db.update(permissions).set({ grantedOn: '2025-01-01', expiresOn: '2025-02-01' }).where(eq(permissions.id, id)),
  );
  await assert.rejects(request(s.form), refused('permission-needed'));
  await finish(s.simple);

  await withdrawPermission(s.member, { shopId: s.shop.id });
  for (const journey of [s.form, s.simple]) await assert.rejects(request(journey), refused('blocked'));
  await s.allow();
  await finish(s.form);
});

test('AC-10: a withdrawal cancels a queued scan and asks a running one to stop', async () => {
  const s = await shopWithJourneys();
  await s.allow();
  const running = await s.start(s.form);
  const { scan: queued } = await requestScan(s.member, { journeyId: s.simple });
  await withdrawPermission(s.member, { shopId: s.shop.id });

  const [stopped, cancelled] = [await s.read(running.id), await s.read(queued.id)];
  assert.deepEqual([stopped.status, stopped.stopReason], ['running', 'permission-withdrawn']);
  assert.ok(stopped.stopRequestedAt);
  assert.deepEqual([cancelled.status, cancelled.stopReason], ['cancelled', 'permission-withdrawn']);
  assert.ok(cancelled.endedAt);
  await assert.rejects(startScan(t.db, { scanId: queued.id }), refused('not-queued'));

  // The scanner did not notice in time and says it completed.
  const saved = await saveScanResult(t.db, { scanId: running.id, result: result() });
  assert.deepEqual([saved.status, saved.stopReason], ['partial', 'permission-withdrawn']);
});

test('AC-11: another address ends the permission and stops the scans, another name does not', async () => {
  const s = await shopWithJourneys();
  await s.allow();
  const running = await s.start(s.form);
  const { scan: queued } = await requestScan(s.member, { journeyId: s.simple });
  const state = async () => (await getPermissions(s.member, { shopId: s.shop.id })).state;

  await updateShop(s.member, { shopId: s.shop.id, name: 'Nieuwe naam', address: 'https://SHOP.test/winkel' });
  assert.deepEqual([await state(), (await s.read(queued.id)).status], ['written-permission', 'queued']);

  await updateShop(s.member, { shopId: s.shop.id, address: 'https://nieuw.test' });
  assert.equal(await state(), 'none');
  const { history } = await getPermissions(s.member, { shopId: s.shop.id });
  assert.equal(history[0].endReason, 'address-changed');
  assert.equal((await s.read(running.id)).stopReason, 'address-changed');
  assert.deepEqual(
    [(await s.read(queued.id)).status, (await s.read(queued.id)).baseUrl],
    ['cancelled', 'https://shop.test'],
  );

  const other = await createShop(s.member, { name: 'Andere', address: 'https://andere.test' });
  await assert.rejects(
    updateShop(s.member, { shopId: other.id, address: 'https://nieuw.test' }),
    refused('address-in-use'),
  );
});

test('AC-9: a blocked shop stays blocked at another address', async () => {
  const s = await shopWithJourneys();
  await s.allow();
  await withdrawPermission(s.member, { shopId: s.shop.id });
  await updateShop(s.member, { shopId: s.shop.id, address: 'https://nieuw.test' });
  await assert.rejects(requestScan(s.member, { journeyId: s.simple }), refused('blocked'));
});

test('a permission that expires in the queue stops only the scan that needs it', async () => {
  const s = await shopWithJourneys();
  const { id } = await s.allow();
  const form = await requestScan(s.member, { journeyId: s.form });
  const simple = await requestScan(s.member, { journeyId: s.simple });
  await t.asOwner((db) =>
    db.update(permissions).set({ grantedOn: '2025-01-01', expiresOn: '2025-02-01' }).where(eq(permissions.id, id)),
  );
  const [a, b] = [await startScan(t.db, { scanId: form.scan.id }), await startScan(t.db, { scanId: simple.scan.id })];
  assert.deepEqual([a.status, a.stopReason], ['cancelled', 'permission-expired']);
  assert.deepEqual([b.status, b.permissionId], ['running', null]);
});

test('AC-14: a second request gives back the scan that is already queued or running', async () => {
  const s = await shopWithJourneys();
  const first = await requestScan(s.member, { journeyId: s.simple });
  const second = await requestScan(s.owner, { journeyId: s.simple });
  assert.deepEqual([first.isNew, second.isNew, second.scan.id], [true, false, first.scan.id]);
  await startScan(t.db, { scanId: first.scan.id });
  assert.equal((await requestScan(s.owner, { journeyId: s.simple })).isNew, false);
  await saveScanResult(t.db, { scanId: first.scan.id, result: result() });
  assert.equal((await requestScan(s.owner, { journeyId: s.simple })).isNew, true);

  const { id: _, ...copy } = first.scan;
  await assert.rejects(
    withAgency(s.member, ({ tx }) => tx.insert(scans).values(copy)),
    failed('23505', 'scans_one_active'),
  );
});

test('AC-13: a scan keeps its version, and cannot mix two shops', async () => {
  const s = await shopWithJourneys();
  await s.allow();
  const { scan } = await requestScan(s.member, { journeyId: s.simple });
  const changed = await saveJourney(s.operator, { shopId: s.shop.id, journeyId: s.simple, name: 'Nieuw', steps });
  assert.notEqual((await startScan(t.db, { scanId: scan.id })).journeyVersionId, changed.version.id);

  const other = await createShop(s.member, { name: 'Andere', address: 'https://andere.test' });
  const { id: _, ...copy } = scan;
  for (const [mix, limit] of [
    [{ shopId: other.id }, 'scans_journey_fk'],
    [{ journeyId: s.form }, 'scans_journey_version_fk'],
  ] as const) {
    await assert.rejects(
      withAgency(s.member, ({ tx }) =>
        tx.insert(scans).values({ ...copy, status: 'cancelled', endedAt: new Date(), permissionId: null, ...mix }),
      ),
      failed('23503', limit),
    );
  }
});

test('AC-15: a result is saved once, completely or not at all, and never better than it was', async () => {
  const s = await shopWithJourneys();
  const save = async (change: Partial<ScanResult>) => {
    const { id } = await s.start(s.simple);
    await saveScanResult(t.db, { scanId: id, result: result(change) });
    return getScan(s.member, { scanId: id });
  };
  const partial = await save({ completed: false, error: 'Stap 3 (click): knop niet gevonden' });
  assert.deepEqual([partial.scan.status, partial.scan.error], ['partial', 'Stap 3 (click): knop niet gevonden']);
  const early = await save({ completed: false, error: 'Stap 1 (goto): geen antwoord', checkpoints: [] });
  assert.deepEqual([early.scan.status, early.findings.length], ['failed', 1]); // kept, without a page
  assert.equal(early.findings[0].checkpointId, null);

  await assert.rejects(saveScanResult(t.db, { scanId: early.scan.id, result: result() }), refused('not-running'));
  const reopen = (values: object) => withAgency(s.member, ({ tx }) => tx.update(scans).set(values));
  await assert.rejects(reopen({ status: 'queued', endedAt: null }), failed(TRIGGER));

  const { scan: queued } = await requestScan(s.member, { journeyId: s.simple });
  await assert.rejects(saveScanResult(t.db, { scanId: queued.id, result: result() }), refused('not-running'));
  const straightToEnd = withAgency(s.member, ({ tx }) =>
    tx.update(scans).set({ status: 'finished', endedAt: new Date() }).where(eq(scans.id, queued.id)),
  );
  await assert.rejects(straightToEnd, failed(TRIGGER));

  // The database refuses this number after the status was already changed, so nothing may stay behind.
  await startScan(t.db, { scanId: queued.id });
  const broken = result({ checkpoints: [{ ...checkpoint, screenshot: '', tabStops: 3_000_000_000 }] });
  await assert.rejects(saveScanResult(t.db, { scanId: queued.id, result: broken }), failed('22003'));
  assert.equal((await s.read(queued.id)).status, 'running');
});

test('odd characters from a website do not stop a result from being saved', async () => {
  const s = await shopWithJourneys();
  const { id } = await s.start(s.simple);
  const elements = [{ selector: 'p', html: 'halve emoji \ud83d en nul \0' }];
  await saveScanResult(t.db, { scanId: id, result: result({ findings: [{ ...finding, title: 'a\0b', elements }] }) });
  const saved = await getScan(s.member, { scanId: id });
  assert.equal(saved.findings[0].title, 'ab');
  assert.equal(saved.findings[0].elements[0].html, 'halve emoji \ufffd en nul ');
});

test('AC-1: scans and results of another agency are not found', async () => {
  const [s, other] = [await shopWithJourneys(), await shopWithJourneys()];
  const { id } = await s.start(s.simple);
  await saveScanResult(t.db, { scanId: id, result: result() });
  await assert.rejects(getScan(other.member, { scanId: id }), refused('not-found'));
  await assert.rejects(requestScan(other.member, { journeyId: s.simple }), refused('not-found'));
  await assert.rejects(listScans(other.member, { shopId: s.shop.id }), refused('not-found'));
  assert.deepEqual((await listScans(other.member)).items, []);
  assert.deepEqual(
    (await listScans(s.member)).items.map((scan) => scan.id),
    [id],
  );
});

test('AC-15: a scan that ends after its agency closed is still saved', async () => {
  const s = await shopWithJourneys();
  const { id } = await s.start(s.simple);
  const close = (closedAt: Date | null) =>
    t.asOwner((db) => db.update(organization).set({ closedAt }).where(eq(organization.id, s.id)));
  await close(new Date());
  await saveScanResult(t.db, { scanId: id, result: result() });
  await close(null);
  assert.equal((await s.read(id)).status, 'finished');
});

test('AC-13, AC-15: a real scan of the demo shop reads back exactly as the scanner found it', async () => {
  const demo = await startDemoShop();
  const dir = await mkdtemp(join(tmpdir(), 'checkout-check-'));
  try {
    const s = await shopWithJourneys(demo.url);
    const { permission, ...journey } = demoJourney(demo.url, 'bad');
    await recordPermission(s.member, { ...given, shopId: s.shop.id, kind: 'own-site' });
    const saved = await saveJourney(s.operator, { ...journey, shopId: s.shop.id });
    const { id, baseUrl } = await s.start(saved.journey.id);
    const { version } = saved;
    const found = await runScan(parseJourney({ name: journey.name, baseUrl, permission, steps: version.steps }), dir);
    assert.equal(found.error, undefined);
    await saveScanResult(t.db, { scanId: id, result: found });

    const back = await getScan(s.member, { scanId: id });
    assert.deepEqual(
      [back.scan.status, back.scan.baseUrl, back.scan.journeyVersionId],
      ['finished', demo.url, version.id],
    );
    assert.ok(found.findings.length > 5);
    const names = new Map(back.checkpoints.map((c) => [c.id, c.name]));
    const again = back.findings.map((f) => {
      if (f.checkpointId) assert.equal(names.get(f.checkpointId), f.location);
      const { id: _i, agencyId: _a, scanId: _s, checkpointId: _c, position: _p, location, helpUrl, ...rest } = f;
      return { ...rest, checkpoint: location, ...(helpUrl && { helpUrl }) };
    });
    assert.deepEqual(again, JSON.parse(JSON.stringify(found.findings)));
    assert.deepEqual(
      back.checkpoints.map((c) => [c.name, c.tabStops]),
      found.checkpoints.map((c) => [c.name, c.tabStops]),
    );
    await assert.rejects(saveScanResult(t.db, { scanId: id, result: found }), refused('not-running'));
  } finally {
    await demo.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('AC-9, AC-11, AC-16: a queued scan is checked once more when it starts', async () => {
  // Written straight to the table, as if the action itself had missed this scan.
  type Change = (s: Awaited<ReturnType<typeof shopWithJourneys>>) => Promise<unknown>;
  const now = new Date();
  const missed: Record<string, Change> = {
    'agency-closed': (s) => t.db.update(organization).set({ closedAt: now }).where(eq(organization.id, s.id)),
    'shop-archived': (s) => t.db.update(shops).set({ archivedAt: now }).where(eq(shops.id, s.shop.id)),
    'address-changed': (s) => t.db.update(shops).set({ baseUrl: 'https://n.test' }).where(eq(shops.id, s.shop.id)),
    'permission-withdrawn': (s) =>
      t.db.update(permissions).set({ endedAt: now, endReason: 'withdrawn' }).where(eq(permissions.shopId, s.shop.id)),
  };
  for (const [reason, change] of Object.entries(missed)) {
    const s = await shopWithJourneys();
    await s.allow();
    const { scan } = await requestScan(s.member, { journeyId: s.simple });
    await t.asOwner(() => change(s));
    const started = await startScan(t.db, { scanId: scan.id });
    assert.deepEqual([started.status, started.stopReason, started.startedAt], ['cancelled', reason, null]);
    assert.ok(started.endedAt);
  }
});

test('AC-16: an archived shop or journey takes no new work', async () => {
  const s = await shopWithJourneys();
  await t.asOwner((db) => db.update(journeys).set({ archivedAt: new Date() }).where(eq(journeys.id, s.simple)));
  await assert.rejects(requestScan(s.member, { journeyId: s.simple }), refused('not-found'));
  await s.allow();
  await archiveShop(s.owner, { shopId: s.shop.id });
  await assert.rejects(requestScan(s.member, { journeyId: s.form }), refused('archived'));
  await assert.rejects(updateShop(s.member, { shopId: s.shop.id, name: 'x' }), refused('archived'));
  await assert.rejects(saveJourney(s.operator, { shopId: s.shop.id, name: 'x', steps }), refused('archived'));
});

test('a scan that does not exist is not found', async () => {
  const s = await shopWithJourneys();
  const scanId = randomUUID();
  await assert.rejects(getScan(s.member, { scanId }), refused('not-found'));
  await assert.rejects(startScan(t.db, { scanId }), refused('not-found'));
  await assert.rejects(saveScanResult(t.db, { scanId, result: result() }), refused('not-found'));
});

test('the next page of journeys, scans and archived shops holds only older ones', async () => {
  const s = await shopWithJourneys();
  const other = await createShop(s.member, { name: 'Andere', address: 'https://andere.test' });
  const older = await requestScan(s.member, { journeyId: s.simple });
  await s.allow();
  const newer = await requestScan(s.member, { journeyId: s.form });
  const shopId = s.shop.id;
  const ids = (list: { items: { id: string }[] }) => list.items.map((item) => item.id);

  assert.deepEqual(ids(await listJourneys(s.member, { shopId })), [s.simple, s.form]);
  assert.deepEqual(ids(await listJourneys(s.member, { shopId, cursor: s.simple })), [s.form]);
  assert.deepEqual(ids(await listScans(s.member, { shopId })), [newer.scan.id, older.scan.id]);
  assert.deepEqual(ids(await listScans(s.member, { cursor: newer.scan.id })), [older.scan.id]);
  assert.deepEqual(ids(await listScans(s.member, { shopId: other.id })), []);

  for (const id of [shopId, other.id]) await archiveShop(s.owner, { shopId: id });
  assert.deepEqual(ids(await listArchivedShops(s.member)), [other.id, shopId]);
  assert.deepEqual(ids(await listArchivedShops(s.member, { cursor: other.id })), [shopId]);
});
