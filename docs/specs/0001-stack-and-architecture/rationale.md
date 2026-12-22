# 0001. Rationale: stack and architecture

The build spec is in [index.md](index.md). This file records why.

## Context

checkout-check is a command line tool that tests a webshop's order process in real Chrome. It must become a Dutch web app where agencies start scans, review findings and share reports.

These forces shape the choice:

- **Money.** Nobody pays yet, and it is not proven that agencies will. The limit is about €10 a month.
- **Real Chrome.** A scan needs a full browser, about 2 GB of memory and up to several minutes. That is too long for a normal web request.
- **Untrusted pages.** The scanner opens addresses that customers type in. A page could try to reach internal systems.
- **Agency data.** Each agency may only see its own data. Screenshots of client shops must stay private and in the EU.
- **Small volume.** The first version must handle about 300 scans a month.
- **One person** builds and runs it, and already knows TypeScript, React, Postgres, Drizzle, Neon, Stripe and Resend.

Without this decision, every later feature would guess at its foundation.

## Options considered

### Option 1: One app and separate scan jobs on Cloud Run, with Neon

The app and each scan run in their own containers in Frankfurt. The app starts scans and is the only part that touches the database.

**Pros**:
- 300 scans of 5 minutes fit the free limits (basis: Cloud Run pricing)
- Strong separation, with a fresh container for each scan
- Reuses the current scanner, with small changes to how it launches the browser

**Cons**:
- Containers and Google permissions take setup
- Slow first visits, and no direct way to attach a domain in Frankfurt

### Option 2: One always on server at Hetzner

The app, database and scans share one rented server.

**Pros**:
- Easy to understand, fixed price, no slow starts
- Hosted by a European company

**Cons**:
- The cheapest 4 GB plan found costs €16.99 before VAT, over the limit (basis: Hetzner pricing)
- Untrusted pages run beside the database
- One person must handle updates, backups and outages

### Option 3: Next.js on Vercel with Cloudflare Browser Run

The app runs on a managed platform and scans use a rented remote browser.

**Pros**:
- Least infrastructure to look after
- Playwright is supported, with 10 browser hours in the paid plan (basis: Browser Run pricing)

**Cons**:
- Commercial use probably needs a paid Vercel plan, and seats are listed at $20 a month. Vercel's pages that we read do not state the rule for commercial use
- The free browser plan allows only 10 minutes a day
- The scanner must adapt to a remote browser, and the address guard is harder to enforce

### Option 4: Supabase with scan jobs on Cloud Run

Supabase provides the database, sign in and files together.

**Pros**:
- Fewer separate services
- Row level security is central to how it works

**Cons**:
- The free plan pauses after a week without use and has no backups. Pro starts at $25 a month (basis: Supabase pricing)
- Scans still need Cloud Run, so it does not remove a vendor

## Rationale

The scan server decides the rest. Real Chrome for almost no money leaves few realistic options, and Cloud Run Jobs is the only one we checked that fits the budget, runs the current scanner and isolates every scan. Hosting the app there too keeps one bill and one permission system.

Isolation matters as much as price. The scan job hands results to the app with a token for that one scan, because a page that breaks out of Chrome should find nothing worth stealing (basis: least privilege). The address guard connects only to the address it checked, because a name can point somewhere else a moment later (basis: OWASP guidance on server side request forgery).

We do not use a separate queue. At about 10 scans a day, a database row with a lock is enough and keeps one source of truth (basis: database backed queue first). Automatic retries are off, because a retry repeats form steps in a client's shop.

**Other choices, with the runner up:**

| Choice | Runner up | Why |
|---|---|---|
| TanStack Start | Next.js | The engineer preferred it. Next.js was recommended because clothing-brand already uses it. The cost is fewer examples |
| Better Auth | Clerk | Keeps account data in our EU database, and organisations fit agencies |
| Stripe Billing | Mollie | Mollie's listed fees are low (€0.32 per iDEAL payment, €0.35 per direct debit), but we would build plan changes and billing screens ourselves |
| Google Cloud Storage | Cloudflare R2 | R2 has 10 GB free, but needs another vendor and extra keys |
| React Aria | shadcn/ui | This product sells accessibility, so its own screens must hold up |
| Frankfurt | Netherlands | Neon has a Frankfurt region and no Dutch one, so queries stay fast |
| Hourly schedule | Every few minutes | Frequent calls would keep Neon awake and use up its 100 free hours |
| `gcloud` script | Terraform | Few services, one person, no state file to protect |

## Evidence: prices and limits checked on 2026-12-22

| Vendor | What its page states |
|---|---|
| Cloud Run | Jobs: 240,000 CPU seconds and 450,000 GiB seconds free a month, in all listed regions, shared across one billing account. Jobs are billed for at least 1 minute |
| Cloud Run domains | Direct mapping is a preview, "not recommended for production services", and not offered in Frankfurt. Load balancer and Firebase Hosting are the listed alternatives |
| Google load balancer | $0.025 an hour for the first 5 rules, plus $0.008 per GiB. About $18 a month by our calculation |
| Artifact Registry | 0.5 GiB free, then about $0.10 per GiB a month by our calculation |
| Cloud Scheduler | 3 jobs free per billing account, then $0.10 a month each |
| Neon | Free: 1 GB per project, 100 compute hours per project, 6 hours of history. Frankfurt is available |
| Supabase | Free: 500 MB, pauses after 1 week, no backups. Pro from $25 a month |
| Cloudflare Browser Run | Free: 10 minutes a day. Paid: 10 hours a month, then $0.09 an hour |
| Cloudflare R2 | 10 GB free, no charge for downloads |
| Hetzner | Cheapest 4 GB plan found: €16.99 a month before VAT, in Helsinki. The page may not show every plan |
| Mollie | €0.32 per iDEAL payment, €0.35 per direct debit, no monthly fee |

**Not checked:** Google Cloud Storage and Secret Manager prices, the free limits of Resend, Sentry and GitHub Actions, and Stripe's fees. It is also unclear whether the app and the jobs share one free Cloud Run limit.

## References

**Project sources**:
- `AGENTS.md`: safety rules, Tracer Bullet approach, Node and TypeScript setup
- `docs/scope/scope.md`: fixed choices on cost, customers and language, and feature 1's done line
- `docs/research.md`: whether agencies will pay is still unproven
- `src/scanner.ts`: page and step waiting times
- Installed skills `neon-postgres` and `cloud-run-basics`: direct addresses for migrations and dumps, job time limits

**Practices and standards**:
- Least privilege
- OWASP guidance on server side request forgery
- Database backed queue first
- Handling each payment event once (idempotency)

**Links** (read on 2026-12-22):
- Cloud Run pricing: https://cloud.google.com/run/pricing
- Cloud Run custom domains: https://docs.cloud.google.com/run/docs/mapping-custom-domains
- Load balancing pricing: https://cloud.google.com/load-balancing/pricing
- Artifact Registry pricing: https://cloud.google.com/artifact-registry/pricing
- Cloud Scheduler pricing: https://cloud.google.com/scheduler/pricing
- Neon pricing: https://neon.com/pricing
- Neon regions: https://neon.com/docs/introduction/regions
- Supabase pricing: https://supabase.com/pricing
- Cloudflare Browser Run pricing: https://developers.cloudflare.com/browser-rendering/pricing/
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Hetzner regular performance plans: https://www.hetzner.com/cloud/regular-performance/
- Vercel Hobby plan: https://vercel.com/docs/plans/hobby
- Mollie pricing: https://www.mollie.com/pricing
