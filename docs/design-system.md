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

The **website** uses one family, Onest, set by the `.site` wrapper; its ₦ is a single glyph borrowed from Reddit Sans ("Naira"). The **app** uses Fraunces and Plus Jakarta Sans. All are self-hosted, work offline, and cover the Yoruba letters ẹ, ọ and ṣ.

| Class | Size | Use |
| --- | --- | --- |
| `t-mega` | 40 to 72 | Home page headline only |
| `t-page` | 38 to 60 | Inner page headline, in `oxblood` |
| `t-title` | 30 to 44 (app 36 to 56) | Page title, website section heading, prices |
| `t-heading` | 24 to 28 (app 28 to 40) | Heading inside a card or a smaller section |
| `t-subheading` | 20 (app 22) | Item heading |
| `t-lead` | 18 | The paragraph under a section heading |
| `t-body` | 16 | Public page copy |
| `text-sm` / `text-xs` / `text-2xs` | 14 / 13 / 12 | App interface text |

- On the website, level comes from size, then weight, then colour. Three weights: 700 for page and section headings, 600 for card headings and labels, 400 for reading. Headings are `ink`, reading text is `slateWarm`, and `wine` text is only for links and course codes.
- One `t-title` per section, always followed by `t-lead`. Do not style a paragraph with bare `text-lg`.
- Nothing renders below 12px.
- Sentence case. No tracked capitals and no small label above a heading.
- `font-mono` means fixed-width figures for course codes, scores and clocks. Real code uses `font-code`.

## Colour

Ivory `body`, white `card`, `oat` for quiet fills, `ink` for text, `wine` for the one main action and links, `wineSoft` for highlights. Secondary text is `slateWarm`, then `stoneWarm`. Every text pair above meets WCAG AA. The `emerald` steps are retuned for success states.

## Shape

10px small controls, 14px inputs and rows, 20px surfaces, 28 to 48px for website cards and sections, full for buttons and chips. No dark outlines: fields and quiet buttons use a soft fill and a faint edge, and a wine glow when focused. Avoid boxing content that a rule or space can separate.

## Buttons

`.btn` with `.btn-primary`, `.btn-quiet` or `.btn-light` (on dark). 48px tall, or 44px with `.btn-sm`. One primary button per view.

Inside the app, dense secondary controls (filters, chips, row actions) are still 32 to 40px tall. Give new ones 44px, and raise the old ones as each screen is next worked on.

## Motion

| Purpose | Duration | Curve |
| --- | --- | --- |
| Hover, press, colour | 150ms | `--ease-standard` |
| Drawer, toggle, accordion | 240ms | `--ease-standard` / `--ease-enter` |
| Entrance | 400 to 600ms | `--ease-enter` |
| Scroll reveal, once per block | 700ms, 90ms apart | `--ease-enter` |
| Playful pop, sticky notes (website) | 240 to 420ms | `--ease-spring` |

Use `ScrollReveal` for scroll entrances: `rise` for a block, `stagger` for a list. Never on the first screen. `prefers-reduced-motion` turns all of it off.

## The website

