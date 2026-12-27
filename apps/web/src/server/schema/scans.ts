import type { Finding } from '@checkout-check/scanner/types.ts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { permissions, shops } from './agency.ts';
import { journeys, journeyVersions } from './journeys.ts';
import { id, oneOf, onlyOwnAgency, person, time } from './rules.ts';

export const SCAN_STATUSES = ['queued', 'running', 'finished', 'partial', 'failed', 'cancelled'] as const;
export const STOP_REASONS = [
  'permission-withdrawn',
  'address-changed',
  'shop-archived',
  'agency-closed',
  'permission-expired',
] as const;
export const SEVERITIES = ['critical', 'serious', 'moderate', 'minor'] as const;
export const CERTAINTIES = ['detected', 'review'] as const;

export const scans = pgTable(
  'scans',
  {
    id: id(),
    agencyId: uuid('agency_id').notNull(),
    shopId: uuid('shop_id').notNull(),
    journeyId: uuid('journey_id').notNull(),
    journeyVersionId: uuid('journey_version_id').notNull(),
    permissionId: uuid('permission_id'),
    baseUrl: text('base_url').notNull(),
    status: text('status', { enum: SCAN_STATUSES }).notNull().default('queued'),
    requestedBy: person('requested_by'),
    queuedAt: time('queued_at').notNull().defaultNow(),
    startedAt: time('started_at'),
    endedAt: time('ended_at'),
    stopRequestedAt: time('stop_requested_at'),
    stopReason: text('stop_reason', { enum: STOP_REASONS }),
    error: text('error'),
  },
  (t) => [
    unique('scans_agency_id').on(t.agencyId, t.id),
    foreignKey({ columns: [t.agencyId, t.shopId], foreignColumns: [shops.agencyId, shops.id] }).onDelete('cascade'),
    // These include the shop or the journey, so one scan cannot mix two shops.
    foreignKey({
      name: 'scans_journey_fk',
      columns: [t.agencyId, t.shopId, t.journeyId],
      foreignColumns: [journeys.agencyId, journeys.shopId, journeys.id],
    }),
    foreignKey({
      name: 'scans_journey_version_fk',
      columns: [t.agencyId, t.journeyId, t.journeyVersionId],
      foreignColumns: [journeyVersions.agencyId, journeyVersions.journeyId, journeyVersions.id],
    }),
    foreignKey({
      name: 'scans_permission_fk',
      columns: [t.agencyId, t.shopId, t.permissionId],
      foreignColumns: [permissions.agencyId, permissions.shopId, permissions.id],
    }),
    uniqueIndex('scans_one_active').on(t.journeyId).where(sql`${t.status} in ('queued', 'running')`),
    index('scans_shop').on(t.shopId, t.id),
    check('scans_status', sql`${t.status} in ${oneOf(SCAN_STATUSES)}`),
    check('scans_stop_reason', sql`${t.stopReason} in ${oneOf(STOP_REASONS)}`),
    check('scans_ended', sql`(${t.endedAt} is null) = (${t.status} in ('queued', 'running'))`),
    check('scans_finished', sql`${t.status} <> 'finished' or ${t.stopRequestedAt} is null`),
    onlyOwnAgency('scans', t.agencyId),
  ],
);

export const checkpoints = pgTable(
  'checkpoints',
  {
    id: id(),
    agencyId: uuid('agency_id').notNull(),
    scanId: uuid('scan_id').notNull(),
    position: integer('position').notNull(),
    name: text('name').notNull(),
    url: text('url').notNull(),
    title: text('title').notNull(),
    /** Empty until feature 7 stores the files. */
    screenshotKey: text('screenshot_key'),
    tabStops: integer('tab_stops').notNull(),
    tabLimitReached: boolean('tab_limit_reached').notNull(),
  },
  (t) => [
    unique('checkpoints_agency_scan_id').on(t.agencyId, t.scanId, t.id),
    unique('checkpoints_position').on(t.scanId, t.position),
    foreignKey({ columns: [t.agencyId, t.scanId], foreignColumns: [scans.agencyId, scans.id] }).onDelete('cascade'),
    onlyOwnAgency('checkpoints', t.agencyId),
  ],
);

export const findings = pgTable(
  'findings',
  {
    id: id(),
    agencyId: uuid('agency_id').notNull(),
    scanId: uuid('scan_id').notNull(),
    /** Empty when it was not found on a checkpoint, such as a message after a click. */
    checkpointId: uuid('checkpoint_id'),
    position: integer('position').notNull(),
    /** The scanner's own text for where it was found. */
    location: text('location').notNull(),
    rule: text('rule').notNull(),
    criteria: text('criteria').array().notNull(),
    /** Stored as they were, so an old report stays the same when we improve a text. */
    title: text('title').notNull(),
    fix: text('fix').notNull(),
    severity: text('severity', { enum: SEVERITIES }).notNull(),
    certainty: text('certainty', { enum: CERTAINTIES }).notNull(),
    wcag22Only: boolean('wcag22_only').notNull(),
    helpUrl: text('help_url'),
    elements: jsonb('elements').$type<Finding['elements']>().notNull(),
  },
  (t) => [
    unique('findings_position').on(t.scanId, t.position),
    foreignKey({ columns: [t.agencyId, t.scanId], foreignColumns: [scans.agencyId, scans.id] }).onDelete('cascade'),
    foreignKey({
      name: 'findings_checkpoint_fk',
      columns: [t.agencyId, t.scanId, t.checkpointId],
      foreignColumns: [checkpoints.agencyId, checkpoints.scanId, checkpoints.id],
    }),
    check('findings_severity', sql`${t.severity} in ${oneOf(SEVERITIES)}`),
    check('findings_certainty', sql`${t.certainty} in ${oneOf(CERTAINTIES)}`),
    onlyOwnAgency('findings', t.agencyId),
  ],
);
