import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { type Actor, Refused, transact, withAgency } from '../src/server/agency.server.ts';
import { closeAgency } from '../src/server/closing.server.ts';
import { saveJourney } from '../src/server/journeys.server.ts';
import { getPermissions, recordPermission, withdrawPermission } from '../src/server/permissions.server.ts';
import { requestScan } from '../src/server/scans.server.ts';
import { user } from '../src/server/schema/auth.ts';
import { createShop, updateShop } from '../src/server/shops.server.ts';
import type { Agency, Context } from './check.ts';
import { ownerAddress } from './owner.ts';

/** Waits until this many connections really wait for a lock, so a check cannot pass by luck. */
async function untilWaiting(owner: pg.Client, count: number) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const { rows } = await owner.query('select count(distinct pid)::int as n from pg_locks where not granted');
    if (rows[0].n >= count) return;
    await sleep(50);
  }
  throw new Error(`Expected ${count} connections to wait for the lock`);
}

/** Holds a lock until all actions wait for it, then lets them go at the same moment. */
async function together<T>(owner: pg.Client, lock: string, id: string, actions: (() => Promise<T>)[]) {
  const holder = new pg.Client({ connectionString: ownerAddress().href, connectionTimeoutMillis: 15_000 });
  await holder.connect();
  try {
    await holder.query('begin');
    await holder.query(lock, [id]);
    const running: Promise<PromiseSettledResult<T>[]>[] = [];
    for (const [i, action] of actions.entries()) {
      running.push(Promise.allSettled([action()]));
      await untilWaiting(owner, i + 1);
    }
    await holder.query('commit');
    return (await Promise.all(running)).flat();
  } finally {
    await holder.end();
  }
}
const SHOP = 'select 1 from shops where id = $1 for no key update';
const BLOCK_AND_ARCHIVE = `
  with gone as (update shops set archived_at = now() where id = $1 returning agency_id, id, base_url)
  insert into address_blocks (agency_id, shop_id, base_url) select * from gone`;
const AGENCY = 'select 1 from organization where id = $1 for no key update';

async function shopWithJourney({ member, operator }: Agency) {
  const { id: shopId } = await createShop(member, { name: 'Controle', address: 'https://moment.test' });
  const steps = [
    { action: 'goto', path: '/' },
    { action: 'checkpoint', name: 'Home' },
  ];
  const { journey } = await saveJourney(operator, { shopId, name: 'Controle', steps });
  const permission = { shopId, kind: 'own-site', grantedByName: 'Controle', grantedOn: '2026-01-01' } as const;
  return { shopId, journeyId: journey.id, permission };
}

const mayStillRun = async (owner: pg.Client, agencyId: string) => {
  const { rows } = await owner.query(
    `select id from scans where agency_id = $1 and (status = 'queued' or (status = 'running' and stop_requested_at is null))`,
    [agencyId],
  );
  return rows;
};

/** The only errors allowed here are clear refusals, never a deadlock or a broken limit. */
function refusals(results: PromiseSettledResult<unknown>[]) {
  return results.flatMap((result) => {
    if (result.status === 'fulfilled') return [];
    if (!(result.reason instanceof Refused)) throw result.reason;
    return [result.reason.code];
  });
}

async function sameScanTwice({ owner, newAgency }: Context) {
  const agency = await newAgency();
  const { shopId, journeyId } = await shopWithJourney(agency);
  const request = (actor: Actor) => () => requestScan(actor, { journeyId });
  const results = await together(owner, SHOP, shopId, [request(agency.owner), request(agency.member)]);
  assert.deepEqual(refusals(results), []);
  const values = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  assert.equal(values[0].scan.id, values[1].scan.id);
  assert.deepEqual(values.map((v) => v.isNew).sort(), [false, true]);
}

