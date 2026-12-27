# 0002. Data model for agencies, shops and scans

**Date**: 2026-12-25
**Status**: In Progress

## Summary

The web app gets its first real tables: agencies, people, shops, permissions, journeys, scans and findings. Every record carries its agency, and the database itself refuses to show it to anyone else, even when the app has a bug. Later features add their own tables without changing these. The app stops signing in to the database as its owner.

## Requirements

**User stories**:

- As an agency member, I want to see only my own agency's shops and scans, so that client data stays private.
- As an agency member, I want proof of who allowed a scan and when, so that I can answer a client's question later.
- As an owner, I want to restore a shop I removed by mistake, so that a wrong click costs nothing.
- As the operator, I want to repair a journey for any agency, so that scans keep working.

**Acceptance criteria**:

Keeping agencies apart

- **AC-1**: A member of one agency cannot read, add or change another agency's shops, permissions, journeys, scans, checkpoints or findings. This also holds when a query forgets to filter on the agency.
- **AC-2**: Without a chosen agency, the app reads no rows from those tables.
- **AC-3**: The app signs in with a database role that owns nothing and cannot bypass the rules. A check on Neon proves it.
- **AC-4**: One person can be a member of several agencies and works in one at a time.
- **AC-5**: Two agencies can both add the same web address, and neither can find out about the other.

Shops and permission

- **AC-6**: An agency cannot have two active shops with the same web address. An archived shop does not count. The same address with `http` and with `https` is one address.
- **AC-7**: Each permission stays on record with its kind, who gave it, the date, who recorded it, and when and why it ended. A shop has at most one that has not ended, and only the ending can be changed.
- **AC-8**: A journey that fills in forms can only be scanned with a permission that is valid today. Past its end date, only scans without forms are possible.
- **AC-9**: After a permission is withdrawn, every scan of that shop is refused until a new permission is recorded. Changing its address, archiving it, or adding it again does not get around this, in any order. This covers its address at the withdrawal and every later one, with `http` and with `https`.
- **AC-10**: Withdrawing a permission cancels queued scans and asks a running scan to stop.
- **AC-11**: Changing a shop's web address ends its permission and stops its scans as in AC-10.

Journeys and scans

- **AC-12**: Only an operator can add or change a journey. The database refuses it for anyone else.
- **AC-13**: Each change to a journey saves a new version that never changes again, and each scan keeps the exact version and web address it ran with.
- **AC-14**: A journey has at most one scan that is queued or running, also when two people start one at the same moment. The second person gets the current scan back.
- **AC-15**: A scan result is saved completely or not at all, and only once. A scan that did not finish is never stored as finished.

Leaving and deleting

- **AC-16**: An owner can archive a shop or close the agency. It disappears at once, its scans stop, and it can be restored for 30 days. After that everything about it is deleted for good.
- **AC-17**: When a person deletes their account, scans and permissions stay without that person's name. The name of the client who gave permission stays.
- **AC-18**: An agency always has at least one owner, also when two owners leave at the same moment. A closed agency keeps its last owner until it is deleted for good.
- **AC-19**: An operator can open any open agency, and each visit is recorded, also when the work after it fails.

## Decision

**Chosen option**: Option 1: shared tables, guarded by the database.

