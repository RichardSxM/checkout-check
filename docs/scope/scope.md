# Scope: checkout-check

A Dutch web app that lets web agencies test the order process of their clients' webshops for accessibility, confirm the findings, share a report and keep watching for new problems.

**Build approach:** Tracer Bullet (one thin path that really works through every layer, then widen it).
**Workflow:** GA (check verify, test, a fresh model check review, then document). The project default level of rigor. `/architect` is the recommended first stop for a feature with a real decision, but skippable when you already know the build. Any feature can carry its own tag to do more or less.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

## Fixed choices

- **Customers:** web agencies in the Netherlands. Their clients only open reports.
- **Payment:** a monthly subscription, paid online.
- **Language:** the app and the reports are in Dutch only.
- **Running cost:** as close to €0 a month as possible until agencies pay. Running Chrome on a server is the main risk to this, so feature 1 must test it with a real scan.
- **Journeys:** you set up each shop's journey. Agencies do not build their own yet.

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| A | Checkout scanner | Already built | existing |
| B | Journeys & order safety | Already built | existing |
| C | Dutch report & command line | Already built | existing |
| D | Demo shop & tests | Already built | existing |
| 1 | Stack & architecture | Foundation | done |
| 2 | Coding standards & tooling | Foundation | done |
| 3 | Data model | Foundation | done |
| 4 | Design system & UI foundation | Foundation | done |
| 5 | Sign in & agency account | Slice 1 | planned |
| 6 | Shops & permission | Slice 1 | planned |
| 7 | Online scan runner | Slice 1 | planned |
| 8 | Scan results page | Slice 1 | planned |
| 9 | Scanner reliability | Slice 2 | planned |
| 10 | Review findings | Slice 2 | planned |
| 11 | Client report with agency branding | Slice 2 | planned |
| 12 | Repeat scans & comparison | Slice 3 | planned |
| 13 | Email alerts | Slice 3 | planned |
| 14 | Operator screens | Slice 4 | planned |
| 15 | Team members | Slice 4 | planned |
| 20 | Test environment | Slice 4 | planned |
| 16 | Subscriptions | Slice 4 | planned |
| 17 | Privacy & legal pages | Slice 5 | planned |
| 18 | Public website | Slice 5 | planned |
| 19 | Monitoring & backups | Slice 5 | planned |

## Already built

### A. Checkout scanner · existing
Runs a journey in Chrome with axe checks plus our own keyboard, focus, status and narrow screen checks. Reliability work is feature 9. code in `packages/scanner/src/scanner.ts`, `packages/scanner/src/checks.ts`, `packages/scanner/src/page-helpers.ts`

### B. Journeys & order safety · existing
Reads the steps for a shop, limits what is allowed without permission, and refuses to place an order. code in `packages/scanner/src/journey.ts`, `packages/scanner/src/safety.ts`

### C. Dutch report & command line · existing
Writes a grouped Dutch report, the raw findings and screenshots. code in `packages/scanner/src/report.ts`, `packages/scanner/src/rules-nl.ts`, `packages/scanner/src/cli.ts`

### D. Demo shop & tests · existing
A good and a broken shop that prove the scanner finds what it should and nothing else. code in `packages/scanner/src/demo-shop.ts`, `packages/scanner/test/`

## Foundations

### 1. Stack & architecture · done
Choose what the web app, the database, sign in, the scan server and payments run on. The hard part is running real Chrome on a server for almost no money.
**Done when:** the stack and its real monthly cost are recorded in a spec, a scan of the demo shop passes on Linux with the sandbox and the address guard on, and the empty app runs locally and reads from the database. Running online moved to feature 7, to keep everything free for now.
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Build it: `/develop stack & architecture`
  - [x] Move the current code into workspaces, with every command and test still working
  - [x] Prove a demo shop scan on Linux in GitHub Actions, with Chrome's sandbox on
  - [x] Prove the address guard blocks internal addresses, on a laptop and on Linux
  - [x] Run the empty app locally, reading from Neon
