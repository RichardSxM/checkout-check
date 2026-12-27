# 0003. Design system and base components

**Date**: 2026-12-27
**Status**: In Progress

## Summary

The web app gets one calm, light look: near black text, deep green buttons, a typeface made for people with low vision, and roomy controls. This feature builds the page frame and the parts that slice 1 needs, and writes the rules down in `design.md`. Every part is checked by our own scanner and by keyboard tests on each push, because this product sells accessibility and must set the example.

## Requirements

**User stories**:

- As an agency member, I want calm screens where problems stand out, so that I see quickly what needs work.
- As someone who uses a keyboard, a screen reader or large text, I want every part to work for me, so that I can use the product I am asked to trust.
- As the builder, I want ready made parts with fixed rules, so that later screens look alike and stay accessible.

**Acceptance criteria**:

The look

- **AC-1**: `apps/web/design.md` describes colour, type, spacing, shape, focus, components and Dutch wording, and names the file that holds the values.
- **AC-2**: Every text colour has a contrast of at least 4.5 to 1 on every background colour. Control borders, focus rings and icons have at least 3 to 1. A test calculates this from the real values.
- **AC-3**: Colours are named by role, such as `action` or `problem`. The standard Tailwind colours are not available, and a test refuses a loose colour code in a component.
- **AC-4**: The font comes from our own server. Opening a page makes no request to another company.

The page frame

- **AC-5**: Every page, also "not found" and the error page, has a skip link as its first tab stop, a top bar, one `main`, one `h1` and its own Dutch title. The language is `nl`.
- **AC-6**: On a narrow screen the menu folds behind a button that says whether it is open. Escape closes it and puts focus back on the button.
- **AC-7**: After moving to another page inside the app, focus goes to its `h1`, so a screen reader reads where you are.

The components

- **AC-8**: Every component works with only a keyboard, shows a clear focus ring, and tells a screen reader its name, role and state.
- **AC-9**: Everything you can press is at least 44 by 44 px, except a link inside running text. For a choice, its label counts too. No text is smaller than 16 px.
- **AC-10**: After sending a form with mistakes, focus goes to a list at the top. Each item links to its field, and each field shows and announces its own message. What the person typed stays.
- **AC-11**: A message stays until the person closes it or goes to another page. A screen reader reads it out without moving focus, also when the same text comes twice. Closing it puts focus on the `h1`.
- **AC-12**: The confirm dialog keeps focus inside, closes with Escape and returns focus to the button that opened it, or to the `h1` when that button is gone. When the action can't be undone, focus starts on the safe choice. While the action runs, the dialog stays open and says so.
- **AC-13**: Colour is never the only sign. Status labels and messages also have a word, and the current menu item has a line.
- **AC-14**: Four measurable checks:
  - At 320 px wide the page doesn't scroll sideways. Only a `DataTable` may, inside its own area.
  - At 1280 px wide with the root text size doubled, the page doesn't scroll sideways and no text is cut off.
  - In high contrast mode (forced colours), every control keeps a visible border or underline, and its focus outline.
  - When the visitor asks for less movement, every transition and animation lasts 0 seconds.

The proof

- **AC-15**: The page `/voorbeelden` shows every component in every state, `/voorbeelden/tweede` is there to move to, and `/voorbeelden/fout` fails on purpose to show the error page. They work in development and answer "not found" in the built app.
- **AC-16**: On every push, our own scanner completes its journey over that page and finds nothing, not even a point to check by hand. This covers the closed page, the open dialog, a form with mistakes and a message.
- **AC-17**: You have listened to the example page once with VoiceOver, and written down in [verify.md](verify.md) what was wrong and whether it is fixed.

## Decision

**Chosen option**: Option 1: our own small set of components, on React Aria and Tailwind.

One set of role based values in CSS, a small set of our own components on top, and one example page that proves them.

**Implementation skills**: `react-aria` (`react-aria.adobe.com`, `.agents/skills/react-aria/`) · `tanstack-start-best-practices` (`deckardger/tanstack-agent-skills`, `.agents/skills/tanstack-start-best-practices/`) · `playwright-best-practices` (`currents-dev/playwright-best-practices-skill`, `.agents/skills/playwright-best-practices/`)