All agencies share one set of tables. Each row holds its agency, and Postgres row level security (rules inside the database that hide rows) decides what the app may see.

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.agents/skills/neon-postgres/`) · `better-auth-best-practices`, `organization-best-practices` (`better-auth/skills`, `.agents/skills/`)

## Rationale

Reasoning, options and trial results: see [rationale.md](rationale.md).

## Feature design

### Data model

General rules:

- Every `id` is a `uuid` made by the database with `uuidv7()`, which also sorts by time. Better Auth is set to use the same kind.
- Times are `timestamptz`. `granted_on` and `expires_on` are dates in Dutch time (`Europe/Amsterdam`).
- Fixed lists of values are `text` with a `CHECK`, because they are easier to extend than Postgres enums.
- "Person" columns point to `user` and become empty when that person is deleted. The app then shows "verwijderde gebruiker".
- Every agency table has `agency_id`. Links between them include `agency_id`, so a row can never point to another agency's row. Links to a journey or permission also include `shop_id`, and the link to a journey version includes `journey_id`, so a scan cannot mix two shops.
- Links between a scan and its journey, version or permission use `NO ACTION`, so deleting a shop still works. Links to the shop or agency above use `CASCADE`.

**Sign in tables**, made by Better Auth's generator with its organization plugin: `user`, `session`, `account`, `verification`, `organization`, `member`, `invitation`. The agency is `organization`. We add `closed_at` (optional) and `closed_by` (person) to it. `member.role` is `owner` or `member`, and one person is in an agency at most once. `invitation` stays unused until feature 15.

**`operators`**: `user_id` (primary key), `created_at`.

**`operator_access_log`**: `id`, `operator_id` (person), `agency_id`, `opened_at`. At most one row per operator, agency and clock hour (in UTC, because Postgres refuses this index in local time).

**Agency tables**:

| Table | Fields (optional ones marked ?) | Limits |
|---|---|---|
| `shops` | `name`, `base_url`, `platform`?, `created_by`? person, `created_at`, `archived_at`?, `archived_by`? person | One active shop per agency and site (`base_url` without `http://` or `https://`). `base_url` holds only scheme, host and port |
| `permissions` | `number` (counts up, given by the database), `shop_id`, `base_url`, `kind` (`own-site`, `written-permission`), `granted_by_name`, `granted_on`, `expires_on`?, `note`?, `recorded_by`? person, `created_at`, `ended_at`?, `ended_by`? person, `end_reason`? (`withdrawn`, `replaced`, `address-changed`) | One per shop that has not ended. `ended_at` and `end_reason` are filled together. `expires_on` is not before `granted_on`. Once ended, it can never be reopened |
| `address_blocks` | `shop_id` (the shop it came from), `base_url`, `created_at`, `lifted_at`? | One per shop and `base_url` that is not lifted. Only `lifted_at` can be changed, from empty to a time |
| `journeys` | `shop_id`, `name`, `created_at`, `archived_at`? | Name is unique among a shop's active journeys |
| `journey_versions` | `journey_id`, `number`, `steps` (jsonb), `fills_forms`, `created_by`? person, `created_at` | Number is unique per journey. Never changed |
| `scans` | `shop_id`, `journey_id`, `journey_version_id`, `permission_id`?, `base_url`, `status`, `requested_by`? person, `queued_at`, `started_at`?, `ended_at`?, `stop_requested_at`?, `stop_reason`?, `error`? | One per journey that is `queued` or `running`. An end status can never change |
| `checkpoints` | `scan_id`, `position`, `name`, `url`, `title`, `screenshot_key`?, `tab_stops`, `tab_limit_reached` | Position is unique per scan |
| `findings` | `scan_id`, `checkpoint_id`?, `position`, `location`, `rule`, `criteria` (text list), `title`, `fix`, `severity`, `certainty`, `wcag22_only`, `help_url`?, `elements` (jsonb) | Position is unique per scan |

- `platform` is one of `shopify`, `woocommerce`, `magento`, `lightspeed`, `shopware`, `prestashop`, `custom`, `other`.
- `severity` and `certainty` use the same values as `packages/scanner/src/types.ts`.
- `findings.location` is the scanner's own text for where it found the problem. `checkpoint_id` is empty when that is not a page, such as a message after a click.
- `title` and `fix` are stored as they were, so an old report does not change when we improve a text.
- `stop_reason` is one of `permission-withdrawn`, `address-changed`, `shop-archived`, `agency-closed`, `permission-expired`.
- Deleting a shop or agency deletes everything below it. Deleting a person only empties the person columns.

**Left for later features, all additions**: scan tokens, progress and files (7), reviews (10), report links and agency branding (11), schedules (12), alert settings (13), subscriptions (16).

### Scan status

`queued` → `running` → `finished`, `partial` or `failed`, and `queued` → `cancelled` or `failed`.

| Status | Meaning |
|---|---|
| `finished` | The scanner returned `completed: true`, and nobody asked it to stop |
| `partial` | It stopped early, with at least one checkpoint |
| `failed` | It stopped before the first checkpoint, or never gave a result. Findings from before that point are kept |
| `cancelled` | It was stopped while still in the queue |

