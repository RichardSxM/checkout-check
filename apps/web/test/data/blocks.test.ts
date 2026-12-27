import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { eq } from 'drizzle-orm';
import { transact, withAgency } from '../../src/server/agency.server.ts';
import { saveJourney } from '../../src/server/journeys.server.ts';
import { getPermissions, recordPermission, withdrawPermission } from '../../src/server/permissions.server.ts';
import { requestScan } from '../../src/server/scans.server.ts';
import { addressBlocks, permissions } from '../../src/server/schema/agency.ts';
import { archiveShop, createShop, restoreShop, updateShop } from '../../src/server/shops.server.ts';
import { failed, NOT_ALLOWED, refused, TRIGGER, t } from './database.ts';

const FIRST = 'https://shop.test';
const SECOND = 'https://nieuw.test';
const THIRD = 'https://derde.test';
const steps = [
  { action: 'goto', path: '/' },
  { action: 'checkpoint', name: 'Home' },
];

/** Short names for the steps, so each test reads as the order in which they happen. */
async function actions() {
  const { member, owner, id: agencyId } = await t.agency();
  const operator = { ...(await t.agency()).member, agencyId };
  await t.makeOperator(operator.userId);
  const allow = (shopId: string) =>
    recordPermission(member, { shopId, kind: 'own-site', grantedByName: 'Klant Voorbeeld', grantedOn: '2026-01-01' });
  const add = async (address: string) => (await createShop(member, { name: 'Theepotten', address })).id;
  const withdraw = (shopId: string) => withdrawPermission(member, { shopId });
  return {
    member,
    agencyId,
    add,
    allow,
    withdraw,
    /** A shop whose client said no. */
    addBlocked: async (address: string) => {
      const shopId = await add(address);
      await allow(shopId);
      await withdraw(shopId);
      return shopId;
    },
    move: (shopId: string, address: string) => updateShop(member, { shopId, address }),
    archive: (shopId: string) => archiveShop(owner, { shopId }),
    restore: (shopId: string) => restoreShop(owner, { shopId }),
    state: async (shopId: string) => (await getPermissions(member, { shopId })).state,
    journey: async (shopId: string) => (await saveJourney(operator, { shopId, name: 'Kijken', steps })).journey.id,
    scan: (journeyId: string) => requestScan(member, { journeyId }),
    blocks: () => withAgency(member, ({ tx }) => tx.select().from(addressBlocks)),
  };
}

test('AC-9: a block follows the shop, and stays on every address it had since', async () => {
  const s = await actions();
  const shop = await s.addBlocked(FIRST);
  await s.move(shop, SECOND);
  await s.move(shop, THIRD);
  await s.archive(shop);
  for (const address of [FIRST, SECOND, THIRD]) {
    const again = await s.add(address);
    assert.equal(await s.state(again), 'blocked', address);
    await assert.rejects(s.scan(await s.journey(again)), refused('blocked'));
  }
  assert.equal(await s.state(await s.add('https://ander.test')), 'none');
});

test('AC-9: a block holds however the address is typed', async () => {
  const s = await actions();
  await s.archive(await s.addBlocked(FIRST));
  for (const address of ['http://shop.test', 'https://shop.test.', 'http://SHOP.test./winkel']) {
    const again = await s.add(address);
    assert.equal(await s.state(again), 'blocked', address);
    await s.archive(again);
  }
  const other = await s.add(SECOND);
  await assert.rejects(s.move(other, 'http://shop.test'), refused('address-blocked'));
  assert.equal(await s.state(await s.add('https://shop.test:8443')), 'none'); // another port is another site
});

test('AC-9: a permission lifts the block for http and https together', async () => {
  const s = await actions();
  const shop = await s.addBlocked(FIRST);
  await s.move(shop, 'http://shop.test');
  assert.equal(await s.state(shop), 'blocked');
  await s.allow(shop);
  assert.equal(await s.state(shop), 'own-site');
  await s.archive(shop);
  assert.equal(await s.state(await s.add(FIRST)), 'none');
});

test('AC-9: a shop that is only blocked by its address takes the block along', async () => {
  const s = await actions();
  await s.archive(await s.addBlocked(FIRST));
  const again = await s.add(FIRST);
  await s.move(again, SECOND);
  assert.equal(await s.state(again), 'blocked');
  await assert.rejects(s.scan(await s.journey(again)), refused('blocked'));
});

test('AC-9: a restored shop that withdraws counts, also when another shop had a newer permission', async () => {
  const s = await actions();
  const older = await s.add(FIRST);
  await s.allow(older);
  await s.archive(older);
  const newer = await s.add(FIRST);
  await s.allow(newer);
  await s.archive(newer);
  await s.restore(older);
  await s.withdraw(older);
  await s.archive(older);
  assert.equal(await s.state(await s.add(FIRST)), 'blocked');
});

