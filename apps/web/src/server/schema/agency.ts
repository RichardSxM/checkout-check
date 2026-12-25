import { sql } from 'drizzle-orm';
import { check, pgTable, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organization, user } from './auth.ts';
import { id, onlyOwnAgency, person, time } from './rules.ts';

export const PLATFORMS = [
  'shopify',
  'woocommerce',
  'magento',
  'lightspeed',
  'shopware',
  'prestashop',
  'custom',
  'other',
] as const;

const oneOf = (values: readonly string[]) => sql.raw(`(${values.map((value) => `'${value}'`).join(', ')})`);

/** You and anyone else who runs the product. Only the database functions can read this. */
export const operators = pgTable('operators', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  createdAt: time('created_at').notNull().defaultNow(),
}).enableRLS();

export const operatorAccessLog = pgTable(
  'operator_access_log',
  {
    id: id(),
    operatorId: person('operator_id'),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    openedAt: time('opened_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('operator_access_log_once_per_hour').on(
      t.operatorId,
      t.agencyId,
      sql`date_trunc('hour', ${t.openedAt} at time zone 'UTC')`,
    ),
  ],
).enableRLS();

export const shops = pgTable(
  'shops',
  {
    id: id(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Only scheme, host and port. */
    baseUrl: text('base_url').notNull(),
    platform: text('platform', { enum: PLATFORMS }),
    createdBy: person('created_by'),
    createdAt: time('created_at').notNull().defaultNow(),
    archivedAt: time('archived_at'),
    archivedBy: person('archived_by'),
  },
  (t) => [
    unique('shops_agency_id').on(t.agencyId, t.id),
    uniqueIndex('shops_active_address').on(t.agencyId, t.baseUrl).where(sql`${t.archivedAt} is null`),
    check('shops_base_url', sql`${t.baseUrl} ~ '^https?://[^/?#@[:space:]]+$'`),
    check('shops_platform', sql`${t.platform} in ${oneOf(PLATFORMS)}`),
    onlyOwnAgency('shops', t.agencyId),
  ],
);
