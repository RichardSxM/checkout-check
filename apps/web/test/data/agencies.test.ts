import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { and, eq, sql } from 'drizzle-orm';
import { withAgency } from '../../src/server/agency.server.ts';
import { createAuth } from '../../src/server/auth.server.ts';
import { operatorAccessLog, operators, shops } from '../../src/server/schema/agency.ts';
import { member, organization, user } from '../../src/server/schema/auth.ts';
import { createShop, listShops, updateShop } from '../../src/server/shops.server.ts';
import { denied, failed, NOT_ALLOWED, refused, t } from './database.ts';

const shop = { name: 'Theepotten', address: 'https://shop.test' };

test('AC-1, AC-5: agencies with the same web address never see each other', async () => {
  const [a, b] = [await t.agency(), await t.agency()];
  const ours = await createShop(a.member, shop);
  const theirs = await createShop(b.member, shop);

  assert.deepEqual(
    (await listShops(a.member)).items.map((s) => s.id),
    [ours.id],
  );
  await assert.rejects(listShops({ ...a.member, agencyId: b.id }), refused('no-access'));

  await withAgency(a.member, async ({ tx }) => {
    assert.deepEqual(
      (await tx.select().from(shops)).map((s) => s.id),
      [ours.id],
    ); // no filter at all
    assert.equal((await tx.select().from(shops).where(eq(shops.agencyId, b.id))).length, 0);
    const changed = await tx.update(shops).set({ name: 'Gekaapt' }).where(eq(shops.id, theirs.id)).returning();
    assert.equal(changed.length, 0);
  });
  await assert.rejects(
    withAgency(a.member, ({ tx }) => tx.insert(shops).values({ agencyId: b.id, name: 'x', baseUrl: 'https://x.test' })),
    failed(NOT_ALLOWED),
  );
  await assert.rejects(
    withAgency(a.member, ({ tx }) => tx.update(shops).set({ agencyId: b.id })),
    failed(NOT_ALLOWED),
  );
  await assert.rejects(
    withAgency(a.member, ({ tx }) => tx.delete(shops)),
    failed(NOT_ALLOWED),
  );
});

test('AC-2: without a chosen agency there are no rows, also on a connection that was used before', async () => {
  const a = await t.agency();
  await createShop(a.member, shop);
  assert.equal((await listShops(a.member)).items.length, 1);
  assert.equal((await t.db.select().from(shops)).length, 0);
});

test('AC-3: the app role owns nothing and cannot skip the rules', async () => {
  const roles = await t.db
    .select({ skips: sql<boolean>`rolsuper or rolbypassrls or rolcreaterole or rolcreatedb` })
    .from(sql`pg_roles where rolname = current_user`);
  assert.deepEqual(roles, [{ skips: false }]);
  const owned = await t.db.select({ n: sql`relname` }).from(sql`pg_class where relowner = current_user::regrole`);
  assert.deepEqual(owned, []);
  for (const table of [operators, operatorAccessLog]) {
    await assert.rejects(t.db.select().from(table), denied(/permission denied/));
    await assert.rejects(t.db.insert(table).values({} as never), denied(/permission denied/));
  }
});

test('AC-4: one person works in two agencies, one at a time', async () => {
  const [a, b] = [await t.agency(), await t.agency()];
  await t.asOwner((db) =>
    db.insert(member).values({ organizationId: b.id, userId: a.member.userId, role: 'member', createdAt: new Date() }),
  );
  await createShop(a.member, { ...shop, name: 'Bij A' });
  await createShop({ ...a.member, agencyId: b.id }, { ...shop, name: 'Bij B' });
  assert.deepEqual(
    (await listShops(a.member)).items.map((s) => s.name),
    ['Bij A'],
  );
  assert.deepEqual(
    (await listShops({ ...a.member, agencyId: b.id })).items.map((s) => s.name),
    ['Bij B'],
  );
});

test('AC-6: an agency has one active shop per web address, however it is typed', async () => {
  const a = await t.agency();
  const first = await createShop(a.member, { name: 'Een', address: ' HTTPS://Shop.test:443/winkel?x=1 ' });
  assert.equal(first.baseUrl, 'https://shop.test');
  for (const address of ['https://shop.test', 'http://shop.test', 'https://shop.test.']) {
    await assert.rejects(createShop(a.member, { ...shop, address }), refused('address-in-use'));
  }
  await createShop(a.member, { ...shop, address: 'https://www.shop.test' }); // counts as another address

  await withAgency(a.owner, ({ tx }) => tx.update(shops).set({ archivedAt: new Date() }).where(eq(shops.id, first.id)));
  await createShop(a.member, shop);
  for (const address of ['', 'shop.test', 'ftp://shop.test', 'javascript:alert(1)']) {
    await assert.rejects(createShop(a.member, { ...shop, address }), refused('invalid-address'));
  }
});

test('AC-19: an operator can open any open agency, and the visit stays on record when the work fails', async () => {
  const a = await t.agency();
  const operator = { ...(await t.agency()).member, agencyId: a.id };
  await assert.rejects(listShops(operator), refused('no-access'));
  await t.makeOperator(operator.userId);

  await assert.rejects(
    withAgency(operator, async (visit) => {
      assert.deepEqual([visit.role, visit.isOperator], [null, true]);
      throw new Error('stuk');
    }),
    /stuk/,
  );
  await listShops(operator); // within the same hour, so no second row
  const log = () => t.asOwner((db) => db.select().from(operatorAccessLog).where(eq(operatorAccessLog.agencyId, a.id)));
  assert.deepEqual(
    (await log()).map((row) => row.operatorId),
    [operator.userId],
  );
  await listShops(a.member);
  assert.equal((await log()).length, 1); // members are not logged

  await t.asOwner((db) => db.update(organization).set({ closedAt: new Date() }).where(eq(organization.id, a.id)));
  await assert.rejects(listShops(operator), refused('no-access'));
});

