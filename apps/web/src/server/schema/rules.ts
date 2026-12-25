import { type AnyPgColumn, pgPolicy, pgRole, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm/sql';
import { user } from './auth.ts';

/** The app signs in as this role. The first migration makes it, `pnpm db:setup` gives it a password. */
export const appRole = pgRole('checkout_app').existing();

export const id = () => uuid('id').default(sql`uuidv7()`).primaryKey();
export const time = (name: string) => timestamp(name, { withTimezone: true });
/** Who did something. Becomes empty when that person deletes their account. */
export const person = (name: string) => uuid(name).references(() => user.id, { onDelete: 'set null' });

/**
 * Hides every row of another agency. A used connection returns an empty text instead of nothing,
 * so without `nullif` this would give an error when no agency is chosen.
 */
export const onlyOwnAgency = (table: string, agencyId: AnyPgColumn) =>
  pgPolicy(`${table}_own_agency`, {
    to: appRole,
    using: sql`${agencyId} = nullif(current_setting('app.agency_id', true), '')::uuid`,
  });

/** Only operators may add and change these. Restrictive, so it comes on top of the rule above. */
export const onlyOperatorsWrite = (table: string) =>
  (['insert', 'update'] as const).map((action) =>
    pgPolicy(`${table}_operator_${action}`, {
      as: 'restrictive',
      for: action,
      to: appRole,
      [action === 'insert' ? 'withCheck' : 'using']: sql`current_setting('app.is_operator', true) = 'true'`,
    }),
  );

/** The values a text column may hold, for a check. */
export const oneOf = (values: readonly string[]) => sql.raw(`(${values.map((value) => `'${value}'`).join(', ')})`);
