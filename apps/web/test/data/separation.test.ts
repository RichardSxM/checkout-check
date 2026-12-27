import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { UNGUARDED_TABLES } from '../../scripts/unguarded.ts';
import { type Transaction, withAgency } from '../../src/server/agency.server.ts';
import { denied, t } from './database.ts';
import { fullShop, rowsLeft } from './full-shop.ts';

const unguarded = () =>
  t.asOwner(async () => (await t.client.query<{ name: string }>(UNGUARDED_TABLES)).rows.map((row) => row.name));

test('AC-1: every table with agency data has its rules, and a new one without them is noticed', async () => {
  assert.deepEqual(await unguarded(), []);
  const add = (extra: string) =>
    t.asOwner(() => t.client.exec(`create table forgotten (agency_id uuid); ${extra}`)).then(unguarded);
  const enable = 'alter table forgotten enable row level security;';
  const own = `agency_id = nullif(current_setting('app.agency_id', true), '')::uuid`;
  try {
    for (const extra of [
      '',
      `${enable} create policy open on forgotten using (true);`,
      `${enable} create policy open on forgotten using (${own}) with check (true);`,
      `${enable} create policy open on forgotten using (${own} or true);`,
      `${enable} create policy own on forgotten using (${own}); create policy open on forgotten for insert with check (true);`,
      `${enable} create policy open on forgotten;`,
      `${enable} grant delete on forgotten to checkout_app;`,
    ]) {
      assert.deepEqual(await add(extra), ['forgotten'], extra);
      await t.asOwner(() => t.client.exec('drop table forgotten'));
    }
    for (const rule of [`using (${own})`, `using (${own}) with check (${own})`, `for insert with check (${own})`]) {
      assert.deepEqual(await add(`${enable} create policy own on forgotten ${rule};`), [], rule);
      await t.asOwner(() => t.client.exec('drop table forgotten'));
    }
  } finally {
    await t.asOwner(() => t.client.exec('drop table if exists forgotten'));
  }
});

test('AC-1, AC-2: in every table with agency data, the app only sees the chosen agency', async () => {
  const [a, b] = [await fullShop(), await fullShop()];
  const filled = await rowsLeft(b.id);
  const { rows: tables } = await t.asOwner(() =>
    t.client.query<{ name: string }>(
      `select table_name as name from information_schema.columns where table_schema = 'public' and column_name = 'agency_id'`,
    ),
  );
  // A new table must also be added to fullShop, or this test would look at an empty table.
  assert.deepEqual(tables.map((table) => table.name).sort(), Object.keys(filled).sort());

  for (const { name } of tables) {
    assert.ok(filled[name] > 0, name);
    if (name === 'operator_access_log') continue; // the app cannot read this one at all, see AC-3
    const seen = () => sql`select distinct agency_id from ${sql.identifier(name)}`;
    const inside = (await withAgency(a.member, ({ tx }) => tx.execute(seen()))) as { rows: unknown[] };
    assert.deepEqual(inside.rows, [{ agency_id: a.id }], name);
    const outside = (await t.db.execute(seen())) as { rows: unknown[] };
    assert.deepEqual(outside.rows, [], name);
  }
});

test('AC-1: in every table with agency data, the app cannot add or change a row of another agency', async () => {
  const [a, b] = [await fullShop(), await fullShop()];
  const before = await rowsLeft(b.id);
  // The operator may also write journeys, so only the rule about the agency can stop these.
  const inA = <T>(work: (tx: Transaction) => Promise<T>) =>
    t.db.transaction(async (tx) => {
      await tx.execute(sql`select * from enter_agency(${a.operator.userId}, ${a.id})`);
      return work(tx);
    });
  for (const name of Object.keys(before)) {
    if (name === 'operator_access_log') continue; // the app cannot reach this one at all, see AC-3
    const table = sql.identifier(name);
    const { rows: columns } = await t.asOwner(() =>
      t.client.query<{ name: string; changeable: boolean }>(
        `select attname as name, has_column_privilege('checkout_app', attrelid, attnum, 'update') as changeable
        from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped and attidentity = ''`,
        [name],
      ),
    );
    const changeable = columns.filter((column) => column.changeable).map((column) => column.name);
    assert.ok(!changeable.includes('agency_id'), name);

    const theirs = await t.asOwner(async (db) => {
      const found = await db.execute(sql`select to_jsonb(x) as row from ${table} x where agency_id = ${b.id} limit 1`);
      return (found as unknown as { rows: { row: object }[] }).rows[0].row;
    });
    const all = sql.join(
      columns.map((column) => sql.identifier(column.name)),
      sql`, `,
    );
    const copy = JSON.stringify({ ...theirs, id: randomUUID() });
    await assert.rejects(
      inA((tx) =>
        tx.execute(
          sql`insert into ${table} (${all}) select ${all} from jsonb_populate_record(null::${table}, ${copy}::jsonb)`,
        ),
      ),
      denied(/row-level security/),
      name,
    );
    for (const column of changeable) {
      const set = sql`update ${table} set ${sql.identifier(column)} = ${sql.identifier(column)}`;
      const aimed = await inA((tx) => tx.execute(sql`${set} where agency_id = ${b.id} returning id`));
      assert.deepEqual((aimed as unknown as { rows: unknown[] }).rows, [], `${name}.${column}`);
      const everything = await inA((tx) => tx.execute(sql`${set} returning agency_id`));
      const touched = (everything as unknown as { rows: { agency_id: string }[] }).rows.map((row) => row.agency_id);
      assert.deepEqual([...new Set(touched)], [a.id], `${name}.${column}`);
    }
  }
  assert.deepEqual(await rowsLeft(b.id), before);
});
