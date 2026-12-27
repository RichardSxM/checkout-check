import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate as runMigrations } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { check } from './check.ts';
import {
  APP_FILE,
  asOwner,
  directHost,
  flags,
  OWNER_FILE,
  ownerAddress,
  parseAddress,
  positionals,
  saveSetting,
} from './owner.ts';

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));

async function migrate() {
  await asOwner((client) => runMigrations(drizzle(client), { migrationsFolder }));
  console.log('The database has all migrations.');
}

/** The first time, the owner's address still sits in the app's file. It moves only after its host is confirmed. */
function moveOwnerAddress() {
  if (existsSync(OWNER_FILE) || process.env.DATABASE_URL_OWNER) return;
  if (existsSync(APP_FILE)) process.loadEnvFile(APP_FILE);
  const url = parseAddress(process.env.DATABASE_URL, 'DATABASE_URL');
  url.hostname = directHost(url.hostname);
  if (flags.development !== url.hostname) {
    throw new Error(
      `apps/web/.env points to ${url.hostname}. If that is your development branch, run: pnpm db:setup --development=${url.hostname}`,
    );
  }
  saveSetting(OWNER_FILE, 'DATABASE_URL_OWNER', url.href);
  saveSetting(OWNER_FILE, 'DATABASE_DEV_HOST', url.hostname);
}

/** Gives the app role a new password and lets the app sign in with it. */
async function setup() {
  moveOwnerAddress();
  await migrate();
  const password = randomBytes(24).toString('base64url');
  await asOwner((client) => client.query(`alter role checkout_app login password ${client.escapeLiteral(password)}`));

  const url = ownerAddress();
  url.hostname = url.hostname.replace('.', '-pooler.');
  url.username = 'checkout_app';
  url.password = password;
  const app = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 15_000 });
  await app.connect(); // only replace the app's address when the new one works
  await app.end();
  saveSetting(APP_FILE, 'DATABASE_URL', url.href);
  console.log('The app now signs in as checkout_app. Restart `pnpm dev` if it runs.');
}

async function addOperator() {
  const email = positionals[1]?.toLowerCase();
  if (!email) throw new Error('Use: pnpm db:operator <email>');
  const added = await asOwner((client) =>
    client.query('insert into operators (user_id) select id from "user" where email = $1 on conflict do nothing', [
      email,
    ]),
  );
  console.log(added.rowCount ? 'This person is now an operator.' : 'No new operator: unknown address, or already one.');
}

/** Until feature 7 does this every hour. */
async function purge() {
  const { rows } = await asOwner((client) => client.query('select * from purge_expired()'));
  console.log(`Deleted for good: ${rows[0].agencies} agencies and ${rows[0].shops} shops.`);
}

const commands: Record<string, () => Promise<void>> = { migrate, setup, operator: addOperator, check, purge };

try {
  const command = commands[positionals[0] ?? ''];
  if (!command) throw new Error(`Use one of: ${Object.keys(commands).join(', ')}`);
  await command();
} catch (error) {
  // Drizzle puts the real reason in "cause". Only messages, because an error object can hold the address.
  const { message, cause } = error as Error;
  console.error(cause instanceof Error ? `${message.split('\n')[0]}\n${cause.message}` : message);
  process.exitCode = 1;
}
