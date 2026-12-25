import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { UNGUARDED_TABLES } from '../../scripts/unguarded.ts';
import { withAgency } from '../../src/server/agency.server.ts';
import { t } from './database.ts';
import { fullShop, rowsLeft } from './full-shop.ts';

const unguarded = () =>
  t.asOwner(async () => (await t.client.query<{ name: string }>(UNGUARDED_TABLES)).rows.map((row) => row.name));

test('AC-1: every table with agency data has its rules, and a new one without them is noticed', async () => {
  assert.deepEqual(await unguarded(), []);
  const add = (extra: string) =>
    t.asOwner(() => t.client.exec(`create table forgotten (agency_id uuid); ${extra}`)).then(unguarded);
  const enable = 'alter table forgotten enable row level security;';
  try {
    for (const extra of [
      '',
      `${enable} create policy open on forgotten using (true);`,
      `${enable} grant delete on forgotten to checkout_app;`,
    ]) {
      assert.deepEqual(await add(extra), ['forgotten'], extra);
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
