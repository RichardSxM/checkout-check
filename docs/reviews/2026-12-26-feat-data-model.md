# Review, feat/data-model, 2026-12-26

**Reviewed by**: Claude Sonnet 5.6 (author on Claude Opus 5.6)
**Scope**: 57 files, branch vs main (`pnpm-lock.yaml` and the Drizzle meta files skipped)
**Verdict**: Changes requested

## Summary
This change adds the data model for agencies, shops, permissions, journeys and scans, guarded by row level security. The separation between agencies is solid. I found no path through the server functions where one agency reads or changes another's rows. The main problem is the block after a withdrawn permission. You can lose it by changing a shop's address, which breaks the promise of AC-9.

"Proven" means I ran it against PGlite. "Reasoned" means I read the code but could not run it.

## Major
### 🟠 A withdrawn permission stops blocking after an address change, `apps/web/src/server/permissions.server.ts:44`
**Problem**: The block is worked out from permission rows only. Each row keeps the address from the day it was recorded. A change of address does not carry the block to the new address. Proven, two ways:

1. A blocked shop moves from `https://shop.test` to `https://www.shop.test`. It is still blocked. Now archive it and add the `www` address again. The state is `none`, so scans without forms run.
2. A withdrawn shop is archived and the old address is added again. The new shop is blocked. Now change its address. The state is `none` at once. Any member can do this.

**Why it matters**: The client said no, and the product can visit their site again without a new permission. AC-9 says every scan of that shop is refused until a new permission is recorded. The spec also says that changing the address of a blocked shop keeps it blocked, "and adding the shop again does too". The code follows the state table in the spec, so the hole is in that table as well.
**Suggested fix**: Ask the owner how the block should follow a shop. One option is to record the block for the new address when a blocked shop moves. Then update the spec table and add both sequences as tests. The current test "a blocked shop stays blocked at another address" only covers the shop that had the withdrawal itself.

## Minor
### 🟡 A later withdrawal can be hidden by an older record of another shop, `apps/web/src/server/permissions.server.ts:58`
**Problem**: "Newest for this address" means the highest `number`, not the latest withdrawal. Proven:
record on shop 1, archive it, record on shop 2 at the same address, archive it, restore shop 1, withdraw on shop 1, archive it, add the address again. The state is `none`.
**Why it matters**: The client's last word was no, and it is lost. It takes many steps, so it is less likely than the finding above.
**Suggested fix**: Settle this together with the Major finding. For example, order by the time a permission ended when you look for a block, or block when any withdrawal for the address is newer than the last record.

### 🟡 Database errors carry names and notes in their message, `apps/web/src/server/agency.server.ts:78`
**Problem**: `transact` passes unknown errors on as they are. A Drizzle error message holds the query and every parameter. I proved it with a zero character in `note`: the message held the client's name and the note. Zod accepts that character in `name`, `grantedByName` and `note`, so it is easy to trigger. Any other database error does the same.
**Why it matters**: The spec says logs hold ids, never names, email addresses or notes. No screen calls these functions yet. The first server function that lets the error through will log it.
**Suggested fix**: Replace unknown database errors with one that keeps only the code and constraint name. Also refuse or strip the zero character in the typed fields.

### 🟡 Deleting an owner's account takes locks in the wrong order, `apps/web/drizzle/0007_leaving.sql:14`
**Problem**: Reasoned, because PGlite has one connection. Deleting a user first empties person columns, which locks shop rows. At commit, the last owner trigger then locks the agency. A scan request takes the agency first and then the shop. The two can wait for each other.
**Why it matters**: The spec says locks are always taken as agency, shop, rest. Your own work is retried once. A delete through Better Auth does not go through `transact`, so it can fail with a raw deadlock error.
**Suggested fix**: In feature 5, delete accounts through `transact`, or lock the person's agencies before the delete. Note it in the follow up list of the spec.

### 🟡 The guard for new tables misses an open `WITH CHECK`, `apps/web/scripts/unguarded.ts:9`
**Problem**: The query only reads the `USING` text of a policy. A policy with the right `USING` and `with check (true)` passes. I proved it. Such a table lets one agency add rows for another.
**Why it matters**: The spec relies on this test to guard every later table. No current table has this fault.
**Suggested fix**: Also check the `WITH CHECK` text when it is set, and add this case to the separation test.

### 🟡 Writes across agencies are only tested for shops, `apps/web/test/data/separation.test.ts:31`
**Problem**: The test over all tables only reads. Direct insert and update attempts against another agency exist for `shops` only. The spec asks for every read and write on agency B's rows.
**Why it matters**: A later change to a policy or grant on `permissions`, `scans`, `checkpoints` or `findings` could open writes while all tests stay green.
**Suggested fix**: In the test over all tables, also try an insert and an update on B's rows from A, and expect a refusal or zero rows.

## Nits
- ⚪ `apps/web/src/server/schema/agency.ts:64`, `number` comes from one counter for all agencies. `getPermissions` returns it, so gaps show how busy other agencies are. Keep it on the server.
- ⚪ `apps/web/src/server/schema/agency.ts:86`, `permissions_one_active` is on `shop_id` alone. With a direct query and another agency's shop id, the error tells whether that shop has an open permission (proven). The server functions are not affected. Adding `agency_id` to the index closes it.
- ⚪ `apps/web/drizzle/0007_leaving.sql:36`, when an operator restores a closed agency, nothing records who did it.
- ⚪ `apps/web/drizzle/0002_enter_agency.sql:2`, the app role can insert an `organization` with `closed_at` already set. Only updates are limited.
- ⚪ `apps/web/scripts/owner.ts:34`, `mode: 0o600` only applies to a new file. An existing `.env` keeps its old rights.

## Strengths
- Links between rows include `agency_id`, and also `shop_id` or `journey_id`. A row cannot point across agencies or mix two shops.
- Agency settings are set for one transaction only, and `nullif` handles a used connection. Nothing leaks between pooled connections.
- The definer functions have a fixed `search_path`, public execute is revoked, and a test lists exactly which functions the app may not call.
- The same moment checks wait until a connection really waits for a lock, so they cannot pass by luck.
- Purge and restore cope well with running at the same time.

## Test coverage
Coverage is good. Each criterion has behaviour tests against a real Postgres, run as the limited role. A real demo scan is saved and read back.

Gaps:
- The address change sequences above.
- Writes across agencies for most tables (see Minor).
- Row locks are only proven by `pnpm db:check`, which runs by hand on Neon. CI stays green if a lock is removed. The spec accepts this, so run that command before every merge that touches locks.

I did not rerun the full suite, and I did not connect to Neon. I found no secrets tracked by git. Only `apps/web/.env.example` is tracked, with placeholder values.
