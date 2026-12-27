import { defineConfig } from 'drizzle-kit';

// Only `pnpm db:generate` uses this, and it needs no database. Migrations run through scripts/db.ts.
export default defineConfig({ dialect: 'postgresql', schema: './src/server/schema/*.ts', out: './drizzle' });
