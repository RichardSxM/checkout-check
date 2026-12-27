import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { betterAuth } from 'better-auth/minimal';
import { organization } from 'better-auth/plugins/organization';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema/auth.ts';

/** Sign in itself comes with feature 5. For now this only decides which tables Better Auth needs. */
export const createAuth = (database: NodePgDatabase) =>
  betterAuth({
    database: drizzleAdapter(database, { provider: 'pg', schema }),
    advanced: { database: { generateId: 'uuid' } },
    plugins: [
      organization({
        // Better Auth would erase the agency at once. We close it first and delete it after 30 days.
        disableOrganizationDeletion: true,
        schema: {
          organization: {
            additionalFields: {
              closedAt: { type: 'date', required: false, input: false },
              closedBy: {
                type: 'string',
                required: false,
                input: false,
                references: { model: 'user', field: 'id', onDelete: 'set null' },
              },
            },
          },
        },
      }),
    ],
  });
