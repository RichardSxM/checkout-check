import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoJourney } from '@checkout-check/scanner/demo-shop.ts';
import { withAgency } from '../../src/server/agency.server.ts';
import { listJourneys, saveJourney } from '../../src/server/journeys.server.ts';
import { journeys, journeyVersions } from '../../src/server/schema/journeys.ts';
import { createShop } from '../../src/server/shops.server.ts';
import { denied, failed, NOT_ALLOWED, refused, t } from './database.ts';

const { steps } = demoJourney('https://shop.test', 'good');

async function shopWithOperator() {
  const agency = await t.agency();
  const operator = { ...(await t.agency()).member, agencyId: agency.id };
  await t.makeOperator(operator.userId);
  const shop = await createShop(agency.member, { name: 'Theepotten', address: 'https://shop.test' });
  return { ...agency, operator, shop, input: { shopId: shop.id, name: 'Bestellen', steps } };
}

test('AC-12: only an operator can add or change a journey, also with a direct query', async () => {
  const { owner, member, operator, input } = await shopWithOperator();
  for (const actor of [owner, member]) await assert.rejects(saveJourney(actor, input), refused('no-access'));
  const { journey } = await saveJourney(operator, input);

  const { agencyId } = member;
  await withAgency(owner, async ({ tx }) => {
    assert.deepEqual(await tx.update(journeys).set({ name: 'Gekaapt' }).returning(), []);
  });
  await assert.rejects(
    withAgency(owner, ({ tx }) => tx.insert(journeys).values({ agencyId, shopId: input.shopId, name: 'x' })),
    failed(NOT_ALLOWED),
  );
  await assert.rejects(
    withAgency(owner, ({ tx }) =>
      tx.insert(journeyVersions).values({ agencyId, journeyId: journey.id, number: 9, steps: [], fillsForms: false }),
    ),
    failed(NOT_ALLOWED),
  );
  assert.deepEqual(
    (await listJourneys(member, input)).items.map((j) => j.name),
    ['Bestellen'],
  );
});

test('AC-13: a change makes a new version, and the old one stays exactly as it was', async () => {
  const { operator, input } = await shopWithOperator();
  const first = await saveJourney(operator, input);
  const short = steps.slice(0, 2);
  const second = await saveJourney(operator, { ...input, journeyId: first.journey.id, name: 'Kort', steps: short });
  assert.equal(second.journey.id, first.journey.id);
  assert.deepEqual([first.version.number, second.version.number], [1, 2]);
  assert.deepEqual([first.version.fillsForms, second.version.fillsForms], [true, false]);

  const saved = await withAgency(operator, ({ tx }) =>
    tx.select().from(journeyVersions).orderBy(journeyVersions.number),
  );
  assert.deepEqual(
    saved.map((v) => v.steps),
    [steps, short],
  );
  const change = withAgency(operator, ({ tx }) => tx.update(journeyVersions).set({ steps: [] }));
  await assert.rejects(change, failed(NOT_ALLOWED));
  await assert.rejects(
    t.asOwner((db) => db.update(journeyVersions).set({ steps: [] })),
    denied(/is final/),
  );
});

test('unsafe or unclear steps, a used name and another shop are refused', async () => {
  const { operator, input } = await shopWithOperator();
  const { journey } = await saveJourney(operator, input);
  const save = (change: object) => saveJourney(operator, { ...input, name: 'Anders', ...change });
  await assert.rejects(save({ steps: [...steps, { action: 'press', key: 'Enter' }] }), refused('invalid-steps'));
  await assert.rejects(save({ steps: [{ action: 'goto', path: 'https://elders.test/' }] }), refused('invalid-steps'));
  await assert.rejects(save({ steps: [...steps, steps[1]] }), refused('double-checkpoint'));
  await assert.rejects(save({ name: 'Bestellen' }), refused('name-in-use'));

  // Postgres cannot store a zero character, wherever it is in the steps.
  for (const step of [
    { action: 'checkpoint', name: 'a\0b' },
    { action: 'click', target: { text: 'a\0b' } },
  ])
    await assert.rejects(save({ steps: [step] }), { name: 'ZodError' });
  await assert.rejects(save({ name: 'a\0b' }), { name: 'ZodError' });

  const other = await createShop(operator, { name: 'Andere', address: 'https://andere.test' });
  await assert.rejects(save({ shopId: other.id, journeyId: journey.id }), refused('not-found'));
});
