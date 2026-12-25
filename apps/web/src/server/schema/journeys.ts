import type { Step } from '@checkout-check/scanner/types.ts';
import { sql } from 'drizzle-orm';
import { boolean, foreignKey, integer, jsonb, pgTable, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { shops } from './agency.ts';
import { id, onlyOperatorsWrite, onlyOwnAgency, person, time } from './rules.ts';

export const journeys = pgTable(
  'journeys',
  {
    id: id(),
    agencyId: uuid('agency_id').notNull(),
    shopId: uuid('shop_id').notNull(),
    name: text('name').notNull(),
    createdAt: time('created_at').notNull().defaultNow(),
    archivedAt: time('archived_at'),
  },
  (t) => [
    unique('journeys_agency_id').on(t.agencyId, t.id),
    unique('journeys_agency_shop_id').on(t.agencyId, t.shopId, t.id),
    foreignKey({ columns: [t.agencyId, t.shopId], foreignColumns: [shops.agencyId, shops.id] }).onDelete('cascade'),
    uniqueIndex('journeys_active_name').on(t.shopId, t.name).where(sql`${t.archivedAt} is null`),
    onlyOwnAgency('journeys', t.agencyId),
    ...onlyOperatorsWrite('journeys'),
  ],
);

/** Never changed after it is made, so an old scan can always show the exact steps it ran. */
export const journeyVersions = pgTable(
  'journey_versions',
  {
    id: id(),
    agencyId: uuid('agency_id').notNull(),
    journeyId: uuid('journey_id').notNull(),
    number: integer('number').notNull(),
    steps: jsonb('steps').$type<Step[]>().notNull(),
    fillsForms: boolean('fills_forms').notNull(),
    createdBy: person('created_by'),
    createdAt: time('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('journey_versions_agency_journey_id').on(t.agencyId, t.journeyId, t.id),
    unique('journey_versions_number').on(t.journeyId, t.number),
    foreignKey({ columns: [t.agencyId, t.journeyId], foreignColumns: [journeys.agencyId, journeys.id] }).onDelete(
      'cascade',
    ),
    onlyOwnAgency('journey_versions', t.agencyId),
    ...onlyOperatorsWrite('journey_versions'),
  ],
);