A running scan that was asked to stop becomes `partial` or `failed`, with `stop_reason` filled, even when the scanner says it completed. A trigger refuses any change to a scan with an end status, except emptying the person column.

### Permission state of a shop

Worked out when needed, never stored. "Newest" means the highest `number`, which is given while the shop is locked.

First look for a block. The shop is `blocked` (no scans) when one of these is true:

- the newest permission of the shop itself ended with `withdrawn`
- `address_blocks` has a row for the shop's current address (with `http` or `https`) that is not lifted, from any shop of this agency, archived ones too

Otherwise look at the shop's own newest permission:

| Newest permission | State |
|---|---|
| None, or ended with `address-changed` | `none`: scans without forms only |
| Not ended, `expires_on` before today | `none`: scans without forms only |
| Not ended, and no `expires_on` or today or later | Its `kind`: all scans |

`address_blocks` remembers which addresses a client's no applies to. Three actions change it, each in its own transaction with the shop locked:

| Action | What happens to the blocks |
|---|---|
| `withdrawPermission` | Adds a block for the shop's current address |
| `updateShop` with another address | Works out the state **before** it ends the permission or changes the address. When that is `blocked`, adds a block for the new address, and the block on the old address stays. When it is not `blocked` and the new address has a block, the move is refused with `address-blocked` and nothing changes |
| `recordPermission` | Lifts every block on the shop's current address, from any shop of this agency. Blocks on other addresses stay |

Adding a block that is already there and not lifted changes nothing.

Blocks are looked up and lifted by site: host and port, without `http://` or `https://`. Another port is another site.

The refusal protects a shop with a valid permission: after a typing mistake, correcting the address would otherwise carry the block to its own address. For a real move, add a new shop at that address and record a permission there. `updateShop` looks for a block after it changed the address, in the same transaction, so "address already in use" comes first and a withdrawal at the same moment is not missed.

So the block follows a shop to each new address, and adding the shop again at any of those addresses keeps it blocked. A new permission lifts the block for the shop it is recorded on and for that address. Another shop whose own newest permission was withdrawn stays blocked, also when it is restored later.

**Limits:** a block on an address ends when the shop it came from is deleted for good, 30 days after it was archived. An address the shop never had, such as with or without `www`, counts as a different address. So does an address it only had before the withdrawal.

### Server functions in `apps/web/src/server/`

This feature builds these as plain functions with tests. Features 5 to 8 put screens and sign in on top. Each one checks its input with Zod and runs inside `withAgency`, except where noted below.

| Function | Key inputs | Output | Who | Key errors |
|---|---|---|---|---|
| `withAgency` | `userId`, `agencyId`, work | Result of the work | Member or operator | No access |
| `createShop` | name, address, platform? | Shop | Member | Address already in use |
| `updateShop` | shop, name?, address?, platform? | Shop | Member | Address already in use, address blocked |
| `getPermissions` | shop | State, and the full history | Member | Not found |
| `archiveShop`, `restoreShop` | shop | Shop | Owner | Address in use again, 30 days passed |
| `recordPermission` | shop, kind, name, date, end date?, note? | Permission | Member | End date in the past, permission date in the future, archived |
| `withdrawPermission` | shop | Permission | Member | Nothing to withdraw |
| `saveJourney` | shop, journey?, name, steps | New version | Operator | Invalid steps, double checkpoint name |
| `requestScan` | journey | Scan, and whether it is new | Member | Blocked, permission needed, archived |
| `startScan` | scan | Scan, now `running` or `cancelled` | See below | Not queued |
| `saveScanResult` | scan, scanner result | Scan | See below | Not running, already saved |
| `listShops`, `listArchivedShops`, `listJourneys`, `listScans`, `getScan` | shop?, cursor? or id | At most 50 per page, newest first | Member | Not found |
| `listClosedAgencies` | none | Own closed agencies with days left, or all of them for an operator | Owner or operator | None |
| `closeAgency`, `restoreAgency` | agency | Agency | Owner to close, owner or operator to restore | 30 days passed |