test('a long list comes in pages, newest first', async () => {
  const a = await t.agency();
  const names = Array.from({ length: 51 }, (_, i) => `Shop ${i}`);
  await withAgency(a.member, ({ tx }) =>
    tx.insert(shops).values(names.map((name, i) => ({ agencyId: a.id, name, baseUrl: `https://shop${i}.test` }))),
  );
  const first = await listShops(a.member);
  assert.equal(first.items.length, 50);
  assert.equal(first.items[0].name, 'Shop 50');
  const second = await listShops(a.member, { cursor: first.nextCursor ?? undefined });
  assert.deepEqual([second.items.map((s) => s.name), second.nextCursor], [['Shop 0'], null]);
});

test('Better Auth works with these tables, and cannot delete an agency', async () => {
  process.env.BETTER_AUTH_SECRET = randomBytes(32).toString('hex');
  process.env.BETTER_AUTH_URL = 'http://localhost:3000';
  const auth = createAuth(t.db as never);
  const context = await auth.$context;
  const now = new Date();
  const person = await context.adapter.create<{ id: string }>({
    model: 'user',
    data: { name: 'Nieuw', email: 'nieuw@voorbeeld.test', emailVerified: false, createdAt: now, updatedAt: now },
  });
  assert.match(person.id, /^[0-9a-f]{8}-[0-9a-f]{4}-7/); // made by the database, with uuidv7()
  assert.equal((await t.db.select().from(user).where(eq(user.id, person.id))).length, 1);

  const a = await t.agency();
  const deleting = auth.api.deleteOrganization({ body: { organizationId: a.id }, headers: new Headers() });
  await assert.rejects(deleting, /Organization deletion is disabled/);
  await assert.rejects(t.db.delete(organization).where(eq(organization.id, a.id)), denied(/permission denied/));
  await assert.rejects(t.db.update(organization).set({ closedAt: null }), denied(/permission denied/));
});

test('AC-3: nobody but the app role can call our database functions, and only the ones it needs', async () => {
  const { rows } = await t.asOwner(() =>
    t.client.query<{ name: string; everyone: boolean; app: boolean; fixed: boolean }>(`
      select p.proname as name, has_function_privilege('public', p.oid, 'execute') as everyone,
        has_function_privilege('checkout_app', p.oid, 'execute') as app,
        coalesce(array_to_string(p.proconfig, ',') like 'search_path=%', false) as fixed
      from pg_proc p where p.pronamespace = 'public'::regnamespace`),
  );
  assert.ok(rows.length > 0);
  for (const { name, everyone, fixed } of rows) assert.deepEqual([everyone, fixed], [false, true], name);
  const refusedToApp = rows.filter((row) => !row.app).map((row) => row.name);
  assert.deepEqual(refusedToApp.sort(), [
    'check_scan_step',
    'keep_an_owner',
    'keep_lifted',
    'purge_expired',
    'refuse_change',
  ]);
});

test('AC-1: someone who left the agency is refused at once', async () => {
  const a = await t.agency();
  await createShop(a.member, shop);
  await t.db.delete(member).where(and(eq(member.organizationId, a.id), eq(member.userId, a.member.userId)));
  await assert.rejects(listShops(a.member), refused('no-access'));
  await assert.rejects(listShops({ ...a.owner, agencyId: 'geen-id' }), { name: 'ZodError' });
});

test('AC-19: an owner who is also an operator keeps that role, and the visit is recorded', async () => {
  const a = await t.agency();
  await t.makeOperator(a.owner.userId);
  const visit = await withAgency(a.owner, async ({ role, isOperator }) => ({ role, isOperator }));
  assert.deepEqual(visit, { role: 'owner', isOperator: true });
  const visits = await t.asOwner((db) => db.$count(operatorAccessLog, eq(operatorAccessLog.agencyId, a.id)));
  assert.equal(visits, 1);
});

test('work that hits a deadlock runs once more, and leaves nothing double behind', async () => {
  const a = await t.agency();
  let attempts = 0;
  const work = (deadlocks: number) =>
    withAgency(a.member, async ({ tx }) => {
      attempts++;
      await tx.insert(shops).values({ agencyId: a.id, name: 'Theepotten', baseUrl: 'https://shop.test' });
      if (attempts <= deadlocks) {
        await tx.execute(sql`do $$ begin raise exception 'vast' using errcode = 'deadlock_detected'; end $$`);
      }
    });
  await assert.rejects(work(2), failed('40P01'));
  assert.deepEqual([attempts, (await listShops(a.member)).items.length], [2, 0]);
  attempts = 0;
  await work(1);
  assert.deepEqual([attempts, (await listShops(a.member)).items.length], [2, 1]);
});

test('the platform of a shop can be set, kept and cleared', async () => {
  const a = await t.agency();
  const { id: shopId, platform } = await createShop(a.member, { ...shop, platform: 'shopify' });
  assert.equal(platform, 'shopify');
  assert.equal((await updateShop(a.member, { shopId, name: 'Kopjes' })).platform, 'shopify');
  assert.equal((await updateShop(a.member, { shopId, platform: null })).platform, null);
  await assert.rejects(createShop(a.member, { ...shop, platform: 'onbekend' as never }), { name: 'ZodError' });
});
