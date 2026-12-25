# checkout-check

Tests the accessibility of a webshop's order process, from product page to checkout, and writes a report in Dutch.

Needs Node 24+, pnpm and Google Chrome.

```sh
pnpm install
pnpm demo                          # scan the built-in broken shop
pnpm scan journeys/example.json    # scan the shop described in a journey file
pnpm test && pnpm typecheck && pnpm lint
```

The web app is in `apps/web`. Copy `apps/web/.env.example` to `apps/web/.env`, fill in the database address and run `pnpm dev`.

Each scan writes `report.html`, `findings.json` and screenshots to `reports/`, which git ignores.

## Journeys

Copy `journeys/example.json` to `journeys/private/<shop>.json` (ignored by git) and fill in the shop's address and selectors.

| Action           | Fields                                 | Purpose                                                              |
| ---------------- | -------------------------------------- | -------------------------------------------------------------------- |
| `goto`           | `path`                                 | Open a page on the same site                                         |
| `click`          | `selector`, `expectStatus`, `notFinal` | `expectStatus` checks that the result is announced to screen readers |
| `fill`, `select` | `selector`, `value`                    | Enter test data. Never use a real person's details                   |
| `press`          | `key`                                  | Tab, Escape and arrow keys only                                      |
| `waitFor`        | `selector`                             | Wait until something is visible                                      |
| `checkpoint`     | `name`                                 | Run all checks on the current page                                   |

`permission` is `own-site`, `written-permission` or `none`. With `none`, forms cannot be filled in.

## Safety

- Buttons that look like they place or pay for an order are never clicked. There is no override.
- Unclear buttons such as "Bestellen" need `"notFinal": true`, after you have checked them by hand.
- Payment providers' pages are blocked.

These guards match known words and hosts, so they can miss an unusual button. Check each journey by hand first, and use a test environment where the client has one.

## What it checks

axe-core covers names, labels, image descriptions, text contrast and more. Our own checks cover mouse-only controls, visible focus, focus on hidden elements, keyboard traps, unannounced status messages and scrolling at 320 pixels.

Our own checks are always marked "Handmatig controleren", because they can be wrong. Confirm them before a report goes to a client. The scanner does not judge whether image descriptions are correct, the focus order is logical, error messages are clear or icons have enough contrast. Check those by hand. A clean scan does not prove legal compliance.