- [x] Verify it: `/check verify stack & architecture`
- [ ] Test it: `/test stack & architecture` (skipped, the review fixes added the missing tests)
- [x] Review it: `/check review` ([findings](../reviews/2026-12-24-feat-stack-and-architecture.md))
- [ ] Document it: `/document` (skipped, covered by pull request 1 and the `AGENTS.md` files)

spec [0001](../specs/0001-stack-and-architecture/index.md) · code in `packages/scanner/`, `apps/jobs/`, `apps/web/`

### 2. Coding standards & tooling · done
Extend the current `AGENTS.md` to cover the web app, and add linting, formatting and automatic checks on each push.
**Done when:** `AGENTS.md` matches the real project, and all checks run clean on every push.
- [x] Capture conventions and tooling choices: `/audit`
- [x] List the installed skills in `AGENTS.md`, and note that MCP servers were declined for now: `/audit`
- [x] Install the `react-email` skill (`resend/react-email`)
- [x] Install the tooling: `/develop tooling`
- [x] Check it runs clean: `/test` (no new tests needed, every push runs lint, types, build and all tests)

code in `biome.json`, `.github/workflows/checks.yml`, `AGENTS.md`

### 3. Data model · done
Agencies, people, shops, permissions, journeys, scans, findings and reports. Each agency may only ever see its own data.
**Done when:** every later slice fits without a breaking change, and a test proves one agency cannot read another agency's data.
- [x] Design it (spec): `/architect data model`
- [x] Build it: `/develop data model`
  - [x] Agencies and shops kept apart by the database, proven locally and on Neon with the app role (AC-1 to AC-6, AC-19)
  - [x] Permissions with their full history, and journeys with fixed versions (AC-7, AC-8, AC-9, AC-12, AC-13)
  - [x] Scans and their results, stopped when permission ends (AC-8 to AC-11, AC-13 to AC-15)
  - [x] Archive, restore and delete for good, and the last owner rule (AC-9, AC-10, AC-16 to AC-18)
  - [x] Every table with agency data checked by itself, and the "same moment" checks on Neon (AC-1, AC-3, AC-9, AC-10, AC-14, AC-16, AC-18)
  - [x] Repairs from the review: a block follows a shop to a new address, no names in database errors, wider checks between agencies, then `pnpm db:check` again (AC-1, AC-3, AC-9)
  - [x] After the review of the repairs: `http` and `https` count as one address (AC-6, AC-9)
- [x] Verify it: `/check verify data model`
- [x] Test it: `/test data model`
- [x] Review it (fresh model): `/check review data model` ([findings](../reviews/2026-12-26-feat-data-model.md), [the repairs](../reviews/2026-12-26-feat-data-model-repairs.md))
- [x] Document it: `/document data model`

spec [0002](../specs/0002-data-model/index.md) · code in `apps/web/src/server/`, `apps/web/drizzle/`, `apps/web/scripts/`

### 4. Design system & UI foundation · done
The look, layout and base components, in Dutch. This product sells accessibility, so its own screens must set the example.
**Done when:** `design.md` covers type, colour, spacing and components, and every base component meets WCAG 2.2 AA by keyboard and in our own scanner.
- [x] Design it (spec): `/architect design system & UI foundation`
- [x] Build it: `/develop design system & UI foundation`
  - [x] One button through every layer: colours, font, example page, our scanner and the first checks on GitHub (AC-2, AC-3, AC-4, AC-8, AC-15, AC-16)
  - [x] The page frame with menu, focus after a move, and the "not found" and error pages (AC-5, AC-6, AC-7, AC-13)
  - [x] Forms with a summary of mistakes (AC-8, AC-9, AC-10)
  - [x] Messages, status labels, progress, the table and the confirm dialog (AC-8, AC-11 to AC-14)
  - [x] The full scanner journey, checks for size, zoom and contrast mode, `design.md`, and your VoiceOver session (AC-1, AC-9, AC-14, AC-16, AC-17)
