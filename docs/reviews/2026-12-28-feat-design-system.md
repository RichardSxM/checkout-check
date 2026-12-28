# Review, feat/design-system, 2026-12-28

**Reviewed by**: Claude Sonnet 5.6 (author on Claude Opus 5.6)
**Scope**: 45 files, branch vs main (`pnpm-lock.yaml` and `routeTree.gen.ts` skipped)
**Verdict**: Changes requested

## Summary
This change adds the design system: colours and type, the page frame, the base components, example pages and browser tests. It is careful work, and the common paths behave well. Three faults sit outside the paths the tests walk. Typed text is wiped when React starts, the message bar can hide the focused field, and focus gets lost after deleting a row. Later screens will inherit all three, so fix them now.

"Proven" means I ran it in Chrome against a copy of the app in my scratchpad, with a few extra probe routes and a made up database address. "Reasoned" means I only read the code.

## Major
### 🟠 What a person types before React runs is wiped, `apps/web/src/components/TextField.tsx:23`
**Problem**: Proven. I held back the scripts, filled in the example form, then let them load. The shop name and the note became empty and the checkbox became unticked. The plain `select` kept its value. React Aria's fields are controlled, so React puts its own empty value back when it starts. `RadioField` works the same way (reasoned).
**Why it matters**: The spec and `Form.tsx` promise that typed text is not lost. On a slow line, or with a password manager that fills early, the input disappears without any notice. Every later form gets this, including sign in. The test "before React runs" only reads two attributes, so it cannot see this.
**Suggested fix**: Keep what is in the page when React starts. For example, read the value from the control and hand it to the field, or make fields read only until `useReady` is true. Add a test that delays the scripts, types, lets them load and reads the values.

### 🟠 The message bar can hide the field or button that has focus, `apps/web/src/components/PageFrame.tsx:108` and `Message.tsx:57`
**Problem**: Proven. The bar is `sticky top-0` with a solid background, and nothing keeps focused parts clear of it. With one success message shown, I moved back up with Shift+Tab. At 1280 by 900 the bar is 110 px and fully hid `platform` and `winkelnaam`. At 320 by 500 it is 177 px and fully hid about ten controls.
**Why it matters**: A keyboard user cannot see where they are. This fails WCAG 2.2 criterion 2.4.11 (level AA), in a product that sells accessibility testing. Our scanner and the tests do not catch it.
**Suggested fix**: Drop `sticky`, or give the page a `scroll-padding-top` as high as the bar while a message shows. A long message on a small screen must still leave room. Add a test that shows a message and checks that no focused control lies under the bar.

### 🟠 Focus is lost when the dialog sits in the row it deletes, `apps/web/src/components/ConfirmDialog.tsx:31`
**Problem**: Proven. I put a `ConfirmDialog` inside a list row and removed the row in `onConfirm`, waiting for the page as the docs ask. Focus ended on `body`. The rescue runs only when `isOpen` turns false while the dialog stays on the page. Here the dialog leaves with its row, so it never runs.
**Why it matters**: A delete button per row, each with its own dialog, is the most natural way to build the shop list. AC-12 asks for focus on the `h1` then. The example page only tests a dialog that outlives its button.
**Suggested fix**: Also rescue focus when the component unmounts while open or just closed. Add a row example and a keyboard test. If you only want one dialog per list, say so in `design.md`, but fixing it is safer.

## Minor
### 🟡 The failure message stays after a later success, `apps/web/src/components/Form.tsx:42`
**Problem**: Proven. Make `onSubmit` throw once, then succeed. "Het versturen is niet gelukt" is still on the page.
**Why it matters**: The person thinks it failed again and may send it twice.
**Suggested fix**: Close the form's own problem message when a new attempt starts. Do not close other messages.

### 🟡 Two mistakes for one field break the list, `apps/web/src/components/ErrorSummary.tsx:37`
**Problem**: Proven. Two entries with the same `field` give two links and a React duplicate key error. The field itself shows only the first.
**Why it matters**: The spec says features pass on what Zod finds, and Zod often reports more than one issue per field.
**Suggested fix**: Keep the first mistake per field in `Form`, or say in the `onSubmit` contract that there is one per field.

### 🟡 A mistake that belongs to no field gives a dead link, `apps/web/src/components/ErrorSummary.tsx:39`
**Problem**: Reasoned. `Mistake` requires a `field`. A general refusal can only use a made up name, and then the link does nothing.
**Why it matters**: Sign in ("address or password is wrong") and `Refused` codes need this soon.
**Suggested fix**: Allow a mistake without a field and show it as plain text.

### 🟡 `afterMove` waits for too long when the path stays the same, `apps/web/src/messages.ts:30`
**Problem**: Proven. Call `showMessage` with `afterMove`, then move to the same path with another `?` part. Nothing shows. The message later appears on an unrelated page.
**Why it matters**: Saving a filter or a tab on the same path gives a wrong message in the wrong place.
**Suggested fix**: Show or drop the waiting message on any finished move, or document that the path must change.

### 🟡 Menu and breadcrumb links cannot carry route params, `apps/web/src/frame.ts:3`
**Problem**: Reasoned. `PageLink` holds `label` and `to` only.
**Why it matters**: Breadcrumbs are meant for deeper pages, such as one shop and its scans, and those paths hold an id. `currentItem` also compares the pattern, not the real address.
**Suggested fix**: Add `params` to `PageLink`, pass it to the links, and match on the built address.

### 🟡 The folded menu reacts in odd ways, `apps/web/src/components/PageFrame.tsx:32` and `:42`
**Problem**: Proven. Choosing the current page leaves the menu open. With the menu open, Escape in a form field moves focus back to the menu button.
**Why it matters**: The first looks like a dead tap. The second throws a keyboard user out of the form.
**Suggested fix**: Close the menu when any of its links is pressed. Only handle Escape while focus is inside the header.

## Nits
- ⚪ `apps/web/src/components/DataTable.tsx:21`, the table area is a Tab stop even when nothing scrolls.
- ⚪ `apps/web/src/components/DataTable.tsx:29`, `head` is the key, so an actions column with an empty head gives an empty `th`, and two of them clash.
- ⚪ `apps/web/test/ui.test.ts:544`, the built app test runs against any old `.output`. Build first, or you test stale code.
- ⚪ `apps/web/test/ui.test.ts:500`, AC-14 says every control keeps its ring in high contrast, but three are checked.

## Strengths
- Deleting inside a dialog and moving to another page works well: focus lands on the new `h1` and the waiting message shows (proven). "Probeer opnieuw" also recovers from a passing fault.
- `showMessage` refuses to run on the server, and the server snapshot is always empty, so visitors never share messages.
- The tests read what people notice: focus, names, live regions, sizes and contrast from the real values. The scanner test also guards against a half finished run.
- The test server always gets a closed database address, so tests cannot reach Neon.

## Test coverage
The spec's criteria are mostly covered by real browser tests. Gaps:
- AC-10: typing before React runs is not tested.
- AC-8: nothing checks that a message leaves focused controls visible.
- AC-12: only a dialog that outlives its button is tested.
- No test makes `onSubmit` or `onConfirm` throw.

I did not rerun the full suite, lint or typecheck.
