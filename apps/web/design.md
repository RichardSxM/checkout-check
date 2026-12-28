# Design

How the web app looks and why. The values live in [src/styles.css](src/styles.css) and nowhere else. Every component in every state is on `localhost:3000/voorbeelden` while `pnpm dev` runs. The decisions behind this are in [spec 0003](../../docs/specs/0003-design-system/index.md).

## Character

Calm, light and roomy. Near black text on warm white, one deep green for what you can do, and colour only where something needs attention. This product sells accessibility, so when looks and ease of use pull apart, ease of use wins.

## Colour

Colours are named by role. Tailwind's own colours, such as `bg-red-500` or `bg-white`, don't exist here, and a test refuses colour codes in a component.

| Role                                        | Use it for                                                                             |
| ------------------------------------------- | -------------------------------------------------------------------------------------- |
| `page`, `surface`, `subtle`                 | The page, panels and fields on it, table heads and hover                               |
| `text`, `muted`                             | Normal text, and help text or dates                                                    |
| `action`, `action-strong`                   | Links, the main button and the focus ring, and their hover                             |
| `on-action`                                 | Text on `action`, `action-strong`, `problem` and `problem-strong`, and on nothing else |
| `border`                                    | Borders of controls                                                                    |
| `divider`                                   | Decorative lines. Never the only sign of something                                     |
| `problem`, `problem-strong`, `problem-soft` | Mistakes, serious findings, deleting                                                   |
| `review`, `review-soft`                     | Needs a check by hand, warnings                                                        |
| `success`, `success-soft`                   | Something worked                                                                       |
| `info`, `info-soft`                         | Neutral news, work in progress                                                         |

- Every text colour may stand on every background. A new colour goes into the lists in `test/look.test.ts`, which calculates the contrast.
- Colour is never the only sign. Put a word next to it.
- There is no dark mode yet. Components only use role names, so a second set of values is enough later.

## Type

Atkinson Hyperlegible Next, made for people with low vision, from our own server. Code uses the device's own monospace font.

- Sizes are `text-base`, `text-h3`, `text-h2` and `text-h1`. Nothing is smaller than `text-base` (16 px). `h1`, `h2` and `h3` get theirs without a class.
- Two weights: normal and bold.
- Lines of text are at most about 70 characters wide (`max-w-text`). Paragraphs and headings already are.

## Spacing and shape

- Steps of 4 px. Use `gap-4` between fields and `gap-8` between parts of a page. Pages are at most `max-w-page` wide.
- Corners are `rounded-md`, borders are 1 px, and there are no shadows.
- Everything you can press is at least 44 by 44 px (`min-h-11 min-w-11`), except a link inside running text.
- Below 48 rem the menu folds. Only a `DataTable` may scroll sideways, inside its own area.

## Focus and movement

- The ring is an outline of 3 px in `action`, 2 px away, and appears at once. Every element gets it without a class. Never remove it, and never make it with a shadow, because high contrast mode removes those.
- For a hidden control, such as in a radio button, the box you see gets the ring with `focus-ring`.
- High contrast mode also removes backgrounds and shows transparent borders. Never let a background be the only sign of a state.
- Only colours change with a transition, never the ring. Nothing moves for who asks for less movement.

## Page frame

`PageFrame` is around every page already, so a page starts with its `h1` and has no `main` of its own.

- Give each page one `h1` and a title with `head: pageHead('Winkels')`.
- Give the menu and account link through the route context: `beforeLoad: () => ({ menu, account })`. The deepest route that gives them wins.
- After a move, focus goes to the `h1` by itself.
- `showMessage(kind, text)` shows a message. When you also go to another page, add `{ afterMove: true }`, or the move takes it away.
- A message is at the top and scrolls with the page, so it never covers the control that has focus. A screen reader always reads it, but someone far down doesn't see it. Then also show the result where they are.

## Components

Never build a button, field or message inside a page. When something is missing, add it to `src/components/` first, together with an example on `/voorbeelden` and a keyboard test. Otherwise nothing checks it.

| Component                                                 | Use it for                                                                                                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                                                  | Actions. `main` once per part of a page, `secondary` for the rest, `danger` for deleting                                        |
| `TextLink`                                                | Going somewhere. Always underlined                                                                                              |
| `Breadcrumbs`                                             | The way back on deeper pages                                                                                                    |
| `Form`                                                    | Every form. `onSubmit` gives back the mistakes, and the form does the rest. A mistake without a `field` is about the whole form |
| `TextField`, `SelectField`, `RadioField`, `CheckboxField` | Fields. Radio buttons up to about five choices, a list for more                                                                 |
| `StatusLabel`                                             | One word about a state. For scans, take it from `src/scan-status.ts`                                                            |
| `Progress`                                                | Something that takes a while. Leave `value` out when nobody knows how far it is                                                 |
| `DataTable`                                               | Rows that people compare. The first column names the row                                                                        |
| `EmptyState`                                              | A list without anything in it yet, with the one action that fills it                                                            |
| `ConfirmDialog`                                           | Before something big. With `destructive` when it can't be undone                                                                |

- There are no disabled buttons. Let people press, and say what is missing.
- There are no placeholders in fields. Use `help`, which stays while typing.
- A field's `name` is also its `id`, so use each name once per page.
- `ConfirmDialog` closes when `onConfirm` is done. Also wait there for the page to show the change, so focus ends up in the right place.

## Wording

Dutch, with "je". Short and without blame.

- Say what happened and what to do next: "De winkel is niet bereikbaar. Controleer het adres."
- A button names its action: "Winkel verwijderen", never "OK" or "Ja".
- A mistake says how to fix it: "Vul een adres in dat begint met https://", never "Ongeldige invoer".
- Fields are required unless the label says "(niet verplicht)". `isOptional` adds that.
- Never show technical details. Log them on the server.