## Rationale

See [rationale.md](rationale.md).

## Feature design

**Data model**: none. This feature stores nothing and changes no table.

### Values

They live in `apps/web/src/styles.css`, in Tailwind's `@theme`. That file first clears Tailwind's own colours (`--color-*: initial`).

| Role | Value | Used for |
|---|---|---|
| `page` | `#FAFAF7` | Page background |
| `surface` | `#FFFFFF` | Panels, fields, the top bar |
| `subtle` | `#EFF1EC` | Table heads, hover on a secondary button, the neutral status label (with `text`) |
| `text` | `#1B211E` | Normal text |
| `muted` | `#4F5953` | Help text, dates |
| `action` | `#14532D` | Links, main button, focus ring |
| `action-strong` | `#0D3B20` | Hover and press |
| `on-action` | `#FFFFFF` | Text on `action`, `action-strong`, `problem` and `problem-strong` |
| `border` | `#7C857F` | Borders of controls |
| `divider` | `#D9DDD5` | Decorative lines only, never the only sign of something |
| `problem`, `problem-soft` | `#A51621`, `#FBECEC` | Mistakes, serious findings, the button for deleting |
| `problem-strong` | `#7D0F18` | Hover and press on the button for deleting |
| `review`, `review-soft` | `#7A4B00`, `#FBF1DC` | Needs a check by hand, warnings |
| `success`, `success-soft` | `#14532D`, `#E8F1EA` | Something worked |
| `info`, `info-soft` | `#2F4858`, `#EAF0F3` | Neutral news, work in progress |