- A row of another agency gives "not found", never "no access".
- An operator can do what a member can, plus change journeys and restore. Closing an agency and archiving shops stay with the owner.
- Someone who is both a member and an operator keeps their member role and also gets the operator's rights. Their visits are recorded.
- `startScan` and `saveScanResult` are only called by tests in this feature. Feature 7 decides how the scan job proves which scan it is. They do not use `withAgency`, but the database function `enter_scan(scan)`, which finds the agency from the scan. That also works for a closed agency, so a running scan can still be saved and never blocks its journey after a restore.
- `startScan` works out the permission state again. When the scan is no longer allowed, it becomes `cancelled` with a `stop_reason`.
- `saveScanResult` begins by changing the status only where it is still `running`. When no row changes, it stops, so a result cannot be saved twice.
- Creating an agency belongs to feature 5, and archiving a journey to feature 14. Until then, tests fill those values directly.
- `restoreAgency` works on a closed agency, which `enter_agency` refuses. It uses its own narrow database function that checks the person, the role and the 30 days.

### Value sourcing

| Action | Value | Source |
|---|---|---|
| Every action | The person | Input `userId`. Feature 5 takes it from the session |
| Every action | The agency | Input `agencyId`, checked by `enter_agency` against `member` or `operators` |
| Every action | "Today" | Database time in `Europe/Amsterdam` |
| `createShop`, `updateShop` | `base_url` | Origin of the typed address, made by `new URL()`. Only `http` and `https`. A dot at the end of the host is removed. When the result equals the current address, nothing ends |
| `recordPermission` | `base_url` | The shop's address at that moment |
| `recordPermission` | `ended_at` of the one before | Same transaction, reason `replaced` |
| `recordPermission` | `granted_on` | Typed in, today or earlier |
| `withdrawPermission` | `base_url` of the block | The shop's current address, which is also the permission's |
| `updateShop` | `base_url` of the block | The new address, only when the shop was `blocked` before the change |
| `recordPermission` | `lifted_at` | Database time, on the blocks for the shop's current address |
| `saveJourney` | `baseUrl` for `parseJourney` | The shop's current address |
| `saveJourney` | `permission` for `parseJourney` | Always `own-site`, only to check the steps. `requestScan` and `startScan` decide what may really run |
| `saveJourney` | `name` for `parseJourney` | The journey's name |
| `saveJourney` | `number` | Highest number of that journey plus 1, with the journey row locked |
| `saveJourney` | `fills_forms` | True when `steps` has a `fill` or `select` |
| `requestScan` | `journey_version_id` | The journey's highest version |
| `requestScan` | `permission_id` | The shop's valid permission, else empty |
| `requestScan` | `base_url` | The shop's current address |
| `startScan` | `started_at`, `permission_id` | Database time, and the shop's valid permission at that moment |
| Stopping a scan | `stop_requested_at`, `stop_reason` | Database time, and the action that stopped it |
| `saveScanResult` | `status` | `stop_requested_at`, then the scanner's `completed` and number of checkpoints, as in the status table |
| Every end status | `ended_at` | Database time |
| `saveScanResult` | `error` | The scanner's `error`, for `partial` and `failed` |
| `saveScanResult` | `checkpoint_id` | The checkpoint whose name equals the finding's `checkpoint`, else empty |
| `saveScanResult` | `screenshot_key` | Empty until feature 7 stores files |
| Restore | Days left | 30 days after `archived_at` or `closed_at` |
| New agency | `slug`, which Better Auth requires | Random, never shown |
| Deleted person | "verwijderde gebruiker" | Shown when a person column is empty |

### Key invariants

