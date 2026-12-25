import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { checkDatabase, db } from '../src/server/db.server.ts';

const before = process.env.DATABASE_URL;
let logged: string[];
beforeEach(() => {
  logged = [];
  mock.method(console, 'error', (...parts: unknown[]) => {
    logged.push(parts.join(' '));
  });
});
afterEach(() => {
  mock.restoreAll();
  if (before === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = before;
});

// The connection is made once and then kept, so the tests without a usable address come first.
test('a missing or wrong address gives a clear message that never holds the value', async () => {
  for (const value of [undefined, '', 'geheim', 'https://user:geheim@db.example/shop']) {
    if (value === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = value;
    assert.throws(() => db(), { message: 'DATABASE_URL is missing or is not a Postgres address' });
    assert.equal(await checkDatabase(), 'unavailable');
  }
  assert.equal(logged.length, 4);
  assert.ok(!logged.join().includes('geheim'));
});

test('an unreachable database is reported as unavailable, without the password in the log', async () => {
  process.env.DATABASE_URL = 'postgresql://user:geheim@127.0.0.1:1/shop';
  assert.equal(await checkDatabase(), 'unavailable');
  assert.match(logged.join(), /Database check failed: .*ECONNREFUSED/);
  assert.ok(!logged.join().includes('geheim'));
});
