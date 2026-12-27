import { parseJourney } from '@checkout-check/scanner/journey.ts';
import { and, desc, eq, isNull, lt, max } from 'drizzle-orm';
import { z } from 'zod';
import {
  type Actor,
  Cursor,
  hasZeroCharacter,
  Id,
  PAGE_SIZE,
  page,
  Refused,
  type Transaction,
  typedText,
  withAgency,
} from './agency.server.ts';
import { journeys, journeyVersions } from './schema/journeys.ts';
import { findShop, lockActiveShop } from './shop-guard.server.ts';

const NewVersion = z.object({
  shopId: Id,
  /** Empty for a new journey. */
  journeyId: Id.optional(),
  name: typedText(200).min(1),
  steps: z
    .array(z.unknown())
    .max(200)
    .refine((steps) => !hasZeroCharacter(steps), 'Has a zero character'),
});

/** The scanner's own check, so the order safety rules stay in one place. */
function parseSteps(name: string, baseUrl: string, steps: unknown[]) {
  try {
    // "own-site" only allows the form steps to be written down. Starting a scan checks the real permission.
    return parseJourney({ name, baseUrl, permission: 'own-site', steps }).steps;
  } catch (error) {
    throw new Refused('invalid-steps', error instanceof Error ? error.message : undefined);
  }
}

/** Saves the steps as a new version. Older versions stay, because older scans point to them. */
export async function saveJourney(actor: Actor, input: z.input<typeof NewVersion>) {
  const { shopId, journeyId, name, steps: typed } = NewVersion.parse(input);
  return withAgency(actor, async ({ tx, agencyId, userId, isOperator }) => {
    if (!isOperator) throw new Refused('no-access');
    const shop = await lockActiveShop(tx, shopId);
    const steps = parseSteps(name, shop.baseUrl, typed);
    // Findings are matched to a checkpoint by name.
    const names = steps.flatMap((step) => (step.action === 'checkpoint' ? [step.name] : []));
    if (new Set(names).size !== names.length) throw new Refused('double-checkpoint');

    const journey = await writeJourney(tx, { agencyId, shopId, journeyId, name });
    const [last] = await tx
      .select({ number: max(journeyVersions.number) })
      .from(journeyVersions)
      .where(eq(journeyVersions.journeyId, journey.id));
    const [version] = await tx
      .insert(journeyVersions)
      .values({
        agencyId,
        journeyId: journey.id,
        number: (last.number ?? 0) + 1,
        steps,
        fillsForms: steps.some((step) => step.action === 'fill' || step.action === 'select'),
        createdBy: userId,
      })
      .returning();
    return { journey, version };
  });
}

/** Changing the name also locks the journey, so two new versions cannot get the same number. */
async function writeJourney(
  tx: Transaction,
  { journeyId, ...values }: { agencyId: string; shopId: string; journeyId?: string; name: string },
) {
  const [journey] = journeyId
    ? await tx
        .update(journeys)
        .set({ name: values.name })
        .where(and(eq(journeys.id, journeyId), eq(journeys.shopId, values.shopId), isNull(journeys.archivedAt)))
        .returning()
    : await tx.insert(journeys).values(values).returning();
  if (!journey) throw new Refused('not-found');
  return journey;
}

export async function listJourneys(actor: Actor, input: { shopId: string; cursor?: string }) {
  const { shopId, cursor } = z.object({ shopId: Id, cursor: Cursor }).parse(input);
  return withAgency(actor, async ({ tx }) => {
    await findShop(tx, shopId);
    const rows = await tx
      .select()
      .from(journeys)
      .where(
        and(eq(journeys.shopId, shopId), isNull(journeys.archivedAt), cursor ? lt(journeys.id, cursor) : undefined),
      )
      .orderBy(desc(journeys.id))
      .limit(PAGE_SIZE + 1);
    return page(rows);
  });
}
