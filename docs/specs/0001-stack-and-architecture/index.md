# 0001. Stack and architecture for the web app and online scans

**Date**: 2026-12-22
**Status**: In Progress
**Decision accepted**: 2026-12-22

## Summary

checkout-check becomes one web app plus a separate, short lived scan job that runs real Chrome in Google Cloud. The existing scanner is reused. The scan job opens pages we do not control, so it holds no database access and no lasting secrets. At 300 scans a month the expected cost is about €1 a month, well under the €10 limit, but two free plans still need a check.

## Decision

**Chosen option**: Option 1: one app and separate scan jobs on Google Cloud Run, with Neon Postgres.

Build one TanStack Start app on Cloud Run in Frankfurt, and start each scan as its own Cloud Run job execution (a container that runs once and stops).

**Implementation skills** (all in `.agents/skills/`):
`tanstack-start-best-practices` (`deckardger/tanstack-agent-skills`) · `neon-postgres` (`neondatabase/agent-skills`) · `better-auth-best-practices`, `better-auth-security-best-practices`, `organization-best-practices` (`better-auth/skills`) · `react-aria` (`react-aria.adobe.com`) · `resend` (`resend/resend-skills`) · `cloud-run-basics`, `google-cloud-storage-basics` (`google/skills`) · `sentry-tanstack-start-sdk` (`getsentry/sentry-for-ai`) · `playwright-best-practices` (`currents-dev/playwright-best-practices-skill`)

Where a skill and `AGENTS.md` disagree, `AGENTS.md` wins. This matters most for the order safety rules.

## Rationale

Reasoning, options, cost sources and references: see [rationale.md](rationale.md).

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Pattern | One app plus one isolated scan job | Simplest shape that keeps untrusted pages away from agency data |
| Language | TypeScript on Node 24 | Already in use |
| Framework | TanStack Start with React | Engineer's choice: light, strong types |
| API shape | Server functions for screens, a few HTTP routes for machines | No separate API to maintain |
| Input checks | Zod on every server function and route | One way to check data from outside |
| Database | Neon Postgres, Frankfurt (`aws-eu-central-1`) | Free to start, already known, close to the app |
| Database access | Drizzle with `pg` (node-postgres) | Typed, supports row level security and transactions |
| Sign in | Better Auth with its organisation plugin | Accounts stay in our EU database, teams included |
| App hosting | Cloud Run service, `europe-west3`, scales to zero | Same vendor and region as the scans |
| Scan server | Cloud Run Jobs, `europe-west3` | A fresh container per scan, within the free limits |
| Browser | Chromium from the official Playwright image | Browser and Playwright match, because both are pinned to one exact version |
| Files | Private Google Cloud Storage bucket, `europe-west3` | Same permissions system, deletes by age |
| Schedules | Google Cloud Scheduler | Works while the app sleeps |
| Email | Resend with React Email | Already known |
| Payments | Stripe Billing | Plan changes, invoices and payment retries are built in |
| Components | React Aria Components with Tailwind | Accessibility is its main focus |
| Report PDF | Chromium in a second Cloud Run job | One report design for web and PDF |
| Monitoring | Sentry (EU data region) plus Google logs | Groups errors from app and scans, and alerts you |
| Secrets | Google Secret Manager | Each part can read only its own secrets |
| Code and releases | GitHub with GitHub Actions | Checks on every push, no stored Google key |
| Cloud setup | One `gcloud` script in the repo that is safe to run again | Reviewable, no extra tool |
| Tests | Node test runner, plus Playwright for screens | Existing tests stay |
| Lint and format | Biome | One fast tool |
| Environments | Local and production | Lowest upkeep for one person |

### Code layout

One repo with pnpm workspaces:

