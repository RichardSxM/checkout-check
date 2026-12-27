# Verify: data model · spec 0002 · updated 2026-12-27

_Steps derived from spec 0002 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

There are no screens yet, so most steps are commands. Use the Neon `development` branch, never `main`.

## UI / manual

- [x] Run `pnpm dev` and open `localhost:3000` → the page says "verbonden", signed in as the limited role → AC-3
- [x] Look at the names in `apps/web/.env` and `.env.owner`, without showing the values → the first only has `DATABASE_URL` for `checkout_app`, the second has the owner's address, and git ignores both → AC-3

## Commands

- [x] `pnpm db:generate` → "No schema changes", so the migrations match the tables in code
- [x] `pnpm db:migrate` → "The database has all migrations"
- [x] `pnpm db:migrate --host=another.example` → refused, because the host is not the one in `DATABASE_URL_OWNER`
- [x] `pnpm db:check` → six lines that start with "ok", and no made up agencies left on Neon → AC-1, AC-2, AC-3, AC-9, AC-10, AC-14, AC-16, AC-18
- [x] `node --test apps/web/test/data.test.ts` → no failures → all criteria
- [x] `node --test apps/web/test/data/separation.test.ts` → a table without rules is noticed → AC-1, AC-2

After the repairs of the review:

- [x] `pnpm db:generate` → "No schema changes", with `address_blocks` included → AC-9
- [x] `pnpm db:migrate`, then `pnpm db:check` → seven lines that start with "ok", one of them for a move and a withdrawal at the same moment → AC-1, AC-3, AC-6, AC-9
- [x] `node --test apps/web/test/data/blocks.test.ts` → no failures: a block follows a shop in every order of steps and however the address is typed, and a database error shows no names or notes → AC-9, AC-11
- [x] `node --test apps/web/test/data/separation.test.ts` → no failures: an open rule for writing is noticed, and no table takes a row for another agency → AC-1

## Where values come from

Each value below has a test that changes its source.

| Value | Try this | Expect | Test file |
|---|---|---|---|
| Person and agency | Use your own person with another agency's id | "no-access" | `agencies` |
| "Today" | End a permission today, then yesterday, in Dutch time | Valid today, not the day after | `permissions` |
| Shop address | Type capitals, a path, port 443, a dot at the end or no `https://` | One fixed form, or refused | `agencies` |
| Date of permission | Type a date in the future | Refused | `permissions` |
| Address of a permission | Record one, then change the shop's address | The old address stays on record | `permissions`, `scans` |
| Address of a block | Withdraw, then change the address twice | All three addresses are blocked | `blocks` |
| Site of a block | After a no at `https`, add the same address with `http` | Blocked there too | `blocks` |
| Block on a new address | Move a shop that is not blocked to a blocked address | "address-blocked", and nothing changes | `blocks` |
| When a block is lifted | Record a permission at the second address | Lifted there, the first stays blocked | `blocks` |
| End of the permission before | Record a second one | The first ends with "replaced" | `permissions` |
| Steps check | Save a step that leaves the shop's site | Refused by the scanner's own check | `journeys` |
| Version number and "fills forms" | Save again without the form | Number 2, and "fills forms" is off | `journeys` |
| Version, address and permission of a scan | Change the journey while the scan waits | The scan keeps its version | `scans` |
| Permission at the start | Let it expire while the scan waits | Cancelled with "permission-expired" | `scans` |
| Scan status | Ask it to stop, then report "completed" | `partial`, never `finished` | `scans` |
| Page of a finding | A finding that has no saved checkpoint | Kept, without a page | `scans` |
| Days left | 30 days ago, and one minute less | Gone, and 1 day left | `leaving` |
| Deleted person | Delete someone who recorded a permission | Person empty, client's name stays | `leaving` |

Not covered here, because no code fills them yet: the screenshot key (feature 7), the random agency `slug` (feature 5) and the text "verwijderde gebruiker" (features 6 and 8).

## Acceptance criteria coverage

- AC-1, AC-2: `agencies`, `separation`, `db:check` · AC-3: `agencies`, `db:check` · AC-4, AC-5, AC-6, AC-19: `agencies`
- AC-7: `permissions` · AC-8: `permissions`, `scans` · AC-9: `blocks`, `permissions`, `scans`, `leaving`, `db:check` · AC-10: `scans`, `db:check` · AC-11: `scans`, `blocks` · AC-12: `journeys` · AC-13: `journeys`, `scans`
- AC-14: `scans`, `db:check` · AC-15: `scans` · AC-16, AC-18: `leaving`, `db:check` · AC-17: `leaving`
