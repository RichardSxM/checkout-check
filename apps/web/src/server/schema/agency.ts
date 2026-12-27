import { type SQLWrapper, sql } from 'drizzle-orm';
import { bigint, check, date, foreignKey, index, pgTable, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organization, user } from './auth.ts';
import { id, oneOf, onlyOwnAgency, person, time } from './rules.ts';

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

/** Host and port. The same address with http and with https is one site, for shops and for a client's no. */
export const siteOf = (baseUrl: SQLWrapper | string) => sql<string>`split_part(${baseUrl}, '://', 2)`;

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
    uniqueIndex('shops_active_address').on(t.agencyId, siteOf(t.baseUrl)).where(sql`${t.archivedAt} is null`),
    check('shops_base_url', sql`${t.baseUrl} ~ '^https?://[^/?#@[:space:]]+$'`),
    check('shops_platform', sql`${t.platform} in ${oneOf(PLATFORMS)}`),
    onlyOwnAgency('shops', t.agencyId),
  ],
);

export const PERMISSION_KINDS = ['own-site', 'written-permission'] as const;
export const END_REASONS = ['withdrawn', 'replaced', 'address-changed'] as const;

export const permissions = pgTable(
  'permissions',
  {
    id: id(),
    agencyId: uuid('agency_id').notNull(),
    shopId: uuid('shop_id').notNull(),
    /** Given while the shop is locked, so the highest one is really the newest. Times cannot promise that. */
    number: bigint('number', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    baseUrl: text('base_url').notNull(),
    kind: text('kind', { enum: PERMISSION_KINDS }).notNull(),
    grantedByName: text('granted_by_name').notNull(),
    grantedOn: date('granted_on').notNull(),
    expiresOn: date('expires_on'),
    note: text('note'),
    recordedBy: person('recorded_by'),
    createdAt: time('created_at').notNull().defaultNow(),
    endedAt: time('ended_at'),
    endedBy: person('ended_by'),
    endReason: text('end_reason', { enum: END_REASONS }),
  },
  (t) => [
    unique('permissions_agency_shop_id').on(t.agencyId, t.shopId, t.id),
    foreignKey({ columns: [t.agencyId, t.shopId], foreignColumns: [shops.agencyId, shops.id] }).onDelete('cascade'),
    uniqueIndex('permissions_one_active').on(t.shopId).where(sql`${t.endedAt} is null`),
    index('permissions_shop').on(t.shopId, t.number),
    check('permissions_kind', sql`${t.kind} in ${oneOf(PERMISSION_KINDS)}`),
    check('permissions_end_reason', sql`${t.endReason} in ${oneOf(END_REASONS)}`),
    check('permissions_ended_together', sql`(${t.endedAt} is null) = (${t.endReason} is null)`),
    check('permissions_dates', sql`${t.expiresOn} >= ${t.grantedOn}`),
    onlyOwnAgency('permissions', t.agencyId),
  ],
);

/** The addresses a client's no applies to. It follows the shop, so another address does not get around it. */
export const addressBlocks = pgTable(
  'address_blocks',
  {
    id: id(),
    agencyId: uuid('agency_id').notNull(),
    /** The shop it came from. It counts for every shop of this agency at the address. */
    shopId: uuid('shop_id').notNull(),
    baseUrl: text('base_url').notNull(),
    createdAt: time('created_at').notNull().defaultNow(),
    /** Filled when a new permission is recorded at this address. */
    liftedAt: time('lifted_at'),
  },
  (t) => [
    foreignKey({ columns: [t.agencyId, t.shopId], foreignColumns: [shops.agencyId, shops.id] }).onDelete('cascade'),
    uniqueIndex('address_blocks_one_active').on(t.shopId, t.baseUrl).where(sql`${t.liftedAt} is null`),
    index('address_blocks_address').on(t.agencyId, siteOf(t.baseUrl)).where(sql`${t.liftedAt} is null`),
    onlyOwnAgency('address_blocks', t.agencyId),
  ],
);