| Folder | Holds |
|---|---|
| `packages/scanner` | Today's `src/` and `test/`, the command line tool and the demo shop |
| `apps/web` | The TanStack Start app, database schema and emails |
| `apps/jobs` | Start files for the scan, PDF and backup jobs, plus the address guard |
| `infra` | The `gcloud` setup script and container files |

- `apps/jobs` never imports from `apps/web`. Shared types live in `packages/scanner`.
- The scanner keeps running as plain `.ts` files. Node does not strip types inside `node_modules`, so images must keep `packages/scanner` as a linked workspace folder. Do not copy it into `node_modules`.
- Keep `pnpm demo`, `pnpm scan`, `pnpm test` and `pnpm typecheck` working from the repo root.
- Images must leave out `journeys/private/`, `reports/` and `.env*`.
- Pin `playwright-core` to an exact version (no `^`) that equals the image tag.
- `scan()` must accept its launch settings (browser channel, proxy, sandbox). Today it always asks for installed Chrome, which the Playwright image does not have. The command line tool keeps that as its default.
- In the image, run as a normal user, not root, and set `chromiumSandbox: true`. Playwright turns the sandbox off by default.

### How a scan runs

1. The app checks the agency, the permission and the journey, then saves a scan row as `queued`.
2. The app claims a free slot in one transaction: take a fixed Postgres advisory lock (`pg_advisory_xact_lock`), fail stuck scans, count what is running, and mark the oldest queued scan `running` if fewer than 2 are.
3. After that transaction is saved, the app starts a job execution. If the start fails, the scan is marked failed at once with the reason, so the slot is free again.
4. The execution receives the scan's id and a start token. Its first call swaps this for a scan token and returns the journey. The start token works once.
5. The job reports progress per step and uploads screenshots through short lived signed upload links that the app hands out.
6. The job sends its result. The app checks it with Zod, saves it, makes the scan token useless and claims the next slot.

The start token may be visible in Google's records of the execution. That is why it works only once. The scan token stays in the job's memory.

### Local development

- Use a Neon development branch with made up data, never production data.
- Files go to a local folder in place of the bucket, with the same interface.
- The scan job runs as a process on your computer.
- Migrations run as a release step in GitHub Actions, before the new app version goes live. Each migration must also work with the previous app version.

### Scan limits

| Limit | Value |
|---|---|
| Hard stop by Cloud Run | 10 minutes |
| The scanner's own deadline | 9 minutes, so it can still report why it stopped |
| Lifetime of both tokens | 15 minutes from the start |
| Counted as stuck | `running` with no final result after 15 minutes, then marked failed |
| At once | 2, across all agencies |
| Automatic retries | 0 |
| Container size | 2 CPUs and 2 GiB memory, to be confirmed by the first real scan |

The schedule calls the app **once an hour**. It starts repeat scans that are due, fails stuck scans and starts queued ones. Opening a queued or running scan's page also runs step 2, so stuck scans do not wait for the hour. Do not run the schedule every few minutes: each call wakes Neon and uses up its free hours.

### HTTP routes for machines

| Route | Called by | Proof of identity |
|---|---|---|
| Swap start token and fetch journey | Scan job | The start token |
| Report progress, request upload links, send result | Scan job | The scan token |
| Report page for printing, request PDF upload link | PDF job | A token for that one report, swapped and timed like the scan's |
| Hourly run | Cloud Scheduler | Google signed identity token, with address and account checked |
| Payment events | Stripe | Stripe signature, each event handled once |
| Health check | Cloud Run and you | None, returns no details |

## Security rules

- **The scan job has no rights.** It runs under its own service account with no roles, and gets no database address and no lasting secret.
- **The address guard is required.** All browser traffic goes through a proxy inside the job.
  - It looks up each address, refuses private, local, link local and metadata ranges (IPv4 and IPv6), and connects to the exact address it checked.
  - Only ports 80 and 443 are allowed.
  - Chromium must also send local addresses through the proxy (`<-loopback>`), with QUIC and direct WebRTC traffic turned off, because those can go around a proxy.
  - Local tests reach the demo shop on your own computer through a setting that the production image does not contain.