- [x] Verify it: `/check verify design system & UI foundation`
- [ ] Test it: `/test design system & UI foundation` (skipped, the build and the review fixes added the tests)
- [x] Review it (fresh model): `/check review design system & UI foundation` ([findings](../reviews/2026-12-28-feat-design-system.md))
- [x] Document it: `/document design system & UI foundation`

spec [0003](../specs/0003-design-system/index.md) · code in `apps/web/src/components/`, `apps/web/src/styles.css`, `apps/web/design.md`

## Slice 1: Scan a shop online

### 5. Sign in & agency account · needs a decision
A person signs in and lands in their agency's own space.
**Done when:** a person can sign up, sign in, sign out and recover access, and signed out visitors reach no agency data.
- [ ] Design it (spec): `/architect sign in & agency account`

### 6. Shops & permission · needs a decision
Add a client shop and record who gave permission to scan it. Without permission the scan stays limited, as it does today.
**Done when:** an agency can add, edit and remove a shop, permission is stored with a name and date, and form filling is impossible without it.
- [ ] Design it (spec): `/architect shops & permission`

### 7. Online scan runner · needs a decision
Run the existing scanner on a server from a button. It opens addresses that customers type in, so it must never reach private networks or place an order.
**Done when:** a scan can be started, shows its progress, survives a crash or timeout with a clear message, keeps every safety rule in `packages/scanner/src/safety.ts`, and refuses internal addresses.
- [ ] Prove the hosting first: a demo shop scan and the empty app on Cloud Run, following "Prove this first" in spec 0001. Needs a Google billing account
- [ ] Design it (spec): `/architect online scan runner`

### 8. Scan results page · needs a decision
Show the findings of one scan with screenshots, grouped as the current report does. This completes the first working path.
**Done when:** an agency can open a finished, partial or failed scan and understand what was found, what needs a check by hand and what was not tested.
- [ ] Design it (spec): `/architect scan results page`

## Slice 2: From findings to a client report

### 9. Scanner reliability · needs a decision
The first real shop exposed false alarms and one check that gave different answers in two runs. Paying customers need steadier results.
**Done when:** five shops with different platforms are scanned three times each, repeat runs agree, and every false alarm found has a test case.
- [ ] Design it (spec): `/architect scanner reliability`

### 10. Review findings · needs a decision
A person confirms or rejects each point that needs a check by hand, and adds a note. ACM says automatic tests alone are not enough.
**Done when:** every finding can be confirmed, rejected or annotated, the choice is remembered in the next scan, and unchecked points never appear as proven.
- [ ] Design it (spec): `/architect review findings`

### 11. Client report with agency branding · needs a decision
A Dutch report with the agency's name and logo, shared by private link and PDF.
**Done when:** a client can open the report without an account, the link can be withdrawn, the PDF prints well, and the report states what was not tested.
- [ ] Design it (spec): `/architect client report with agency branding`

## Slice 3: Keep watching

### 12. Repeat scans & comparison · needs a decision
Scan each shop on a schedule and show what is new, solved or unchanged. This is what the subscription is for.
**Done when:** a schedule runs without help, two scans can be compared, and a broken journey is reported as broken and not as solved problems.
- [ ] Design it (spec): `/architect repeat scans & comparison`

### 13. Email alerts · needs a decision
Tell the agency when a repeat scan finds something new or can no longer finish.
**Done when:** one clear Dutch email goes out per scan with news, nothing is sent when nothing changed, and people can switch alerts off.
- [ ] Design it (spec): `/architect email alerts`

## Slice 4: Ready for paying agencies

### 14. Operator screens · needs a decision
Your own screens to set up a shop's journey, test it and see failed scans. Until this exists, you add journeys as files.
**Done when:** you can create, test and repair a journey for any agency without touching the server, and every change is logged.
- [ ] Design it (spec): `/architect operator screens`

### 15. Team members · needs a decision
Several people from one agency work in the same account.
**Done when:** an owner can invite and remove people, a removed person loses access at once, and roles limit who manages payment and members.
- [ ] Design it (spec): `/architect team members`