- **Locks are always taken in the same order: agency, shop, then the rest.** `enter_agency` and `enter_scan` take a shared lock on the agency (`FOR SHARE`). Actions that affect scanning (`requestScan`, `startScan`, `saveScanResult`, permission, address, archive) and `saveJourney` then lock the shop (`FOR NO KEY UPDATE`). Closing an agency takes the agency's own lock (`FOR NO KEY UPDATE`), so it waits for work in progress and new work waits for it.
- `closed_at` and `archived_at` are read after the lock, at the normal `READ COMMITTED` level. `withAgency` tries once more after a deadlock.
- Locking one shop is enough for the shared address blocks. Only the active shop at an address adds or lifts a block there, and the unique index on active shops allows one per agency and site, so also one for `http` and `https` together. A second shop that moves or is added there waits or is refused. So the blocks depend on that index.
- An ended permission cannot be changed, except emptying the person columns. A trigger guards this, because column rights alone would let a bug reopen it.
- A check at the end of the transaction guards the last owner. It locks the agency, counts the owners, and skips an agency that is being deleted for good.
- The rules that say "at most one" are unique indexes, not only checks in code.
- `saveJourney` uses the scanner's own `parseJourney`, so the order safety rules stay in one place. It also refuses two checkpoints with the same name, because findings are matched by name.
- `requestScan` checks permission, and the scan later passes the permission kind to `parseJourney`, which refuses forms again. `startScan` checks it once more.
- `closed_at` and `archived_at` hide data in every list and refuse new work.

### Security model

Privacy law (GDPR) applies: these tables hold names and email addresses.

- **`withAgency` is the only way to the agency tables**, apart from the scan job's `enter_scan`. It opens a transaction and calls the database function `enter_agency(user, agency)`. That function checks membership, refuses a closed agency, sets the agency and whether the person is an operator for this transaction only, and returns the role. For an operator, `withAgency` first saves the visit with `log_operator_visit` in its own transaction, so it stays when the work fails.
- **Row rules** on all agency tables compare `agency_id` with `nullif(current_setting('app.agency_id', true), '')::uuid`. Without `nullif`, a used connection gives an error instead of no rows. Journeys and their versions have an extra `RESTRICTIVE` rule that requires an operator for adding and changing.
- **The app role** (`checkout_app`) gets only what it needs:
  - Agency tables: read and add. It may change only the columns that are meant to change, such as the ending of a permission. It cannot delete.
  - Sign in tables: read, add, change and delete, because Better Auth needs that. Only the sign in code uses them. The exception is `organization`: the app role cannot delete it, and cannot change `closed_at` or `closed_by`. Better Auth's own delete action is on by default and would erase the agency at once, so `disableOrganizationDeletion` is also set.
  - `operators` and `operator_access_log`: nothing. Only the database functions reach them.
- **Database functions** that work with the owner's rights have a fixed `search_path` and can only be called by the app role: `enter_agency`, `enter_scan`, `is_operator`, `log_operator_visit`, `close_agency`, `restore_agency`, `list_closed_agencies`. The purge function can only be called by the owner for now. Feature 7 lets its hourly run call it.
- **Limit of this protection:** it stops forgotten filters and wrong ids. It does not stop someone who can run their own SQL as the app role, because they could set the agency themselves. So all queries go through Drizzle with parameters, never pasted text.
- Logs hold ids, never names, email addresses or notes. A raw database error holds the query with everything that was typed in. So `transact` replaces each database error it does not know with one that keeps only the error code and the name of the constraint, without the original as its `cause`.
- Typed text with a zero character is refused by Zod, because Postgres cannot store it. This includes every text inside a journey's `steps`.

### Configuration required

- `DATABASE_URL`: changes to the app role, on the pooled address.
- `DATABASE_URL_OWNER`: new, the owner on the direct address (no `-pooler`). Only for migrations and setup. It lives in `.env.owner` in the root folder (ignored by git), so the running app never loads it.
- `DATABASE_DEV_HOST`: new, in the same file. The host name of the development branch, because a Neon address does not contain the branch name.

Commands to add, all for the development branch: `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:setup` (gives the app role a random password and writes `apps/web/.env`), `pnpm db:check` (the checks on Neon), `pnpm db:operator <email>` and `pnpm db:purge`. They never print a password. Each refuses to run when the host differs from `DATABASE_DEV_HOST`, unless you pass the other host by name. The first `db:setup` moves the current owner address out of `apps/web/.env`, after you confirm that its host is the development branch.

### Critical test scenarios