async function twoOwnersLeave({ owner, newAgency }: Context) {
  const agency = await newAgency();
  const { agencyId, db } = agency.owner;
  await owner.query(`update member set role = 'owner' where organization_id = $1`, [agencyId]);
  const leave = (userId: string) => () => transact(db, (tx) => tx.delete(user).where(eq(user.id, userId)));
  const actions = [leave(agency.owner.userId), leave(agency.member.userId)];
  assert.deepEqual(refusals(await together(owner, AGENCY, agencyId, actions)), ['last-owner']);
}

async function withdrawAndScan({ owner, newAgency }: Context) {
  const agency = await newAgency();
  const { shopId, journeyId, permission } = await shopWithJourney(agency);
  const withdraw = () => withdrawPermission(agency.member, { shopId });
  const request = () => requestScan(agency.owner, { journeyId });
  for (const actions of [
    [withdraw, request],
    [request, withdraw],
  ]) {
    await recordPermission(agency.member, permission);
    const refused = refusals(await together<unknown>(owner, SHOP, shopId, actions));
    assert.ok(refused.every((code) => code === 'blocked'));
    assert.deepEqual(await mayStillRun(owner, agency.member.agencyId), []);
  }
}

async function withdrawAndMove({ owner, newAgency }: Context) {
  for (const withdrawFirst of [true, false]) {
    const agency = await newAgency();
    const { shopId, permission } = await shopWithJourney(agency);
    await recordPermission(agency.member, permission);
    const withdraw = () => withdrawPermission(agency.member, { shopId });
    const move = () => updateShop(agency.owner, { shopId, address: 'https://verhuisd.test' });
    const actions = withdrawFirst ? [withdraw, move] : [move, withdraw];
    const refused = refusals(await together<unknown>(owner, SHOP, shopId, actions));
    // A move that comes first already ended the permission, and the person who withdraws is told so.
    assert.deepEqual(refused, withdrawFirst ? [] : ['nothing-to-withdraw']);
    assert.equal((await getPermissions(agency.member, { shopId })).state, withdrawFirst ? 'blocked' : 'none');
  }

  // Another shop moves to the address while the no there is still being saved.
  const { member, ...agency } = await newAgency();
  const { shopId } = await shopWithJourney({ member, ...agency });
  const other = await createShop(member, { name: 'Controle', address: 'https://ander.test' });
  const move = () => updateShop(member, { shopId: other.id, address: 'http://moment.test' });
  assert.deepEqual(refusals(await together<unknown>(owner, BLOCK_AND_ARCHIVE, shopId, [move])), ['address-blocked']);
}

async function closeDuringWork({ owner, newAgency }: Context) {
  const agency = await newAgency();
  const { member } = agency;
  const { journeyId, permission } = await shopWithJourney(agency);
  const results = await together<unknown>(owner, AGENCY, member.agencyId, [
    () => createShop(member, { name: 'Tegelijk', address: 'https://tegelijk.test' }),
    () => recordPermission(member, permission),
    () => closeAgency(agency.owner),
    () => requestScan(member, { journeyId }),
  ]);
  assert.ok(refusals(results).every((code) => code === 'no-access'));
  assert.equal(results[2].status, 'fulfilled');
  assert.deepEqual(await mayStillRun(owner, member.agencyId), []);

  // And the other way around: closing waits for work that already entered the agency.
  const other = await newAgency();
  let closing: Promise<unknown> | undefined;
  await withAgency(other.member, async () => {
    closing = closeAgency(other.owner);
    await untilWaiting(owner, 1);
  });
  await closing;
  await assert.rejects(createShop(other.member, { name: 'Te laat', address: 'https://laat.test' }), {
    code: 'no-access',
  });
}

export const atTheSameMoment = {
  'two requests give one scan (AC-14)': sameScanTwice,
  'two owners cannot both leave (AC-18)': twoOwnersLeave,
  'a withdrawal never misses a new scan (AC-9, AC-10)': withdrawAndScan,
  'a move never misses a withdrawal (AC-9)': withdrawAndMove,
  'closing an agency never misses work in progress (AC-16)': closeDuringWork,
};
