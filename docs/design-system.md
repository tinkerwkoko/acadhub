# AcadHub web design system

The public website and the signed-in app share type, spacing, buttons and accessibility rules, but not a mood. The **website** is playful (see "The website" below). The **app** stays ivory and wine so students can concentrate.

One spec for `apps/web`. Tokens and shared classes live in `apps/web/src/styles/tokens.css`; this page says how to use them. `apps/admin` has its own stylesheet and is not covered yet.

## Where the rules come from

| Rule | Source |
| --- | --- |
| Spacing steps, motion curves | IBM Carbon |
| Small, medium and large spacing roles | Atlassian |
| 44px touch targets | Microsoft Fluent 2, Apple HIG |
| Breakpoint thinking, 40 to 60 characters per line | Material 3 |
| 8px grid unit, fixed gutters | Ant Design |
| Few typefaces, hierarchy by size, weight and colour | Apple HIG |

## Spacing

One scale, in px: **2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96**.

- 2 to 8: inside a control, or between an icon and its label.
- 12 to 24: padding inside a surface, and gaps between related items.
- 32 to 96: between groups and page sections.
- 6 and 20 are for control padding and list rows only. Do not use them for layout.
- Do not use the Tailwind steps `2.5`, `3.5`, `4.5`, `7`, `9`, `11` or `14` for padding, margin or gaps.

`.page` sets the content width (1312px) and gutters (16, 32, 48).

## Type

Fraunces for headings, Plus Jakarta Sans for everything else. Website headlines use "Fraunces Soft", one heavy rounded cut of the same face. Both are self-hosted, work offline, and include ₦ and the Yoruba letters ẹ, ọ and ṣ.

| Class | Size | Use |
| --- | --- | --- |
| `t-mega` | 46 to 96 | Home page headline and prices |
| `t-title` | 36 to 64 | Page title, website section heading |
| `t-heading` | 28 to 40 | Smaller section heading |
| `t-subheading` | 22 | Item heading |
| `t-lead` | 18 | Opening paragraph |
| `t-body` | 16 | Public page copy |
| `text-sm` / `text-xs` / `text-2xs` | 14 / 13 / 12 | App interface text |

- Nothing renders below 12px.
- Sentence case. No tracked capitals and no small label above a heading.
- `font-mono` means fixed-width figures for course codes, scores and clocks. Real code uses `font-code`.

## Colour

Ivory `body`, white `card`, `oat` for quiet fills, `ink` for text, `wine` for the one main action and links, `wineSoft` for highlights, `oxblood` for a single dark section. Secondary text is `slateWarm`, then `stoneWarm`. Every text pair above meets WCAG AA. The `emerald` steps are retuned for success states.

## Shape

10px small controls, 14px inputs and rows, 20px surfaces, 28 to 48px for website cards and sections, full for buttons and chips. No dark outlines: fields and quiet buttons use a soft fill and a faint edge, and a wine glow when focused. Avoid boxing content that a rule or space can separate.

## Buttons

`.btn` with `.btn-primary`, `.btn-quiet` or `.btn-light` (on dark), plus `.btn-honey` on the website, on wine only. 48px tall, or 44px with `.btn-sm`. One primary button per view.

Inside the app, dense secondary controls (filters, chips, row actions) are still 32 to 40px tall. Give new ones 44px, and raise the old ones as each screen is next worked on.

## Motion

| Purpose | Duration | Curve |
| --- | --- | --- |
| Hover, press, colour | 150ms | `--ease-standard` |
| Drawer, toggle, accordion | 240ms | `--ease-standard` / `--ease-enter` |
| Entrance | 400 to 600ms | `--ease-enter` |
| Scroll reveal, once per block | 700ms, 90ms apart | `--ease-enter` |
| Playful pop, tilt, sticky notes (website) | 240 to 420ms | `--ease-spring` |

Use `ScrollReveal` for scroll entrances: `rise` for a block, `stagger` for a list. Never on the first screen. `prefers-reduced-motion` turns all of it off.

## The website

- **Colour:** ivory, oat and wine carry every page, with `oxblood` for one dark section. `honey` is the only extra colour: a button on wine, a highlight, a few details. Use `honeyLight` for text on wine and `honeySoft` for pale fills. Do not add another hue. The green `emerald` steps are for a right answer only.
- **Header:** it has no background of its own at the top, so it sits on the hero. Once the page scrolls it becomes a floating ivory bar.
- **Home hero:** fills the first screen, so the next section only shows its rounded edge.
- **Sections:** `.slab` is a flat, full-width band. Only the first section after a hero adds `.slab-lift`, the rounded top the characters stand on.
- **Characters:** `Buddy` draws nine study characters in brand colours with five moods. The face is small and close-set and always sits on a light area. They react to what the visitor does; use them to show a feeling, not to fill a gap.
- **Semester section:** `SemesterSlider` pins and moves one stage per scroll. A mouse or trackpad gesture is one step; touch, keyboard and the line follow the scroll position. Visitors who ask for reduced motion keep ordinary scrolling, and windows under 600px or over 1800px tall skip the pinning. Pin at most one section per page.
- **Play:** `BuddyPile` is decoration, so it is hidden from screen readers and stops using the processor once everything has settled. A sideways drag grabs a character; an up or down swipe scrolls the page.
- **Courses:** `CourseCards` shows one page at a time and shortens the page list as the catalogue grows.
- **Testimonials:** real quotes only, in `features/landing/testimonials.ts`. While the list is empty the wall invites students to write the first one.

## Checks before merging UI work

1. No horizontal scroll at 390px and 1440px.
2. Visible focus ring on every control.
3. No sizes below 12px and no spacing outside the scale.
