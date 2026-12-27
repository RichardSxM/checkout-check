import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq, sql } from 'drizzle-orm';
import { withAgency } from '../../src/server/agency.server.ts';
import { getPermissions, recordPermission, withdrawPermission } from '../../src/server/permissions.server.ts';
import { permissions, shops } from '../../src/server/schema/agency.ts';
import { createShop } from '../../src/server/shops.server.ts';
import { denied, failed, NOT_ALLOWED, refused, TRIGGER, t } from './database.ts';

/** A date in Dutch time, a number of days from today. */
const day = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
const given = { kind: 'written-permission', grantedByName: 'Klant Voorbeeld', grantedOn: day(-1) } as const;

async function shopWithoutPermission() {
  const agency = await t.agency();
  const shop = await createShop(agency.member, { name: 'Theepotten', address: 'https://shop.test' });
  const state = async (shopId = shop.id) => (await getPermissions(agency.member, { shopId })).state;
  return { ...agency, shop, state };
}

test('AC-7: every permission stays on record with who, when and why it ended', async () => {
  const { member, owner, shop, state } = await shopWithoutPermission();
  assert.equal(await state(), 'none');
  await recordPermission(member, { ...given, shopId: shop.id, note: 'Per e-mail' });
  assert.equal(await state(), 'written-permission');
  await recordPermission(owner, { ...given, shopId: shop.id, kind: 'own-site' });
  assert.equal(await state(), 'own-site');
  await withdrawPermission(member, { shopId: shop.id });

  const { history } = await getPermissions(member, { shopId: shop.id });
  assert.deepEqual(
    history.map((p) => [p.kind, p.grantedByName, p.recordedBy, p.endReason, p.endedBy, p.baseUrl]),
    [
      ['own-site', given.grantedByName, owner.userId, 'withdrawn', member.userId, 'https://shop.test'],
      ['written-permission', given.grantedByName, member.userId, 'replaced', owner.userId, 'https://shop.test'],
    ],
  );
  assert.ok(history.every((p) => p.endedAt && p.grantedOn === given.grantedOn));
  await assert.rejects(withdrawPermission(member, { shopId: shop.id }), refused('nothing-to-withdraw'));
});

test('AC-7: only the ending can change, and only once', async () => {
  const { member, shop } = await shopWithoutPermission();
  await recordPermission(member, { ...given, shopId: shop.id });
  const change = (values: Partial<typeof permissions.$inferInsert>) =>
    withAgency(member, ({ tx }) => tx.update(permissions).set(values));
  await assert.rejects(change({ grantedByName: 'Iemand anders' }), failed(NOT_ALLOWED));
  await withdrawPermission(member, { shopId: shop.id });
  await assert.rejects(change({ endedAt: null, endReason: null }), failed(TRIGGER));
  await assert.rejects(change({ endReason: 'replaced' }), failed(TRIGGER));
  await assert.rejects(change({ endedBy: member.userId, endedAt: new Date(0) }), failed(TRIGGER));
  await assert.rejects(
    t.asOwner((db) =>
      db
        .insert(permissions)
        .values([1, 2].map(() => ({ ...given, agencyId: member.agencyId, shopId: shop.id, baseUrl: shop.baseUrl }))),
    ),
    denied(/permissions_one_active/),
  );
});

test('AC-8: a permission counts up to and including its end date, in Dutch time', async () => {
  const { member, shop, state } = await shopWithoutPermission();
  const record = (dates: { grantedOn?: string; expiresOn?: string }) =>
    recordPermission(member, { ...given, ...dates, shopId: shop.id });
  await assert.rejects(record({ grantedOn: day(1) }), refused('date-in-future'));
  await assert.rejects(record({ expiresOn: day(-1) }), refused('end-date-in-past'));
  await assert.rejects(record({ grantedOn: '2026-02-30' }), { name: 'ZodError' });
  assert.equal(await state(), 'none');

  const { id } = await record({ grantedOn: day(0), expiresOn: day(0) });
  assert.equal(await state(), 'written-permission');
  await t.asOwner((db) =>
    db
      .update(permissions)
      .set({ grantedOn: day(-9), expiresOn: day(-1) })
      .where(eq(permissions.id, id)),
  );
  assert.equal(await state(), 'none'); // a date that passed is not a no
});

test('AC-9: a withdrawal blocks the address, also when the shop is added again', async () => {
  const { member, id: agencyId, shop, state } = await shopWithoutPermission();
  await recordPermission(member, { ...given, shopId: shop.id });
  await withdrawPermission(member, { shopId: shop.id });
  assert.equal(await state(), 'blocked');

  await withAgency(member, ({ tx }) => tx.update(shops).set({ archivedAt: sql`now()` }).where(eq(shops.id, shop.id)));
  const again = await createShop(member, { name: 'Opnieuw', address: shop.baseUrl });
  assert.equal(await state(again.id), 'blocked');
  await recordPermission(member, { ...given, shopId: again.id });
  assert.equal(await state(again.id), 'written-permission');
  await assert.rejects(recordPermission(member, { ...given, shopId: shop.id }), refused('archived'));

  const other = await t.agency(); // another agency is not affected, and learns nothing
  const theirs = await createShop(other.member, { name: 'Zelfde adres', address: shop.baseUrl });
  assert.equal((await getPermissions(other.member, { shopId: theirs.id })).state, 'none');
  await assert.rejects(getPermissions(other.member, { shopId: again.id }), refused('not-found'));
  await assert.rejects(recordPermission(other.member, { ...given, shopId: again.id }), refused('not-found'));
  assert.notEqual(agencyId, other.id);
});
