# 0003. Rationale: design system and base components

The build spec is in [index.md](index.md). This file records why.

## Context

The web app has two bare pages without any styling. Features 5 to 8 need forms, lists, messages and progress, and would each invent their own without a shared set.

These forces shape the choice:

- **Credibility.** The product tells others what is wrong with their accessibility. A mistake in our own screens costs more trust than it would elsewhere.
- **One person** builds and maintains it, so the set must stay small and the checks must run by themselves.
- **Free for now.** No paid design tools, fonts or tests.
- **Weekly use.** Agencies come back to read findings, so reading comfort matters more than a striking first look.

Spec 0001 already chose React Aria Components with Tailwind.

## Options considered

### Option 1: Our own small set on React Aria and Tailwind

React Aria brings the behaviour of difficult parts, such as dialogs. We add the look and use plain HTML for the simple parts.

**Pros**:

- Tested behaviour for keyboard and screen readers, and full control over the look
- Only the parts we need

**Cons**:

- We style and check each part ourselves

### Option 2: A ready made styled library

A set such as shadcn/ui or Mantine, adjusted to our colours.

**Pros**:

- Many parts at once, and the first screens are ready sooner

**Cons**:

- It goes against spec 0001, and brings many parts that nobody checks
- Accessibility differs per part, so we would have to check all of them anyway

### Option 3: Plain HTML and CSS only

**Pros**:

- No packages, and the browser's own controls are very reliable

**Cons**:

- We would build focus and announcements for dialogs and busy buttons ourselves, which is where most mistakes happen

## Rationale

Option 1 gives the best behaviour for the least upkeep. The set stays small, because each part must earn its place in slice 1. The table and the choice list are plain HTML on purpose. React Aria's table is made for moving through cells with the arrow keys, which only gets in the way in a list you read, and the browser's own choice list works best on phones.

**The look.** Calm colours leave red and amber free for findings. Deep green stands apart from the many blue business apps and is far from both. Atkinson Hyperlegible Next was made for readers with low vision, so the typeface itself supports what the product stands for. Runner up: ink and blue with Source Sans 3, which is safe but forgettable.

**A bar at the top** instead of a menu at the side, because there are only a few main items and findings need the width. Move it to the side when there are more than about six.

**A summary plus a message per field**, because people with a screen reader otherwise don't know how many mistakes there are. Messages stay on the page, because messages that vanish are missed by slow readers and by people who zoom in.

**The example page lives in the app** and not in a separate tool. It needs no second build, and our own scanner can visit it like any other page. It is left out of the built app, so it never has to be kept tidy for visitors.

**No disabled buttons and no small text** are stricter than WCAG asks. They cost little now and are hard to add later.