### 20. Test environment · needs a decision
A separate online copy of the app and scan server, so mistakes show up before they reach agencies. Comes before subscriptions, because it must exist before the first paying agency.
**Done when:** every change can be tried online before release, with its own database, files and secrets, and no production data in it.
- [ ] Design it (spec): `/architect test environment`

### 16. Subscriptions · needs a decision
Monthly plans with a limit on the number of shops, paid online, with correct VAT invoices.
**Done when:** an agency can subscribe, switch, cancel and download invoices, failed payments are handled kindly, and limits are enforced on the server.
- [ ] Design it (spec): `/architect subscriptions`

## Slice 5: Launch

### 17. Privacy & legal pages · needs a decision
Privacy statement, terms, processing agreement and data removal. Texts need a check by a lawyer before launch.
**Done when:** all documents are online and accepted at sign up, an agency can export and delete its data, and old screenshots are removed on time.
- [ ] Design it (spec): `/architect privacy & legal pages`

### 18. Public website · needs a decision
A Dutch site that explains the product, shows prices and the sample audit, and can be found in search.
**Done when:** visitors can read, see prices and sign up, pages load fast, search and sharing details are set, and our own scanner finds no problems.
- [ ] Design it (spec): `/architect public website`

### 19. Monitoring & backups · needs a decision
Know when the app or the scan server breaks before a customer does, and be able to restore data.
**Done when:** errors and stuck scans alert you, backups run daily, and a restore has been tried once for real.
- [ ] Design it (spec): `/architect monitoring & backups`

## Deferred
Out of scope for the current build, kept so the plan stays honest.
- **Journey builder for agencies**: agencies record their own journeys in the browser · needs a decision
- **English app**: a second language for the screens · needs a decision
- **Checks before release**: run a scan from an agency's own build process · needs a decision
- **Product analytics**: measure sign ups and use · needs a decision
- **Scanner: error summaries**: count focus on a summary of mistakes as an announcement, with a case in the demo shop · from spec 0003
- **Dark mode**: a second set of colour values · from spec 0003

## Legend

**The decision box.** Every feature carries exactly one, the sub-task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

**Feature lifecycle**: the scope updates as a feature moves; each row is what it shows and who sets it:

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | **`/architect` at spec capture** | `Design it` ticked; spec linked; `Build it: /develop <feature>` + **2 to 5 milestones**; the tier's closing boxes (`Verify it` Alpha+, `Test it` Beta+, `Review it` + `Document it` GA); any surfaced follow-up enrolled |
| `in-progress` (building) | `/develop` | milestone sub-boxes tick one by one; code pointer filled |
| `in-progress` (verified) | `/check verify` | `Build it` + milestones ticked; `Verify it` ticked |
| `done` | **you, when you decide it is** (any skill sets it when you say so); `/sync` reconciles | boxes you ran ticked, skipped ones marked skipped; the tier's last stage (`Prototype` → after `/develop`; `Alpha` → after `/check verify`; `Beta`/`GA` → after `/test`) is the suggested point to call it done; `/sync` captures conventions |

- **Next step** = the first unticked box (always a command or a tracked milestone).
- **needs a decision** = run `/architect` first; otherwise straight to `/develop` (or `/audit` for standards & tooling). The tag drops once the spec is captured.
- **Atomic build tasks live in the spec's `## Build plan`, not here**: the scope carries only the milestone rollup.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (pre-workflow) and `dropped` (de-scoped, kept for history).
- **Approach tag** beside a heading (e.g. `· Facade`) overrides the project default for that feature; no tag = inherits it.
- **Workflow tier tag** beside a heading (e.g. `· GA`, `· Prototype`) sets that one feature's rigor above or below the project default; no tag inherits the default. It decides the feature's check boxes and each skill's next suggestion.
- **Workflow** (header line) is the project default, what runs after `/develop`: **Prototype** = nothing (trust develop's own build time self check); **Alpha** = `/check verify`; **Beta** = `/check verify` then `/test`; **GA** = adds a fresh model `/check review` then `/document`. A feature built on an unratified decision (an `Assumed` spec) stays flagged, but that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