In PGlite, on every push. Its standard user skips all row rules, so every test first switches to `checkout_app`:

- A member of agency A tries every read and write on agency B's rows, with and without a filter, verifies **AC-1**, **AC-2**, **AC-5**
- "No agency chosen" is also tried on a connection that served an agency before, verifies **AC-2**
- One person switches between two agencies and sees only the chosen one, verifies **AC-4**
- The same address is refused twice, and allowed after archiving, verifies **AC-6**
- An operator visits an agency and the work fails, and the visit is still recorded, verifies **AC-19**
- A scan that mixes two shops is refused, verifies **AC-13**
- A permission is recorded, expires, is withdrawn and is replaced, with a journey with and without forms at each step, verifies **AC-7**, **AC-8**, **AC-9**
- An ended permission or scan cannot be reopened, verifies **AC-7**, **AC-15**
- Withdraw, archive, add the same address again, and the scan is refused until a new permission, verifies **AC-9**
- Withdraw, change address, archive, add the new address, and the scan is refused. The same for the old address, verifies **AC-9**
- Withdraw, archive, add the same address again, change the new shop's address, and the scan is refused, verifies **AC-9**
- A restored shop withdraws after another shop at that address had a newer permission. Archive it, add the address again, and the scan is refused, verifies **AC-9**
- A shop with a valid permission moves to a blocked address and is refused, and its permission and scans stay as they were. A blocked shop may make the same move, verifies **AC-9**, **AC-11**
- After a no at `https`, the same address with `http` or a dot at the end is blocked too, and one permission lifts both, verifies **AC-9**
- A new permission lifts the block for its own address and not for the shop's earlier one, verifies **AC-9**
- For every agency table, a member of A tries to add a row for B and to change B's rows with direct queries, verifies **AC-1**
- A table whose rule lets any row be added (`with check (true)`) is noticed by the check on new tables, verifies **AC-1**
- A database error on a note with a name in it shows neither, verifies the logging rule
- A scan is asked to stop but completes, and another ends after its agency closed, verifies **AC-15**, **AC-16**
- Withdraw, change address and archive while one scan is queued and one is running, verifies **AC-10**, **AC-11**, **AC-16**
- A member tries to save a journey through the app and with a direct query, verifies **AC-12**
- A real scan of the demo shop is saved and read back with the same findings, and a second save is refused, verifies **AC-13**, **AC-15**
- A shop and an agency are purged after 30 days and not a day earlier, and another agency keeps everything, verifies **AC-16**
- The app role tries to delete an agency directly and is refused, verifies **AC-16**
- A person is deleted, and the last owner is refused, also for a closed agency, verifies **AC-17**, **AC-18**

On Neon's development branch, with `pnpm db:check`, using made up agencies that it removes afterwards. For "at the same moment", one connection holds the lock and the check proves that the other one waits:

- The app role owns no tables, cannot bypass the rules and cannot read across agencies, verifies **AC-1**, **AC-3**
- Two connections start the same scan, and two owners leave, at the same moment, verifies **AC-14**, **AC-18**
- A withdrawal and a new scan at the same moment never leave a scan that may run, verifies **AC-9**, **AC-10**
- A withdrawal and a move at the same moment, and a move to an address whose block is still being saved, never lose the block, verifies **AC-9**
- An agency closes while a shop is added and a permission is recorded, and nothing is left active, verifies **AC-16**

## Build plan

Tracer Bullet: first one thin path through every layer, then widen it.

