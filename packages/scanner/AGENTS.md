# Scanner

## Overview

Runs a journey through a webshop in a real browser, collects accessibility findings and writes the Dutch report. It is used by the command line tool and by `apps/jobs`. The safety rules in the root `AGENTS.md` matter most here.

## Stack

TypeScript run directly by Node (no build step), `playwright-core`, `axe-core`, `@axe-core/playwright`.

## Key files

| File                               | Owns                                                                |
| ---------------------------------- | ------------------------------------------------------------------- |
| `src/scanner.ts`                   | `scan()`: runs the steps and collects the result                    |
| `src/journey.ts`                   | Reads and checks a journey, including permission and allowed keys   |
| `src/safety.ts`                    | Refuses order and payment buttons, blocks payment pages             |
| `src/checks.ts`                    | The axe check and our own keyboard, status and narrow screen checks |
| `src/page-helpers.ts`              | Code that runs inside the scanned page                              |
| `src/report.ts`, `src/rules-nl.ts` | The Dutch report and the Dutch text per axe rule                    |
| `src/demo-shop.ts`                 | The good and the broken shop used by the tests and `pnpm demo`      |

## Commands

```bash
pnpm --filter @checkout-check/scanner typecheck
node --test packages/scanner/test/unit.test.ts   # fast, no browser
node --test packages/scanner/test/scan.test.ts   # needs Chrome
```

## Conventions

- Other workspaces import a file by name, such as `@checkout-check/scanner/scanner.ts`. There is no index file.
- Types shared between workspaces live here, never in an app.
- `scan()` takes the browser's launch settings from its caller. Without them it uses the installed Chrome.
- `playwright-core` has an exact version, the same one as in `apps/jobs` and `apps/web`. Change all three together.

## Gotchas

- Node does not strip types inside `node_modules`, so this package must stay a linked workspace folder. Never copy it into `node_modules`.

## Related specs

- [0001 Stack and architecture](../../docs/specs/0001-stack-and-architecture/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
