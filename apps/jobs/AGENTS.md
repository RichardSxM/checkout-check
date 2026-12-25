# Jobs

## Overview

The parts that run the scanner on pages we do not control: the address guard and the guarded browser launch. The start files for the scan, PDF and backup jobs will live here too, but do not exist yet.

## Stack

TypeScript run directly by Node (no build step), `playwright-core`, and `@checkout-check/scanner` from this repo.

## Key files

| File                   | Owns                                                                |
| ---------------------- | ------------------------------------------------------------------- |
| `src/address-guard.ts` | A proxy that only connects to public addresses, on ports 80 and 443 |
| `src/browser.ts`       | Launch settings: sandbox on, all traffic through the guard          |

## Commands

```bash
pnpm --filter @checkout-check/jobs typecheck
node --test apps/jobs/test/address-guard.test.ts     # fast, no browser
node --test apps/jobs/test/guarded-browser.test.ts   # needs Chrome
```

## Conventions

- Never import from `apps/web`. Shared types live in `packages/scanner`.
- The scan job gets no database address and no lasting secret.
- Open pages we do not control only with `guardedLaunch()` and a running guard.
- The guard looks a name up once and connects to exactly the addresses it checked. Keep it that way, because a second lookup could give a private address.
- Never turn Chrome's sandbox off to make something work. Stop and decide on purpose.
- `localTestTargets` skips the address checks. Only tests may use it.
- Keep guard tests that need no browser out of the files that start Chrome.

## Gotchas

- `sandbox.test.ts` is skipped on a Mac, because it reads `/proc`. Look at GitHub Actions for its result.
- Without `<-loopback>` in the proxy settings, Chrome skips the guard for local addresses.

## Agent skills

For the online scan runner (feature 7):

- [cloud-run-basics](../../.agents/skills/cloud-run-basics/): `google/skills`, Cloud Run services and jobs
- [google-cloud-storage-basics](../../.agents/skills/google-cloud-storage-basics/): `google/skills`, file storage and signed links

## Related specs

- [0001 Stack and architecture](../../docs/specs/0001-stack-and-architecture/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