1. [x] Add `better-auth`, `drizzle-kit` and `@electric-sql/pglite` (tests only), the generated sign in tables, `operators` and the access log, and the first migration with the app role, verified in PGlite, satisfies **AC-3**, **AC-4**, **AC-19**
2. [x] Add `shops` with its rules, `enter_agency`, `withAgency`, `createShop` and `listShops`, with the first test that agencies stay apart, satisfies **AC-1**, **AC-2**, **AC-4**, **AC-5**, **AC-6**, **AC-19**
3. [x] Add the `db:` commands except `db:purge`, migrate Neon's development branch, move the app to the app role, and prove it with `pnpm db:check`. The home page must still say "verbonden", satisfies **AC-1**, **AC-3**
4. [x] Add permissions, the permission state and `getPermissions`, satisfies **AC-7**, **AC-8**, **AC-9**
5. [x] Add journeys, versions, `saveJourney` and `listJourneys`, satisfies **AC-12**, **AC-13**
6. [x] Add scans, `requestScan`, `startScan` and `updateShop`, with stopping on withdrawal and address change, satisfies **AC-8**, **AC-9**, **AC-10**, **AC-11**, **AC-13**, **AC-14**
7. [x] Add checkpoints, findings, `saveScanResult`, `listScans` and `getScan`, and save a real demo shop scan, satisfies **AC-13**, **AC-15**
8. [x] Add archive, close and restore with their lists, stopping scans on both, the purge with `db:purge`, deleting a person and the last owner rule, satisfies **AC-9**, **AC-10**, **AC-16**, **AC-17**, **AC-18**
9. [x] Extend the separation test so it finds every table with `agency_id` by itself and fails when one has no rules, add the double click checks to `pnpm db:check`, and run it, satisfies **AC-1**, **AC-3**, **AC-9**, **AC-10**, **AC-14**, **AC-16**, **AC-18**

After the review of 2026-12-26:

10. [x] Add `address_blocks` with its row rules, column rights and a trigger that keeps a lifted block lifted, use it in `permissionState`, `withdrawPermission`, `updateShop` and `recordPermission`, and test every order of steps above. No old rows need copying, because no database holds real permissions yet, satisfies **AC-9**
11. [x] Let the check on new tables read both sides of every permissive rule, `USING` and `WITH CHECK`. Each side that is set must compare the agency, and at least one must be set. Also try direct adds and changes across agencies on every agency table, satisfies **AC-1**
12. [x] Clean unknown database errors in `transact` and refuse the zero character in typed text and journey steps, satisfies the logging rule in the security model
13. [x] Migrate Neon's development branch and run `pnpm db:check` again, satisfies **AC-1**, **AC-3**, **AC-9**

After the review of the repairs:

14. [x] Count `http` and `https` as one site in the block and in the index on active shops, remove a dot at the end of the host, add the move and withdrawal case to `pnpm db:check`, migrate Neon's development branch and run it, satisfies **AC-6**, **AC-9**

## Consequences

**Positive**:

- A forgotten filter shows nothing instead of another agency's data.
- You can prove which permission and which steps belong to any old scan.
- Later features add tables and do not rebuild these.

**Negative / tradeoffs**:

- Every query needs a transaction and a membership check, which costs a few milliseconds.
- A new agency table needs its rules in the same migration. The test in task 9 guards this.
- Link columns that include the agency make the tables wider and the migrations longer.
- PGlite runs Postgres 19 and Neon runs 18, so `pnpm db:check` stays needed before a merge that changes the database.
- Members who find a broken journey must wait for you.
- A shop that is not blocked cannot move to a blocked address. You add a new shop there instead.
- A wrong address typed for a blocked shop becomes blocked too, until a permission is recorded there.
- The last owner of a closed agency can only delete their account after the agency is gone, at most 30 days later.
- Neon can still restore deleted data for up to 6 hours, and later our own backups for 30 days. The privacy statement (feature 17) must say so.

**Neutral**:

- The sign in tables exist before sign in works.
- Nothing is applied to Neon's `main` branch until the app goes online.

## Follow-up

- [ ] Feature 5: create an agency together with its first owner, and explain why a last owner cannot delete their account yet.
- [ ] Feature 5: delete an account in one transaction that locks the person's agencies first, in order of id, and tries once more after a deadlock. A plain delete locks shops before the agency and could get stuck against a scan request.
- [ ] Feature 14: archive a journey.
- [ ] Feature 7: add scan tokens and progress, call `startScan` when a queued scan starts, let a running scan see `stop_requested_at`, and call the purge every hour. The purge must delete the screenshots before the rows.
- [ ] Feature 15: limit Better Auth's roles to owner and member, because it also offers admin.
- [ ] Feature 17: name how long deleted data stays in backups.
- [ ] Feature 19: the backup role must read every agency, as spec 0001 describes.
