import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { directHost, flags, ownerAddress, parseAddress, saveSetting } from '../scripts/owner.ts';

const script = fileURLToPath(new URL('../scripts/db.ts', import.meta.url));
const owner = 'postgresql://owner:geheim@db.dev.test/shop';
const before = { ...process.env };
// A setting that is already there wins from the real .env.owner, so these tests never reach a real database.
beforeEach(() => {
  Object.assign(process.env, { DATABASE_URL_OWNER: owner, DATABASE_DEV_HOST: 'db.dev.test', DATABASE_URL: owner });
});
afterEach(() => {
  delete flags.host;
  for (const name of ['DATABASE_URL_OWNER', 'DATABASE_DEV_HOST', 'DATABASE_URL']) {
    if (before[name] === undefined) delete process.env[name];
    else process.env[name] = before[name];
  }
});

test('the owner address is only given for the development branch, or a host named on purpose', () => {
  assert.equal(ownerAddress().hostname, 'db.dev.test');

  process.env.DATABASE_DEV_HOST = 'db.other.test';
  assert.throws(ownerAddress, /points to db\.dev\.test, but expected db\.other\.test/);
  flags.host = 'db.dev.test';
  assert.equal(ownerAddress().hostname, 'db.dev.test');
  flags.host = 'db.third.test';
  assert.throws(ownerAddress, /expected db\.third\.test/);
});

test('the pooled address is refused for the owner, and known as the same database', () => {
  process.env.DATABASE_URL_OWNER = 'postgresql://owner:geheim@db-pooler.dev.test/shop';
  assert.throws(ownerAddress, /must be the direct address/);
  assert.equal(directHost('db-pooler.dev.test'), 'db.dev.test');
  assert.equal(directHost('db.dev.test'), 'db.dev.test');
});

test('a missing or wrong address gives a message without its value', () => {
  for (const value of [undefined, '', 'geheim', 'https://owner:geheim@db.dev.test/shop']) {
    assert.throws(() => parseAddress(value, 'NAME'), { message: 'NAME is missing or is not a Postgres address' });
  }
});

test('saving a setting replaces only that one, in a file only you can read', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'checkout-check-'));
  try {
    const file = join(dir, '.env');
    saveSetting(file, 'ONE', '1');
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    await writeFile(file, '# note\nONE=1\nONE_MORE=2\n\n');
    saveSetting(file, 'ONE', '3');
    assert.equal(await readFile(file, 'utf8'), '# note\nONE_MORE=2\nONE=3\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const run = (...args: string[]) =>
  new Promise<{ code: unknown; output: string }>((resolve) => {
    execFile(process.execPath, [script, ...args], { env: process.env, timeout: 30_000 }, (error, stdout, stderr) =>
      resolve({ code: error ? error.code : 0, output: stdout + stderr }),
    );
  });

test('every database command refuses another host and never prints the password', async () => {
  process.env.DATABASE_DEV_HOST = 'db.other.test';
  const commands = [['migrate'], ['setup'], ['check'], ['purge'], ['operator', 'iemand@voorbeeld.test']];
  for (const { code, output } of await Promise.all(commands.map((args) => run(...args)))) {
    assert.equal(code, 1, output);
    assert.match(output, /points to db\.dev\.test, but expected db\.other\.test/);
    assert.doesNotMatch(output, /geheim/);
  }
});

test('an unknown command and an operator without an address explain what to type', async () => {
  const [unknown, operator] = await Promise.all([run('drop'), run('operator')]);
  assert.deepEqual([unknown.code, operator.code], [1, 1]);
  assert.match(unknown.output, /Use one of: migrate, setup, operator, check, purge/);
  assert.match(operator.output, /pnpm db:operator <email>/);
});
