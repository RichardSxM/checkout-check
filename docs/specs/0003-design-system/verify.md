# Verify: design system · spec 0003 · updated 2026-12-27

_Steps derived from spec 0003 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Commands

- [ ] `pnpm build`, then `pnpm test` → no failures, and no skipped test for the built app → AC-2 to AC-16
- [ ] `pnpm lint` and `pnpm typecheck` → no errors

## By eye

- [ ] Put `apps/web/design.md` next to `styles.css` and `localhost:3000/voorbeelden` → they agree on colour, type, spacing, shape, focus, components and wording → AC-1
- [ ] Look at the example page at a normal width and on a narrow one → calm, readable, nothing overlaps → AC-14

## VoiceOver, once, by the owner → AC-17

Run `pnpm dev`, open `localhost:3000/voorbeelden` in Safari, and press `Cmd + F5` to start VoiceOver. The same keys stop it. `Ctrl + Option + right arrow` reads the next part.

- [ ] Press Tab once → you hear the skip link. Press Enter → reading goes on in the main part
- [ ] Read the page from top to bottom → headings, fields and buttons have a Dutch name that makes sense without seeing them
- [ ] Follow "Tweede pagina" in the menu → you hear the heading of the new page
- [ ] Send the example form with mistakes → you hear that something is wrong and how to reach each field
- [ ] Follow a link in that list → you hear the field, its message and that it is required
- [ ] Show a message, twice → you hear it both times, and you stay where you were
- [ ] Open the dialog for deleting → you hear its title and explanation, and you start on "Annuleren"
- [ ] Close it with Escape → you are back on the button that opened it
- [ ] Read the table → you hear its caption, and the column head with each cell

## What VoiceOver found

| Date | Part | What was wrong | Fixed? |
|---|---|---|---|
