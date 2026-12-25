# Web app

## Overview

The Dutch web app for agencies. For now it is one page that shows whether the database can be reached.

## Stack

TanStack Start with React 19, Vite and Nitro. Drizzle with `pg` on Neon Postgres. Zod checks data from outside.

## Key files

| File                             | Owns                                                                      |
| -------------------------------- | ------------------------------------------------------------------------- |
| `src/routes/`                    | The pages, one file per route. `__root.tsx` is the HTML around every page |
| `src/server/db.server.ts`        | The database connection and the check of `DATABASE_URL`                   |
| `src/server/status.functions.ts` | The server function the home page calls                                   |
| `vite.config.ts`                 | The build, and loading `.env` for the server                              |

## Commands

```bash
pnpm dev                                        # localhost:3000, needs apps/web/.env
pnpm build
pnpm --filter @checkout-check/web start         # run the built app
pnpm --filter @checkout-check/web typecheck
node --test apps/web/test/db.test.ts            # needs no real database
```

## Conventions

- Code that may only run on the server goes in `*.server.ts`. Server functions go in `*.functions.ts` and stay thin, so the logic can be tested without the framework.
- Check the input of every server function and route with Zod.
- Never put a secret in a name that starts with `VITE_`, because Vite sends those to the browser.
- Never print `DATABASE_URL` or show a database error to a visitor. Log the reason on the server.
- Locally, use the Neon `development` branch with made up data, never production data.

## Gotchas

- `src/routeTree.gen.ts` is generated. Never edit it by hand, but do commit it.
- Neon closes idle connections when it goes to sleep. The `error` listener on the pool stops that from crashing the app.
- The app still signs in as the database owner. Feature 3 adds the limited role.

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

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
