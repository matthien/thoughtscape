# Design system: matt's thoughtscape

How to build UI for this site. Read this before writing or changing anything visual.
It describes **the current state only**. The history behind each decision (what it
was before, who changed it and why) lives in `CLAUDE.md`.

- **Tokens:** `src/app/globals.css` (`:root`)
- **Figma:** file "Untitled", key `2xk7Ohv28hGKhGmmBXUEp6`. Variables in six collections, plus text styles
- **Export:** `tokens/<collection>.tokens.json`, Figma's DTCG export of those variables

## 1. The feel

A personal object, closer to a workbench than a website. The whole site is a black
cutting mat with a grid, and review cards sit on it like things placed by hand.

- **Dark and quiet.** Greys from near-black to white. Most of the interface sits one
  or two steps off the mat.
- **Chartreuse is rare.** It marks a rating, a selection, a match, focus, or admin
  state, and nothing else (Matt's rule). Never use it for decoration or large areas.
- **Monospace.** Roboto Mono for everything, small sizes, slightly tight tracking.
- **Objects, not chrome.** Posters and covers are square-cornered with real shadows.
  The controls around them are small, flat and low-contrast, so the cards stay the
  focus.
- **Motion commits.** An animation triggers once, plays fully and rests. Never tie
  animation progress to cursor position.

## 2. Rules

1. **Tokens only.** Every colour, padding, margin, gap, font size, line height,
   letter spacing, control height, border width and corner radius comes from a token. No raw hex
   or px for those properties. The exceptions are listed in §10.
2. **Semantic before primitive.** Components use semantic colour tokens
   (`--text-secondary`, `--button-background`), never primitives (`--gray-500`).
3. **No new values without asking.** If nothing on a scale fits, ask Matt. A new
   token goes into Figma first, then is mirrored in `globals.css` with the same name.
   Re-export `tokens/` afterwards.
4. **Never hand-write a vendor prefix.** The build adds them. A property followed by
   its `-webkit-` twin is silently emptied in `next dev` (see `CLAUDE.md`).
5. **SVG colours go through `style`.** SVG presentation attributes don't resolve
   `var()`, so write `style={{ fill: "var(--star-filled)" }}`, not `fill="…"`.

## 3. Colour

### Primitives (Figma: `color-primitive`)

Don't use these in components. They exist for the semantic tokens to point at.

| Token | Value | Figma |
|---|---|---|
| `--gray-100` | `#ffffff` | `gray/gray-100` |
| `--gray-200` | `#a5a5a5` | `gray/gray-200` |
| `--gray-300` | `#737378` | `gray/gray-300` |
| `--gray-400` | `#4a4a4c` | `gray/gray-400` |
| `--gray-500` | `#2b2b2e` | `gray/gray-500` |
| `--gray-600` | `#222224` | `gray/gray-600` |
| `--gray-700` | `#19191b` | `gray/gray-700` (the mat) |
| `--gray-800` | `#0b0b0c` | `gray/gray-800` |
| `--chartreuse` | `#e0ea5e` | `accent/chartreuse` |
| `--red` | `#ff5a52` | `status/red` |

### Semantic (Figma: `color-semantic`)

| Token | Points at | Use for |
|---|---|---|
| `--text-primary` | gray-100 | Titles, body text, button labels, typed input. Default `body` colour |
| `--text-secondary` | gray-200 | Supporting text: director/author line, subtitles, inactive pills, sync summary |
| `--text-tertiary` | gray-300 | The quietest text: captions, empty states, footer hints, ruler numbers |
| `--text-inverse` | gray-700 | Text on light fills (NEW badge, selected pill) |
| `--text-error` | red | Error messages (login "wrong password") |
| `--text-chartreuse` | chartreuse | ADMIN MODE status text |
| `--mat` | gray-700 | The page/mat background |
| `--grid-minor` / `--grid-major` | gray-600 / gray-500 | Mat grid lines (drawn in `src/lib/mat.ts`, which repeats the hex) |
| `--surface-overlay` | gray-500 | Raised panels: search panel, shelf drawer and pill, thumbnail placeholders |
| `--surface-active` | gray-600 | Input wells (search box, login field) and the highlighted search result row |
| `--surface-popover` | gray-500 at 95% | The hover popover beside a card. Near-opaque so it stays readable over poster art |
| `--surface-plate` | gray-800 at 90% | Status plates that must not read as buttons (ADMIN MODE) |
| `--button-background` / `-hovered` | gray-500 / gray-400 | Every button's fill and its hover |
| `--star-filled` / `--star-unfilled` | chartreuse / gray-400 | Rating stars |
| `--star-hovered` | chartreuse at 50% | Hover preview in the star picker |
| `--badge-background` | gray-100 | The NEW badge |
| `--highlight` | chartreuse | Focus ring, the highlighted row's bar, matched letters |
| `--highlight-background` | chartreuse at 22% | Background behind matched letters |
| `--border-light` | gray-500 | Quiet borders (field outline at rest) |
| `--border-strong` | gray-400 | Visible borders and dividers (panel outline, section dividers, focused field, grab bar) |
| `--blur-backdrops` | gray-800 at 70% | Full-screen backdrop behind a modal panel, with `backdrop-filter: blur(3px)` |
| `--icon` / `--icon-hovered` | gray-200 / gray-100 | Icon strokes and fills, brightening on hover |
| `--pill` / `--pill-selected` | gray-600 / chartreuse | Filter pills, unselected and selected |

Figma's "composed" colours (a primitive at an opacity) are written as
`color-mix(in srgb, var(--primitive) N%, transparent)`.

## 4. Spacing (Figma: `spacing`)

Every padding, margin and gap. Named by pixel value. A 4px rhythm with a 2px step for
hairline gaps.

| Token | Value | Typical use |
|---|---|---|
| `--space-2` | 2px | Hairline gaps: star row under a card, line under a result title |
| `--space-4` | 4px | Tight groups: title and subtitle, popover padding |
| `--space-8` | 8px | Default gap between related items; vertical padding in rows and plates |
| `--space-12` | 12px | Gap between groups in a row; field side padding; pill side padding |
| `--space-16` | 16px | Panel side padding; gap between shelf covers |
| `--space-24` | 24px | Gap between major blocks (detail poster and text column) |
| `--button-padding-width` | → space-16 | Side padding of every button. Buttons have no vertical padding (§6) |

Negative margins use `calc(-1 * var(--space-N))`.

## 5. Radius (Figma: `radius`)

| Token | Value | Use for |
|---|---|---|
| `--radius-2` | 2px | Tiny inline marks: key boxes, matched-letter highlight |
| `--radius-4` | 4px | The default: buttons, fields, badge, plates, "clear filters", the shelf pill's top |
| `--radius-8` | 8px | Large panels (the search panel) |
| `--radius-full` | 999px | Fully round: filter pills, the shelf grab bar |

**Posters and book covers are square (0)**, deliberately. They're objects, not UI.

## 6. Size (Figma: `size`)

Anything you click or type into gets its height from a control token, centres its
content, and pads only its sides.

| Token | Value | Use for |
|---|---|---|
| `--control-height-sm` | 24px | Filter pills, "clear filters", the admin hide X |
| `--control-height-md` | 32px | Every button (text and icon), text fields |

`NAV_ROW_H` and `STACK_TEXT_BOTTOM` in `src/lib/detailLayout.ts` assume md. Change
them together.

**Border width** (same collection):

| Token | Value | Use for |
|---|---|---|
| `--border-width-1` | 1px | Every border and divider: fields, panel outline, section dividers, key boxes, the shelf pill's top edge |
| `--border-width-2` | 2px | Emphasis: the focus ring, the highlighted result's left bar |

Whole pixels only; half pixels blur on 1x screens.

## 7. Typography (Figma: `typography` + text styles)

**Roboto Mono**, weights **400 and 600 only**. Four sizes, each with exactly one line
height on the 4px grid. Always set size, line height and tracking together.

| Figma style | CSS (size / line height / tracking) | Weight | Use for |
|---|---|---|---|
| `14/semibold` | `--font-size-14` / `--line-height-20` / `--tracking-tight` | 600 | Titles: site title, detail title |
| `14/regular` | `--font-size-14` / `--line-height-20` / `--tracking-tight` | 400 | Review text, site subtitle, search input and hint, text fields |
| `12/semibold` | `--font-size-12` / `--line-height-16` / `--tracking-tight` | 600 | Emphasis inside body text (the spoiler warning) |
| `12/regular` | `--font-size-12` / `--line-height-16` / `--tracking-tight` | 400 | Body: button labels, director line, popover, NEW badge, result titles |
| `11/semibold` | `--font-size-11` / `--line-height-16` / `--tracking-tight` | 600 | Small emphasis: shelf titles, the status count |
| `11/regular` | `--font-size-11` / `--line-height-16` / `--tracking-tight` | 400 | Small text: shelf labels, status band, empty states |
| `11/caps` | `--font-size-11` / `--line-height-16` / `--tracking-caps` | 400 | Uppercase labels: ADMIN MODE, the login ADMIN label |
| `10/regular` | `--font-size-10` / `--line-height-12` / `--tracking-tight` | 400 | Captions: pill labels, result subtitles, footer hints, shelf review line |
| `10/caps` | `--font-size-10` / `--line-height-12` / `--tracking-caps` | 400 | Uppercase captions: MIN. RATING |

In CSS:

```css
font-size: var(--font-size-12);
line-height: var(--line-height-16);
letter-spacing: var(--tracking-tight);
```

**Tracking:** `--tracking-tight` (−0.02em) on all regular text, `--tracking-caps`
(+0.16em) on uppercase labels. These two are code-only; in Figma, tracking lives on
the text styles.

**Ruler numbers** are the one exception: **Inter** 8px, line height 1, no tracking,
`--text-tertiary` (Figma style `ruler`).

## 8. Recipes

**Button** (reset view, back to canvas, sync now, back to live, login):

```css
display: inline-flex;
align-items: center;
justify-content: center;
height: var(--control-height-md);
padding: 0 var(--button-padding-width);
border: none;
border-radius: var(--radius-4);
background: var(--button-background); /* hover: --button-background-hovered */
color: var(--text-primary);           /* unchanged on hover */
font-size: var(--font-size-12);
line-height: var(--line-height-16);
letter-spacing: var(--tracking-tight);
```

Labels are lowercase ("reset view", "back to canvas"). Bottom-centre buttons share
one horizontal-centre position formula.

**Icon button** (prev/next arrows): the button recipe with an icon instead of a label.
Icon colour `--icon`, brightening to `--icon-hovered`. Disabled: opacity 0.35, no hover.

**Filter pill**: `--control-height-sm`, `padding: 0 var(--space-12)`,
`--radius-full`, `--pill` fill with `--text-secondary` text (`--text-primary` on
hover); selected is `--pill-selected` with `--text-inverse`. Type `10/regular`.
"clear filters" uses the same size and type with `--radius-4`.

**Text field**: `--control-height-md`, `padding: 0 var(--space-12)`, `--surface-active`
fill, a `--border-width-1` `--border-light` border (`--border-strong` on focus), `--radius-4`,
`14/regular` in `--text-primary`, placeholder `--text-secondary`.

**Panel** (the search panel): `--surface-overlay`, `--radius-8`, a `--border-width-1`
`--border-strong` outline, `--border-strong` dividers between sections, 16px side
padding, a deep shadow, over a `--blur-backdrops` backdrop.

**Status plate** (ADMIN MODE): `--surface-plate`, `--radius-4`, `8px 16px` padding
(`--space-*`, not the button token), no border, no shadow, no hover. It's darker than
the mat on purpose so it never reads as a button.

**Hover popover** (title and director beside a card): `--surface-popover`, `--space-4` padding and gap, `12/regular`, title `--text-primary`,
director `--text-secondary`. Near-opaque on purpose: translucency drowned over poster
art.

**Key box** (a key shown inline, like "/" or "esc"): a `--border-width-1` `currentColor` outline,
`--radius-2`, so it follows the text colour around it. It's a label, not a control.

**Card** (a review on the mat): the poster only, no title text. 140×210 (2:3),
square corners, no border, a resting shadow that deepens on hover, and the star
row below in `--star-filled` / `--star-unfilled`. Hover: `translateY(-4px)
scale(1.03)` over 180ms. 5-star movies render 15% larger. Book covers keep their own
aspect ratio at 140px wide and carry a page curl at the bottom-right.

## 9. Elevation, layering, motion

**Shadows** are art, not palette: black at various alphas, written literally. Posters
use `box-shadow` (cheap during zoom); book covers use `drop-shadow` (their curl needs
it).

**Layers** (`z-index`):

| z | What |
|---|---|
| 1 | Inside a card (the admin hide X over the poster) |
| 5 | Ruler |
| 10 | Screen controls: buttons, search hint, ADMIN MODE |
| 20 | Search overlay, detail view, shelf vignette |
| 21 | "back to canvas" (above the detail view) |
| 30 / 40 | Shelf drawer / its pill |
| 50 | Cards in flight (shelf hide animation, drag ghost) |

**Motion:** micro-interactions run 120–220ms with `ease` (120 colour/background,
180 hover lift and button fades, 200–220 opacity fades). Camera moves are longer
and eased in-out: about 700ms to open a detail, 450ms between details, 600ms to
reset the view. `prefers-reduced-motion` drops the camera tweens to a snap plus
crossfade.

**Focus:** every button and link gets a `--border-width-2` `--highlight` outline, offset `--space-2`, on
`:focus-visible`. Don't remove it or restyle it per component.

## 10. Exceptions (raw values on purpose)

- `padding-top: 92px` on the search overlay and `padding-bottom: 144px` in the detail
  view are positions, not spacing.
- The search box's 18px clear × is an icon, sized as one.
- Ruler numbers: Inter 8px (§7).
- Grid line hex values in `src/lib/mat.ts` (an SVG image can't read CSS variables).
- Shadows and the book curl's paper colours (art, §9).
- Layout geometry in `src/lib/detailLayout.ts` (poster 320×480, text column 360,
  card 140×210).

## 11. Keeping Figma and code in sync

| Figma collection | CSS section | Contents |
|---|---|---|
| `color-primitive` | color-primitive | Greys, chartreuse, red |
| `color-semantic` | color-semantic | Everything in §3's second table |
| `spacing` | spacing | `space-*` and `button/button-padding-width` |
| `radius` | radius | `radius-*` |
| `typography` | typography | `font-size/*`, `line-height/*` (tracking is on the text styles) |
| `size` | size | `control/control-height-*`, `border-width/border-width-*` |

To add or change a token: change it in Figma, mirror it in `globals.css` (same name,
same section), re-export `tokens/`, and update the tables here.
