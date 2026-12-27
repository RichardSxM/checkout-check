import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { type Actor, withAgency } from '../src/server/agency.server.ts';
import { shops } from '../src/server/schema/agency.ts';
import { createShop, listShops } from '../src/server/shops.server.ts';
import { APP_FILE, asOwner, directHost, ownerAddress, parseAddress } from './owner.ts';
import { atTheSameMoment } from './same-moment.ts';
import { UNGUARDED_TABLES } from './unguarded.ts';

export interface Agency {
  owner: Actor;
  member: Actor;
  /** Not a member, but may enter every agency. */
  operator: Actor;
}

export interface Context {
  owner: pg.Client;
  a: Agency;
  b: Agency;
  newAgency: () => Promise<Agency>;
}

async function rights({ owner }: Context, app: pg.Pool) {
  const { rows } = await app.query(`
    select current_user as name, rolsuper or rolbypassrls or rolcreaterole or rolcreatedb as powerful,
      (select count(*)::int from pg_class where relowner = r.oid) as owned,
      (select count(*)::int from pg_auth_members where member = r.oid) as inherited
    from pg_roles r where rolname = current_user`);
  assert.deepEqual(rows, [{ name: 'checkout_app', powerful: false, owned: 0, inherited: 0 }]);
  await assert.rejects(app.query('select * from operators'), /permission denied/);
  await assert.rejects(app.query('create table test (id int)'), /permission denied/);
  const open = await owner.query(`
    select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('public', p.oid, 'execute')`);
  assert.deepEqual(open.rows, [], 'a function in our schema can be called by everyone');
  assert.deepEqual((await owner.query(UNGUARDED_TABLES)).rows, [], 'a table with agency data has no rules');
}

async function separation({ a, b }: Context) {
  const shop = { name: 'Controle', address: 'https://shop.test' };
  const ours = await createShop(a.member, shop);
  const theirs = await createShop(b.member, shop);
  assert.deepEqual(
    (await listShops(a.member)).items.map((s) => s.id),
    [ours.id],
  );
  assert.deepEqual(await withAgency(b.member, async ({ tx }) => (await tx.select().from(shops)).map((s) => s.id)), [
    theirs.id,
  ]);
  assert.deepEqual(await a.member.db.select().from(shops), []);
  await assert.rejects(listShops({ ...a.member, agencyId: b.member.agencyId }), { code: 'no-access' });
}

/** What PGlite cannot prove: Neon's real roles. Uses made up agencies and removes them again. */
export async function check() {
  if (process.env.DATABASE_URL === undefined) process.loadEnvFile(APP_FILE);
  const address = parseAddress(process.env.DATABASE_URL, 'DATABASE_URL');
  if (directHost(address.hostname) !== ownerAddress().hostname)
    throw new Error('The app and the owner use different databases');
  const app = new pg.Pool({ connectionString: address.href, max: 5, connectionTimeoutMillis: 15_000 });
  const db = drizzle(app);

  await asOwner(async (owner) => {
    const agencies: string[] = [];
    const people: string[] = [];
    const newAgency = async () => {
      const [agencyId, ownerId, memberId, operatorId] = Array.from({ length: 4 }, () => randomUUID());
      agencies.push(agencyId);
      people.push(ownerId, memberId, operatorId);
      await owner.query(
        `insert into "user" (id, name, email) select x, 'Controle', x || '@voorbeeld.test' from unnest($1::uuid[]) x`,
        [[ownerId, memberId, operatorId]],
      );
      await owner.query(
        `insert into organization (id, name, slug, created_at) values ($1::uuid, 'Controle', $1::uuid::text, now())`,
        [agencyId],
      );
      await owner.query(
        `insert into member (organization_id, user_id, role, created_at) values ($1, $2, 'owner', now()), ($1, $3, 'member', now())`,
        [agencyId, ownerId, memberId],
      );
      await owner.query('insert into operators (user_id) values ($1)', [operatorId]);
      const as = (userId: string): Actor => ({ db, agencyId, userId });
      return { owner: as(ownerId), member: as(memberId), operator: as(operatorId) };
    };
    try {
      const context: Context = { owner, a: await newAgency(), b: await newAgency(), newAgency };
      const checks = {
        'the app role has no extra rights (AC-3)': rights,
        'agencies stay apart (AC-1, AC-2)': separation,
        ...atTheSameMoment,
      };
      for (const [name, run] of Object.entries(checks)) {
        await run(context, app);
        console.log(`ok  ${name}`);
      }
    } finally {
      await owner.query('delete from organization where id = any($1)', [agencies]);
      await owner.query('delete from "user" where id = any($1)', [people]);
      await app.end();
    }
  });
}