- **Colour:** ivory, white and oat carry every page. `wine` is for buttons, links, the logo and small highlights, never a full-width background. `oatDeep` is the footer. Do not add another hue. The green `emerald` steps are for a right answer only.
- **Header:** a solid ivory bar with a hairline under it, the same on every page.
- **Sections:** `.slab` is a flat, full-width band. Only the first section after a hero adds `.slab-lift`, the rounded top.
- **Pictures:** `Papers` draws study papers (past question, checklist, quiz, course list, pod) in brand colours, No faces or mascots.
- **Weeks section:** `SemesterPanels` keeps all four weeks in sight as side-by-side panels (stacked below 1200px). Pointing at, tapping or tabbing to one opens it. `StepScene` draws what the app does that week. Never tie it to page scrolling: people should always be able to scroll straight past.
- **Scroll reveals:** `ScrollReveal` brings things in once, with a movement people can see: text lifts in line by line (`stagger`), the picture beside it swings in from the right (`side`), and list rows, week panels and study days follow one by one (`.cascade`, `.week`, `.day`). Never hold or slow the page scroll. Everything simply shows under reduced motion and in print.
- **Section height:** sections on the home page use `slab-tall`: roomy, at least 88% of the window on a computer, never forced to fill it.
- **Hero papers:** point at a paper in `PaperFan`, or tap it, and it rises, straightens and plays what is on it while its neighbours make room.
- **Hero scene:** `HeroScene` is pressed into the hero background in the background's own colour, a shade darker, with a light lower edge. It runs off the edges, moves only in place, and never uses wine or white fills. No faces, nothing falling. It stands still under reduced motion.
- **True or false:** `TrueFalseDeck` is a pile of five cards on the right and an answer sheet on the left. Drag a card left or right, or use the buttons; it flips to say why, and the sheet is shaded and marked. Keep the statements short and the reasons to one or two lines.
- **Study days:** `StudyDays` uses the app's own `calculateStudyTier`, so the tiers on the website always match the real rule.
- **Materials:** `MaterialsShelf` is a labelled example. Say materials appear once checked and published; the app does not send alerts for new ones.
- **Courses:** `CoursePicker` on the home page shows what is inside a course. The Courses page is a catalogue: headline, search and filters in a panel that stays put, and `CourseCards` folders beside it, with no drawings. Lists use `Pager`; two or three choices use `Segments`, not a dropdown.
- **Hero:** one headline colour, `oxblood`, with a `wineMuted` pen line through "wahala". The papers behind the curved edge stay.
- **Inner pages:** share the colours, type, buttons and tone with the home page, not its layout. Each has its own shape, normal spacing (about 48 to 64px above and below) and no tall sections.
- **About:** says what AcadHub is beside `FileSorter`, then splits one panel between four group chat messages and what AcadHub does instead, then shows where we are and what comes next. No invented founders, numbers or dates.
- **Logo:** `BrandLink` goes to the home page; on the home page it scrolls to the top.
- **Pods & Matching:** two doors, one coursemate or a pod of five, open on to the same panel. `MatchUp` shows you and an example coursemate as two halves of a card; each shared course, time or style pulls them closer. `PrivacyCard` shows what a coursemate sees before and after you both accept. Match on what the app really uses: shared courses first, then study style and preferred time. No percentages.
- **How It Works:** `FirstNight` is a line down the page from 9:00 pm to four weeks later, with something to try at each stop. The course picked first carries through. `LifeHappens` shows a quiz being left and resumed. `TierSlider` uses the app's own `calculateStudyTier`. Do not mention an exam mode anywhere: the app has none.
- **Sign up and log in:** every `/auth` page uses `AuthFrame`, the form beside a picture of what is waiting, and the website's type and colours. `SemesterCard` fills in as a new student signs up; `PapersWaiting` greets the ones coming back. Phones get the form alone. The set-up steps at `/onboarding` use the same frame in its `wide` form, with `SetupCard` listing the courses as they are picked.
- **Terms and Privacy:** both use `LegalPage`, a contents panel and one sheet. Every section opens with its point in one sentence. Check a statement against the code before changing it.
- **FAQ:** one page in two columns. `AskThread` is the questions as a chat, by topic. Answers may describe planned features only if they are on the before-launch list in the roadmap. `MessageForm` sends to the real inbox and is the target of `/faq#message`.
- **Pricing:** the price and the receipt share the first screen. `Receipt` prints each plan, `PlusCheck` says whether Free is enough, `PayMonths` compares paying once and auto-renew. Prices and limits come from `ACADHUB_CONFIG`. Student Plus is not on sale yet, so write about it as after the pilot.
- **Course Pod:** `PodTable` seats five coursemates round a table and adds a message for each. It is labelled as an example and uses roles, never made-up names.
- **Testimonials:** real quotes only, in `features/landing/testimonials.ts`. While the list is empty the wall invites students to write the first one.

## Checks before merging UI work

1. No horizontal scroll at 390px and 1440px.
2. Visible focus ring on every control.
3. No sizes below 12px and no spacing outside the scale.