test('AC-9: a new permission lifts the block for its own address only', async () => {
  const s = await actions();
  const shop = await s.addBlocked(FIRST);
  await s.move(shop, SECOND);
  await s.allow(shop);
  assert.equal(await s.state(shop), 'own-site');
  await s.move(shop, THIRD);
  assert.equal(await s.state(shop), 'none'); // it is no longer blocked, so nothing moved along
  assert.equal(await s.state(await s.add(SECOND)), 'none');
  assert.equal(await s.state(await s.add(FIRST)), 'blocked');
});

test('AC-9: a permission for the address does not undo the no of another shop itself', async () => {
  const s = await actions();
  const first = await s.addBlocked(FIRST);
  await s.archive(first);
  const again = await s.add(FIRST);
  await s.allow(again);
  await s.archive(again);
  await s.restore(first);
  assert.equal(await s.state(first), 'blocked');
});

test('AC-9, AC-11: only a blocked shop can move to a blocked address', async () => {
  const s = await actions();
  await s.archive(await s.addBlocked(FIRST));
  const allowed = await s.add(SECOND);
  await s.allow(allowed);
  const { scan } = await s.scan(await s.journey(allowed));
  await assert.rejects(s.move(allowed, FIRST), refused('address-blocked'));
  assert.equal(await s.state(allowed), 'own-site');
  const { history } = await getPermissions(s.member, { shopId: allowed });
  assert.deepEqual([history.length, history[0].endedAt], [1, null]);
  assert.equal((await s.scan(scan.journeyId)).scan.status, 'queued');
  assert.equal((await updateShop(s.member, { shopId: allowed, name: 'Kopjes' })).baseUrl, SECOND);

  const blocked = await s.addBlocked(THIRD);
  await assert.rejects(s.move(blocked, SECOND), refused('address-in-use'));
  await s.move(blocked, FIRST);
  assert.equal(await s.state(blocked), 'blocked');
  await assert.rejects(s.move(allowed, FIRST), refused('address-in-use')); // comes before "blocked"
});

test('AC-9: a second no at the same address adds no second block, and one after a lift does', async () => {
  const s = await actions();
  const shop = await s.addBlocked(FIRST);
  await s.move(shop, SECOND);
  await s.move(shop, FIRST);
  assert.equal((await s.blocks()).length, 2);
  await s.allow(shop);
  await s.withdraw(shop);
  const first = (await s.blocks()).filter((block) => block.baseUrl === FIRST);
  assert.deepEqual(first.map((block) => block.liftedAt === null).sort(), [false, true]);
  assert.equal(await s.state(shop), 'blocked');
});

test('AC-9: a block can only be lifted, and only once, and means nothing to another agency', async () => {
  const [s, other] = [await actions(), await actions()];
  const shop = await s.addBlocked(FIRST);
  assert.equal(await other.state(await other.add(FIRST)), 'none');
  const change = (values: Partial<typeof addressBlocks.$inferInsert>) =>
    withAgency(s.member, ({ tx }) => tx.update(addressBlocks).set(values));
  await assert.rejects(change({ baseUrl: SECOND }), failed(NOT_ALLOWED));
  await s.allow(shop);
  await assert.rejects(change({ liftedAt: null }), failed(TRIGGER));
  await assert.rejects(change({ liftedAt: new Date(0) }), failed(TRIGGER));
});

test('a database error never shows what was typed in', async () => {
  const s = await actions();
  const shopId = await s.add(FIRST);
  const values = { agencyId: s.agencyId, shopId, baseUrl: FIRST, kind: 'own-site', grantedOn: '2026-01-02' } as const;
  const secret = { grantedByName: 'Klant Geheim', note: 'Belt liever niet' };
  const work = withAgency(s.member, ({ tx }) =>
    tx.insert(permissions).values({ ...values, ...secret, expiresOn: '2026-01-01' }),
  );
  await assert.rejects(work, (error: Error) => {
    assert.deepEqual({ ...error }, { ...failed('23514', 'permissions_dates') });
    assert.equal(error.cause, undefined);
    assert.doesNotMatch(inspect(error, { depth: null, showHidden: true }), /Geheim|liever/);
    return true;
  });
  // Work that breaks for another reason keeps its own error.
  await assert.rejects(
    transact(t.db, async () => Promise.reject(new TypeError('stuk'))),
    new TypeError('stuk'),
  );

  const typed = { shopId, kind: 'own-site', grantedByName: 'Klant', grantedOn: '2026-01-01' } as const;
  await assert.rejects(recordPermission(s.member, { ...typed, note: 'a\0b' }), { name: 'ZodError' });
  await assert.rejects(recordPermission(s.member, { ...typed, grantedByName: 'a\0b' }), { name: 'ZodError' });
  await assert.rejects(createShop(s.member, { name: 'a\0b', address: SECOND }), { name: 'ZodError' });
  await assert.rejects(createShop(s.member, { name: 'a', address: `${SECOND}/\0` }), { name: 'ZodError' });
  assert.equal(await t.asOwner((db) => db.$count(permissions, eq(permissions.shopId, shopId))), 0);
});
