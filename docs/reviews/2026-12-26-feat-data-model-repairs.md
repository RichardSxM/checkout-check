# Review, feat/data-model, 2026-12-26 (repairs)

**Reviewed by**: Claude Sonnet 5.6 (author on Claude Opus 5.6)
**Scope**: 17 files, commit 22eee2d only (`apps/web/drizzle/meta` skipped)
**Verdict**: Approve with nits

## Summary
This commit repairs the Major finding and minors 1, 2 and 4 of the earlier review. All four repairs hold up: I could not break the block, the error cleaning or the check on new tables. No blockers or majors. What is left is one small gap in how addresses are compared, and a few nits.

"Proven" means I ran it against PGlite. "Reasoned" means I read the code but did not run it.

## Minor
### 🟡 A trailing dot gets around a block, `apps/web/src/server/shops.server.ts:16`
**Problem**: Proven. A shop at `https://u.test` withdraws. A member then adds `https://u.test.` (with a dot at the end). The new shop has state `none`, so scans without forms run. `http://u.test` gives the same result. `toBaseUrl` is older than this commit, but the new block compares its output as exact text.
**Why it matters**: Both spellings usually reach the same site, so the client's no can be passed by. It takes someone typing it that way. The spec limit ("an address the shop never had counts as a different address") covers these on paper.
**Suggested fix**: Remove the trailing dot in `toBaseUrl`, which the comment there already promises ("the same shop is always written the same way"). Whether `http` and `https` count as one shop is a choice for the owner.

## Nits
- ⚪ `apps/web/src/server/journeys.server.ts:24`, half an emoji (a lone surrogate) in a journey step is still refused by the database and comes out as `DatabaseFailure` 22P02, not as a validation error (proven). No text leaks, and only operators can reach it.
- ⚪ `apps/web/drizzle/0008_address_blocks.sql:13`, both indexes on `address_blocks` skip lifted rows, so deleting a shop reads the whole table to find them (reasoned). This only matters when the table gets large.
- ⚪ `apps/web/src/server/agency.server.ts:125`, `log_operator_visit` runs outside `transact`, so its errors keep the query text. So does `listClosedAgencies` (`closing.server.ts:42`). Both hold ids only (reasoned).
- ⚪ `apps/web/test/data/scans.test.ts:235`, `failed(TRIGGER)` accepts any trigger error, so the test no longer shows that the status rule is the one that refused (reasoned).

## Strengths
- The block is kept in its own table and the state is worked out from two simple questions. The order in `updateShop` is right and the comment says why.
- A lifted block is protected twice, by column rights and by a trigger.
- The error that leaves `transact` has no cause and no query, and the test inspects hidden fields to show it.
- The check on new tables compares the exact rule on both sides, and the test also lists rules that must pass.

## Test coverage
The full data suite passes: 55 of 55. Every new branch has a behaviour test.

Extra probes, all proven, in throwaway scripts outside the repo:
- 1569 random accepted steps (add, allow, withdraw, move, archive, restore) over 250 agencies with up to 4 shops and 3 addresses. No shop at an address with a standing no was ever unblocked, no unblocked shop moved onto a blocked address, and no shop was blocked without a no.
- The check on new tables noticed an open rule for `public`, a rule without `nullif`, a rule on another setting and an open `WITH CHECK` added by `alter policy`. A rule with only the right `WITH CHECK` passes, which is safe because it lets nobody read.

Not proven:
- Races. PGlite has one connection. By reading, the lock order holds, and looking for a block after the address change does close the gap with a withdrawal at the same moment. `pnpm db:check` has no case for a move at the same moment as a withdrawal.
- Withdrawals from before migration 0008 get no block row. The shop itself stays blocked, but adding its address again after archiving would not be (reasoned). The spec settles this, because no database holds real permissions.

I did not connect to Neon or read any `.env` file.