- **The order safety rules do not change.** `src/safety.ts` moves as it is, with no override.
- **Tokens** are random, stored only as a hash, tied to one scan or report, and never written to our own logs.
- **Agency separation has two layers.** Every query filters on the agency, and Postgres row level security refuses the rest.
  - The app connects with a role that does not own the tables and cannot bypass the rules.
  - Each request runs in a transaction that sets the agency with `set_config(..., true)`, so it is safe with pooled connections.
  - Some work has no agency yet, or covers all of them. Only these cases go through narrow database functions (`SECURITY DEFINER`, fixed `search_path`, usable only by the app role): claim a slot, fail stuck scans, list due scans, look up a token, and match a Stripe customer to an agency.
  - The sign in tables (people, sessions, memberships) sit outside these rules. Only the sign in code reads them.
- **Upload links are narrow.** The app picks each file name under the agency and scan, and ignores any path the job sends. A link fixes the file type and a maximum size, can only create a new file, and is limited in number per scan.
- **Files are private.** The app checks the agency before it gives out a short lived link.
- **The PDF job** may open only the app and the storage address.
- **Privacy law (GDPR) applies.** Each vendor needs a processing agreement. Record who started a scan, gave permission or changed access.

### Database roles

| Role | Used by | Rights |
|---|---|---|
| Owner | Migrations, direct Neon address | Owns the tables and functions |
| App | The app, pooled address | Read and write under the agency rules. Never bypasses them |
| Backup | Backup job, direct address | Read only, and may bypass the agency rules, because `pg_dump` fails otherwise |

Create the app role with SQL. Roles made in Neon's console, command line tool or API can bypass the agency rules. A test must prove that the app role cannot. Use the same main Postgres version for Neon and for `pg_dump` in the backup image.

### Google identities

Each part has its own service account. Nothing uses Google's default account.

| Identity | May do | Secrets |
|---|---|---|
| App | Start the scan and PDF jobs with extra values (`run.jobs.runWithOverrides`), read and create files in the files bucket, sign links as itself (`iam.serviceAccounts.signBlob`) | App database address, sign in, Stripe, Resend, Sentry |
| Scan job | Nothing | None |
| PDF job | Nothing | None |
| Demo shop | Nothing | None |
| Backup job | Create files in the backup bucket, not read or delete them | Backup database address |
| Scheduler | Call the app's hourly route, start the backup job | None |
| Deploy (GitHub Actions) | Push images, update the app and jobs, act as their accounts | Owner database address, for migrations |

## Data care

- Screenshots are deleted after 12 months by a bucket rule. Findings and reports may stay longer.
- A daily job exports the database with `pg_dump`, encrypts it with a public key and stores it in a separate bucket for 30 days. You keep the private key outside Google Cloud. Without that key the backups cannot be read.
- At most one day of data can be lost. Neon itself restores only the last 6 hours on the free plan.

## Cost

For 300 scans a month, before any agency pays:

| Part | Use | Expected cost |
|---|---|---|
| Scan CPU | 180,000 of 240,000 free CPU seconds (5 minutes per scan) | €0 |
| Scan memory | 180,000 of 450,000 free GiB seconds | €0 |
| App on Cloud Run | Light use, scales to zero | €0 |
| Neon | Free plan: 1 GB and 100 compute hours per project | €0 |
| Container images | 0.5 GB free, then about $0.10 per GB a month | Under €0.50 |
| Schedules | 2 of 3 free | €0 |
| Files | Under 10 GB after a year | Cents, price not checked |
| Sentry, Resend, Secret Manager, GitHub Actions | Low use | Expected €0, limits not checked |
| **Total** | | **About €1 a month** |

