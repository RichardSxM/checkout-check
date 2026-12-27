import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import pg from 'pg';

/** Git ignores both. The app only loads its own file, so it never sees the owner's address. */
export const OWNER_FILE = fileURLToPath(new URL('../../../.env.owner', import.meta.url));
export const APP_FILE = fileURLToPath(new URL('../.env', import.meta.url));

export const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { host: { type: 'string' }, development: { type: 'string' } },
});

/** Neon's pooled and direct address are the same database. */
export const directHost = (host: string) => host.replace(/^([^.]+)-pooler\./, '$1.');

/** An address without a password in the message, because `new URL` would print the whole text. */
export function parseAddress(value: string | undefined, name: string): URL {
  const url = URL.parse(value ?? '');
  if (!url || !/^postgres(ql)?:$/.test(url.protocol))
    throw new Error(`${name} is missing or is not a Postgres address`);
  return url;
}

export function saveSetting(file: string, name: string, value: string): void {
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const kept = lines.filter((line) => !line.startsWith(`${name}=`));
  while (kept.at(-1) === '') kept.pop();
  writeFileSync(file, `${[...kept, `${name}=${value}`].join('\n')}\n`, { mode: 0o600 });
}

/** The owner's address, only when it is the development branch or the host was named on purpose. */
export function ownerAddress(): URL {
  if (existsSync(OWNER_FILE)) process.loadEnvFile(OWNER_FILE);
  const url = parseAddress(process.env.DATABASE_URL_OWNER, 'DATABASE_URL_OWNER');
  if (url.hostname !== directHost(url.hostname))
    throw new Error('DATABASE_URL_OWNER must be the direct address, without -pooler');
  const expected = flags.host ?? process.env.DATABASE_DEV_HOST;
  if (url.hostname !== expected) {
    throw new Error(
      `DATABASE_URL_OWNER points to ${url.hostname}, but expected ${expected ?? 'DATABASE_DEV_HOST'}. To use another database on purpose, name its host with --host`,
    );
  }
  return url;
}

export async function asOwner<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: ownerAddress().href, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}