- **Pairs.** Every text colour (`text`, `muted`, `action`, `action-strong`, `problem`, `problem-strong`, `review`, `success`, `info`) may stand on every background (`page`, `surface`, `subtle` and the four soft colours). `on-action` only stands on the four colours in its row. The lowest is 6.3 to 1. `border` is at least 3.3 to 1 on every background.
- **Dark mode comes later.** Components only use role names, so a second set of values is enough. For now `color-scheme` is `light`.
- **Type:** Atkinson Hyperlegible Next (variable, Latin), from the package `@fontsource-variable/atkinson-hyperlegible-next`, with the device's sans serif font as a fallback and `font-display: swap`. Code uses the device's monospace font. Sizes in `rem`: text 1 with line height 1.6, `h3` 1.25, `h2` 1.5, `h1` 2, with line height 1.25 for headings. Weights 400 and 700. Text lines are at most 70 characters wide.
- **Spacing:** steps of 4 px. 16 px between fields, 32 px between parts of a page. Pages are at most 72 rem wide.
- **Shape:** corners of 6 px, borders of 1 px, no shadows.
- **Focus:** an outline of 3 px in `action`, 2 px away from the element, when the keyboard is used. On a radio button or checkbox it goes around the box you see (React Aria's `data-focus-visible`), because the real control is hidden. Never made with a shadow, because high contrast mode removes those.
- **Narrow screen:** below 48 rem the menu folds.
- **Movement:** only short colour changes, and none when the visitor asks for less movement.

### Components

In `apps/web/src/components/`, one file per component. "React Aria" means `react-aria-components`. Plain HTML is used where the browser's own control is already the best one.

| Component | Built on | States and rules |
|---|---|---|
| `PageFrame` | HTML | Skip link, product name, menu, account link, message area, `main`. Shows no menu or account link until a route gives them |
| `Breadcrumbs` | HTML | List in a `nav` with a name. The last item is the current page and not a link |
| `TextLink` | TanStack Router's `Link` | Always underlined in running text |
| `Button` | React Aria | Main (`on-action` on `action`), secondary (`text` on `surface` with a `border` line) and danger (`on-action` on `problem`). While busy it keeps its focus and width, says "Bezig" and ignores a second press |
| `Form` | React Aria | Holds the rules under "Forms" below and shows `ErrorSummary` |
| `TextField` | React Aria | Label above, optional help text, message below. Also for email, password and several lines. Never a placeholder instead of a label |
| `SelectField` | HTML `select` | The same label, help and message as `TextField` |
| `RadioField` | React Aria's `RadioGroup` | The group has the label, help text, message and "required". The whole label of an option can be pressed |
| `CheckboxField` | React Aria | One choice with its own message. The whole label can be pressed |
| `ErrorSummary` | HTML | Heading "Er ging iets mis" with a link per mistake |
| `Message` | HTML | Success, info, warning and problem, with an icon, a word and a close button |
| `StatusLabel` | HTML | Neutral, info, success, review and problem, always with a word |
| `DataTable` | HTML `table` | Has a caption and column heads. On a narrow screen it scrolls inside its own named area, which Tab can reach |
| `ConfirmDialog` | React Aria | Title, explanation, a named action such as "Winkel verwijderen", and "Annuleren". With `destructive` it has the role `alertdialog` |
| `Progress` | React Aria | With a known part, or only "Bezig". Always with text |
| `EmptyState` | HTML | What will appear here, and one action |

- **No disabled buttons.** People can't always find out why a button is grey. The button works and the form says what is missing.
- Fields that may stay empty say "(niet verplicht)" in the label. The others are required and are announced as such.
- Icons are a few small inline SVG files of our own, hidden from screen readers, because the word next to them says it.

### Page frame, focus and messages

- React Aria gets the language `nl-NL` from an `I18nProvider` in `__root.tsx`, so its hidden texts are Dutch too.
- **One frame.** `__root.tsx` mounts `PageFrame` once, around all pages. It stays when you move, so messages and their live areas survive. A route gives its menu items and account link through its route context, and the deepest route that gives them wins.
- **Focus after a move.** `PageFrame` listens to the router. When a move is finished and the path changed, it puts focus on the `h1` (`tabindex="-1"`). It does nothing on the first load, or when only the part after `?` or `#` changes.
- **Current menu item.** Addresses are compared per whole part, so `/winkels` doesn't match `/winkels-x`, and `/` only matches itself. When several items match, the longest one wins. It gets `aria-current="page"`.
- **Error pages.** "Not found" and an unexpected error both show inside the frame, in Dutch. The error page says what to do and never shows technical details. If the frame itself fails, a plain Dutch page without a menu appears.

**Messages**

- `showMessage(kind, text, { afterMove })` puts one message in the message area. A new one replaces the old one. With `afterMove: true` it waits for the next move, shows on that page, and the move after that removes it. Without it, the next move removes it.
- The message area has two parts that always exist: one with `role="status"`, and one with `role="alert"` for problems. Each message first empties its part and then fills it, so the same text is read out again.

**Forms**

- `Form` sets `validationBehavior="aria"`. Otherwise the browser stops the form itself and the summary never shows.
- It sends through `onSubmit`, not through React's form `action`, because that empties the fields afterwards.
- `ErrorSummary` gets a list of `{ field, message }`, in the order of the form. Features check their input with Zod on the server and pass that list on. The example form checks nothing on a server: its `onSubmit` sets two fixed mistakes.
- Focus goes to the summary after every failed attempt, also when the mistakes are the same.
- A link in the summary calls `focus()` on the control itself. For a group of radio buttons that is the chosen option, or else the first.
- **Before the page is ready** (the server's HTML is there, but React isn't yet), the button has `type="button"`, so it can't send the form and wipe what was typed. The form also has `method="post"`, so typed text never lands in the address. A form with one text field can still be sent with Enter in that short moment. That is accepted.
- When React is ready, the root sets `data-ready` on `html`. Tests wait for that.

**The confirm dialog**

- With `destructive`, focus starts on "Annuleren". Otherwise it starts on the named action.
- While the action runs, the dialog stays open, the button says "Bezig", and Escape and "Annuleren" do nothing.
- When it works, the dialog closes. When it fails, the dialog stays open, shows the problem in a `role="alert"` and can be closed again.

### Value sourcing

| Where | Value | Source |
|---|---|---|
| `PageFrame` | Product name | One constant, `PRODUCT_NAME` in `src/product.ts`, now "checkout-check" |
| `PageFrame` | Menu items | The route context. None until feature 5. On the example pages: "Onderdelen" (`/voorbeelden`) and "Tweede pagina" (`/voorbeelden/tweede`) |
| `PageFrame` | Account link | The route context, as text and address. None until feature 5. On the example pages: "Account", to `/voorbeelden/tweede` |
| Page title | Text in the browser tab | The route's own title, then " · " and `PRODUCT_NAME`. Home: "Begin". Example pages: "Voorbeelden" and "Tweede voorbeeld". Others: "Pagina niet gevonden" and "Er ging iets mis". The HTML has exactly one `title` |
| `h1` after a move | What gets focus | The only `h1` inside `main` |
| `ErrorSummary` | Field and message | The list from the form's server function. On the example page: fixed examples |
| `ErrorSummary` | Link target | The control whose `id` equals the field's name. In a group, the first option has that `id` |
| `Message` | Kind and text | The call to `showMessage` |
| `ConfirmDialog` | Whether the action can't be undone | Input, `destructive` |
| `StatusLabel` | Word and tone | Input. For a scan: `queued` Wacht (neutral), `running` Bezig (info), `finished` Afgerond (success), `partial` Niet afgerond (review), `failed` Mislukt (problem), `cancelled` Gestopt (neutral) |
| `Progress` | How far | Input, a number from 0 to 100, or nothing when unknown |
| `/voorbeelden` and the two pages under it | Whether they exist | `import.meta.env.DEV`, which Vite sets |

### Key invariants

- A component never holds a colour code, only a role.
- A page never builds its own button, field or message. A missing part is added here first, together with its example.
- Every component and state is on the example page. Otherwise nothing checks it.
- Texts are Dutch and use "je". They say what happened and what to do next, without blame.

### Security model

- The example pages have made up data only, call no server function and don't exist in the built app.
- React escapes all text. No component may use `dangerouslySetInnerHTML`.
- No requests to other companies, so no visitor data leaves through fonts or icons.

### Keys in tests

The project rule that only Tab, Shift+Tab, Escape and arrow keys may be pressed protects real shops, so it stays as it is for the scanner. The keyboard tests in `apps/web` drive the browser themselves and also press Enter and Space, but only on our own example page on `localhost`. They don't use or change `packages/scanner/src/safety.ts`.

### Critical test scenarios

With `node:test`, `playwright-core` and the installed Chrome, like the existing browser tests.

- **One file, one server.** All browser tests for the app are in one test file that starts one development server on a free port. Test files run at the same time, and several servers would share one Vite cache.
- **Never the real database.** The server starts with a made up `DATABASE_URL` that points to a closed port on this computer. A value that is already set wins over `apps/web/.env`, so a test never reaches Neon.
- **Warm up first.** The tests open the example pages once before they start, because Vite may reload the page the first time it finds a package.

What the tests do:

- Contrast of every pair under "Pairs", read from `styles.css`, verifies **AC-2**
- No colour codes in components, and Tailwind's own colours don't exist, verifies **AC-3**
- Opening the example page, and `/` in the built app, only makes requests to `localhost`, verifies **AC-4**
- Walk through the page with Tab: the skip link comes first and jumps to `main`. Read the title, language and `h1` of the home, example, "not found" and error pages, verifies **AC-5**
- Open and close the menu by keyboard at 320 px, with an axe check while it is open, verifies **AC-6**
- Move between the two example pages and read which element has focus and which menu item is current, verifies **AC-7**
- Operate each component by keyboard and read its name, role and state. Measure the 3 px `action` outline on the part you see. The scanner can't judge this for radio buttons and checkboxes, because it only looks at the hidden control, verifies **AC-8**
- Measure every control and the smallest text, verifies **AC-9**
- Send a form with two mistakes, twice, and find focus on the summary both times. Follow each link, one of them to a group, and find the typed text still there, verifies **AC-10**
- Show a message, find it in the live area with focus unchanged, and show the same one again. Close it and find focus on the `h1`. Show one across a move to another page, verifies **AC-11**
- Open both kinds of dialog, read where focus starts, press Tab past the last button, press Escape. Run an action that works, one that fails and one that removes the button behind the dialog, verifies **AC-12**
- The four checks of AC-14, each on the whole example page, and a word next to every status colour, verifies **AC-13**, **AC-14**
- The built app answers 404 on `/voorbeelden` and the two pages under it. This and the check on `/` need a build, so they are skipped with a clear reason when there is none. GitHub always builds first, verifies **AC-15**
- Our own scanner runs a journey over the example page, verifies **AC-16**. The test asks for all of these:
  - `completed` is true, the four expected checkpoints are there by name, none has `tabLimitReached`, and there are no findings.
  - The step that shows a message has `expectStatus`. The step that sends the form doesn't, because the scanner doesn't count focus on a summary as an announcement. The keyboard test covers that.
  - When the page grows past the scanner's limit of tab stops, split it into more pages, and don't raise the limit.

By hand: read `design.md` next to `styles.css` and the example page, verifies **AC-1**. `Cmd + F5` starts VoiceOver on the Mac. Follow the steps in `verify.md`, verifies **AC-17**

## Build plan

Tracer Bullet: first one component through every layer, from colour value to the check on GitHub, then the rest.

1. [x] Add Tailwind, React Aria and the font, `styles.css` with all values, and Biome's setting for Tailwind's CSS, satisfies **AC-3**, **AC-4**
2. [x] Add `Button`, the example page and a first test that starts the app, runs our scanner on it and presses the button by keyboard. Try a bare React Aria dialog here too, to learn early whether the scanner stays silent on it, satisfies **AC-8**, **AC-15**, **AC-16**
3. [x] Add the tests for contrast, loose colours and outside requests, satisfies **AC-2**, **AC-3**, **AC-4**
4. [x] Add `PageFrame` in `__root.tsx` with the skip link, menu and focus after a move, the other two example pages, the "not found" and error pages, `Breadcrumbs` and `TextLink`, satisfies **AC-5**, **AC-6**, **AC-7**, **AC-13**
5. [x] Add `Form`, the fields and `ErrorSummary` with an example form, satisfies **AC-8**, **AC-9**, **AC-10**
6. [x] Add `Message`, `StatusLabel`, `Progress` and `EmptyState`, satisfies **AC-11**, **AC-13**
7. [x] Add `ConfirmDialog` and `DataTable`, satisfies **AC-8**, **AC-12**, **AC-14**
8. [x] Extend the scanner journey and add the tests for size, narrow screens, large text, high contrast and movement, satisfies **AC-9**, **AC-14**, **AC-16**
9. [x] Write `apps/web/design.md` from what was built, satisfies **AC-1**
10. [ ] Follow the VoiceOver steps in `verify.md`, write down what is wrong and fix it, satisfies **AC-17**

## Consequences

**Positive**:

- Later features put screens together from checked parts.
- You can show agencies that your own app passes your own scanner.
- Our scanner is tested on a modern app, which can show faults in the scanner itself.

**Negative / tradeoffs**:

- Three new packages, and the tests on each push take longer because a browser opens the app.
- Each new component needs an example and a keyboard test before it can be used.
- "Nothing found" also counts points to check by hand. When our scanner is wrong about one, fix the scanner and add the case to the demo shop, as the project rules ask.
- Most checks run on the development server. In the built app only the home page and the "not found" answers are checked.
- An automatic check and one VoiceOver session don't prove that everyone can use it. Test with people with a disability before you make claims in public.

**Neutral**:

- The Dutch report keeps its own look until feature 11.
- The home page stays a placeholder, inside the new frame.

## Follow-up

- [ ] Feature 5: give the menu items and the account link through the route context.
- [ ] Later, for the scanner: count focus on an error summary as an announcement, with a case in the demo shop. Real shops use this pattern too.
- [ ] Feature 11: give the client report the same values, together with the agency's own colours.
- [ ] Feature 18: decide the final product name and a logo.
- [ ] Later: dark mode, as a second set of values.