- **Measured:** the demo shop scan (6 steps) took 16 seconds on a laptop. Five minutes per scan is therefore a cautious estimate, but Cloud Run timing is still unknown.
- **Worst case:** if every scan used the full 10 minutes, scans would need 360,000 CPU seconds, which is 120,000 over the free limit.
- Set Google budget alerts at €5 and €10, and limit the app to 2 instances. Alerts warn you, they do not stop spending.
- Keep only the last 2 versions of each container image.
- Stripe takes a fee per payment. That fee is not checked and not included.

## Web address

Use the free Google address (`run.app`) for now. The address for launch is **not decided**, because Cloud Run cannot attach a domain directly in Frankfurt. Google's recommended load balancer costs about $18 a month, which is over the €10 limit. Compare it then with Cloudflare or Firebase Hosting in front, including their limits on cookies and request time. Decide this with feature 18 (Public website), and before anything depends on a permanent address, such as passkeys.

## Prove this first

**Order changed on 2026-12-24:** nothing runs on Google Cloud until feature 7, because it needs a billing account and you want to stay at €0 for now. Until then:

- Scans and the app run on your own computer, and the database is on Neon's free plan.
- GitHub Actions runs the tests on Linux, with Chrome's sandbox and the address guard on. It is for testing only, never for scans for customers.
- Container images will be built by GitHub Actions, so nobody needs Docker on their own computer.

Passing on GitHub's Linux machine does not prove Cloud Run. All four tests below still have to pass there before feature 7 is built.

These are the risks that could change the decision, so test them before building screens:

1. A scan of the demo shop finishes on Cloud Run Jobs in Frankfurt and gives the same findings as on a laptop. Record its time and memory use.
   - The demo shop runs as its own small public Cloud Run service, limited to 1 instance. It must accept an outside address and port, because today it listens only on the local computer. This way the scan passes the real address guard.
   - For this proof only, the job uses the demo journey and writes the findings to its log, so it does not need the app yet.
2. Chromium runs there with its sandbox (its own protection layer) on. Check the running process, not only that Chromium started. If it cannot, stop and decide on purpose. Do not turn the sandbox off quietly.
3. The address guard blocks `169.254.169.254` (Google's internal metadata address), `localhost` and a public name that points to a private address.
4. The empty app runs locally and online, and reads from Neon.

If the first or second test fails, Cloudflare Browser Run is the next option to test.

## Consequences

**Positive**:
- Nearly free until agencies pay, with no server to update.
- A harmful page finds no database access and no lasting secrets in the scan job.
- The scanner, its tests and the command line tool stay useful.

**Negative / tradeoffs**:
- The first visit after a quiet time is slow, because both the app and Neon must wake up.
- A scan starts after a short wait while its container starts.
- TanStack Start has fewer examples than Next.js, so expect to solve more yourself.
- Without a test environment, mistakes reach production sooner. Add one before the first paying agency.
- We own sign in security updates, backups and the address guard.
- Scan capacity is shared, so one busy agency can make others wait.
- Agencies see a Google address during pilots.

**Neutral**:
- Existing files move once into workspaces.
- Changing to Playwright's Chromium may slightly change findings compared to Google Chrome.

## Follow-up

- [ ] Create a private GitHub repo. This project has no remote yet, and automatic checks and releases need one.
- [ ] Check the current free limits and EU data options of Resend, Sentry and Secret Manager, plus Stripe's fees for iDEAL and direct debit.
- [ ] Decide the launch address with feature 18.
- [ ] Confirm on Neon that the backup role can be allowed to bypass the agency rules, before feature 19 builds backups.
- [ ] Add a test environment before the first paying agency.
- [ ] Add the installed skills to the `## Agent skills` section of `AGENTS.md`, and note there that MCP servers (Neon, Cloud Run, Sentry, Stripe) were declined for now.
- [ ] Install the `react-email` skill (`resend/react-email`). You chose it, but the download failed twice.
- [ ] Try restoring a backup once, in feature 19.
