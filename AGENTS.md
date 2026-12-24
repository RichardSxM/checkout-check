# checkout-check

Tests the accessibility of a Dutch webshop's order process in a real browser and writes a report in Dutch. See [README.md](README.md) for use and [docs/research.md](docs/research.md) for the market and legal background.

## Stack

- **Language / Runtime**: TypeScript run directly by Node 24+ (types are stripped, there is no build step)
- **Framework**: none, a command line tool
- **Key dependencies**: `playwright-core` driving the installed Google Chrome, `axe-core`, `@axe-core/playwright`
- **Package manager**: pnpm

## Build approach

**Tracer Bullet**: one thin path that really works through every layer, then widen it. The plan is in [docs/scope/scope.md](docs/scope/scope.md).

## Commands

```bash
pnpm install
pnpm demo                        # scan the built in broken shop
pnpm scan <journey.json> [out]   # scan a shop, writes to reports/
pnpm test                        # unit and browser tests, needs Chrome
pnpm typecheck
pnpm dev                         # the web app on localhost:3000, needs apps/web/.env
pnpm build
```

## Specs

Stored in `docs/specs/`. Format: `docs/specs/NNNN-title.md`.

## Rules

- **Never place an order.** `packages/scanner/src/safety.ts` refuses payment and order buttons and blocks payment pages. Do not add an override. Only Tab, Shift+Tab, Escape and arrow keys may be pressed.
- **Permission first.** Filling in forms needs `own-site` or `written-permission`. Never enter a real person's details.
- **Client names stay out of git.** Real shops go in `journeys/private/`, output goes in `reports/`. Both are ignored. Tests and docs never name a scanned shop.
- **Certainty is honest.** Only axe violations are `detected`. Our own checks and axe's incomplete results are always `review`, because a person must confirm them.
- **A partial scan says so.** A failed step returns `completed: false` with the reason, never a clean looking report.
- **Text for clients is Dutch**, code and docs are English. Every axe rule we run needs an entry in `packages/scanner/src/rules-nl.ts` (a test enforces this).
- **Escape page content** in every report. It comes from someone else's website.
- **Every scanner fault found on a real shop gets a case in `packages/scanner/src/demo-shop.ts`.** The good shop must give zero findings, the bad shop must give every planted one.
- Imports end in `.ts`. Use only TypeScript that can be stripped: no enums, namespaces or parameter properties.
- `installHelpers` in `packages/scanner/src/page-helpers.ts` runs inside the page, so it cannot use anything outside its own function.

## Context files

<!-- Nested AGENTS.md files are listed here as they are created -->

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
