# Web app

## Overview

The Dutch web app for agencies. For now it has one page, which shows whether the database can be reached, and the server functions for agencies, shops, permissions, journeys and scans. No screen uses those yet.

## Stack

TanStack Start with React 19, Vite and Nitro. Drizzle with `pg` on Neon Postgres. Zod checks data from outside. Tailwind 4 for styles and React Aria Components for controls that need more than plain HTML.

## Key files

| File                                                              | Owns                                                                                   |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/routes/`                                                     | The pages, one file per route. `__root.tsx` is the HTML around every page              |
| `src/server/db.server.ts`                                         | The database connection and the check of `DATABASE_URL`                                |
| `src/server/agency.server.ts`                                     | `withAgency`, the only way to agency data, plus `transact` and `Refused`               |
| `src/server/{shops,permissions,journeys,scans,closing}.server.ts` | The actions on each part, and `shop-guard.server.ts` with the shop lock                |
| `src/server/schema/`                                              | The tables. `rules.ts` holds the row rules every agency table uses                     |
| `drizzle/`                                                        | The migrations, generated ones and hand written SQL for functions, rights and triggers |
| `scripts/`                                                        | The `pnpm db:` commands and the checks that need the real Neon                         |
| `src/server/status.functions.ts`                                  | The server function the home page calls                                                |
| `design.md`                                                       | How screens look, which component to use when, and the wording                         |
| `src/components/`                                                 | The base components, and `PageFrame` around every page                                 |
| `src/styles.css`                                                  | The only place with colours, sizes and other design values                             |
| `src/routes/voorbeelden/`                                         | Every component in every state, only in development                                    |
| `vite.config.ts`                                                  | The build, and loading `.env` for the server                                           |

## Commands

```bash
pnpm dev                                        # localhost:3000, needs apps/web/.env
pnpm build
pnpm --filter @checkout-check/web start         # run the built app
pnpm --filter @checkout-check/web typecheck
node --test apps/web/test/db.test.ts            # needs no real database
node --test apps/web/test/data.test.ts          # all data tests in PGlite, no real database
node --test apps/web/test/look.test.ts          # contrast and colour rules, fast, no browser
node --test apps/web/test/ui.test.ts            # needs Chrome, run `pnpm build` first or one test is skipped
pnpm db:generate                                # new migration after a change in schema/
pnpm db:migrate                                 # runs migrations on Neon development
pnpm db:setup                                   # gives checkout_app a password and fills apps/web/.env
pnpm db:check                                   # roles, separation and locks on Neon development
pnpm db:operator <email>                        # makes an existing person an operator
pnpm db:purge                                   # deletes what was archived or closed over 30 days ago
```

## Conventions

- Code that may only run on the server goes in `*.server.ts`. Server functions go in `*.functions.ts` and stay thin, so the logic can be tested without the framework.
- Check the input of every server function and route with Zod.
- Never put a secret in a name that starts with `VITE_`, because Vite sends those to the browser.
- Never print `DATABASE_URL` or show a database error to a visitor. Log the reason on the server.
- Reach agency data only through `withAgency`. `startScan` and `saveScanResult` are the exception, they use `enter_scan`.
- Every new table with `agency_id` needs `onlyOwnAgency` and its rights for `checkout_app` in the same change. The app never gets the right to delete from it. A test fails without the rules.
- Take locks in the same order everywhere: agency, shop, then the rest. PGlite has one connection, so only `pnpm db:check` proves locks.
- Say no with `Refused` and a code. Never log a raw database error, because it holds what someone typed.
- Design system: build all UI to [design.md](design.md). Token values live in `src/styles.css`.
- A new component goes in `src/components/`, with an example on `/voorbeelden` and a keyboard test.
- The keyboard tests may also press Enter and Space, but only on our own example pages on localhost. The rule in the root `AGENTS.md` stays as it is for the scanner.
- UI tests start the app through `test/ui/app.ts`, which gives it a made up `DATABASE_URL`, so they never reach the real database.
- Locally, use the Neon `development` branch with made up data, never production data.

## Gotchas

- `src/routeTree.gen.ts` is generated. Never edit it by hand, but do commit it.
- Neon closes idle connections when it goes to sleep. The `error` listener on the pool stops that from crashing the app.
- The app signs in as `checkout_app`, which owns nothing. The owner's address sits in `.env.owner` in the root folder and is only for the `db:` commands.
- Tests run on Postgres 19 (PGlite) and Neon runs 18.
- Keep all browser tests in `test/ui.test.ts`. Several development servers would share one Vite cache.
- `drizzle-kit` doesn't write functions, triggers or rights. Add those in a custom migration: `pnpm db:generate --custom --name <name>`.

## Agent skills

- [tanstack-start-best-practices](../../.agents/skills/tanstack-start-best-practices/): `deckardger/tanstack-agent-skills`, server functions, routes and rendering
- [neon-postgres](../../.agents/skills/neon-postgres/): `neondatabase/agent-skills`, connections, branches and roles
- [react-aria](../../.agents/skills/react-aria/): `react-aria.adobe.com`, accessible components
- [better-auth-best-practices](../../.agents/skills/better-auth-best-practices/): `better-auth/skills`, sign in
- [better-auth-security-best-practices](../../.agents/skills/better-auth-security-best-practices/): `better-auth/skills`, safe sign in settings
- [organization-best-practices](../../.agents/skills/organization-best-practices/): `better-auth/skills`, agencies, members and roles
- [resend](../../.agents/skills/resend/): `resend/resend-skills`, sending email
- [react-email](../../.agents/skills/react-email/): `resend/react-email`, email templates
- [sentry-tanstack-start-sdk](../../.agents/skills/sentry-tanstack-start-sdk/): `getsentry/sentry-for-ai`, error reports

## Related specs

- [0001 Stack and architecture](../../docs/specs/0001-stack-and-architecture/index.md)
- [0002 Data model](../../docs/specs/0002-data-model/index.md)
- [0003 Design system](../../docs/specs/0003-design-system/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
