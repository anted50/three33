# Design system

Tailwind CSS v4 is the only way to style the app. shadcn/ui supplies the
primitives (`src/components/ui/*`), restyled to this brand. The look is the
one the hand-written CSS had: mono type, near-square corners, thin zinc
borders, black actions, red for state. This page is the reference. The
tokens themselves live in `src/styles/app.css` (`@theme`).

## Rules

1. **Utilities in JSX, tokens only.** Every size, colour, radius, line-height
   and letter-spacing comes from a token below. No arbitrary values
   (`text-[13px]`, `p-[9px]`, `bg-[#eee]`). Two exceptions: CSS variables
   (`px-(--gutter)`, `h-(--header-bar)`) and grid templates
   (`grid-cols-[auto_minmax(0,1fr)]`), which have no sensible token.
2. **A primitive before a utility pile.** If `src/components/ui` has it
   (Button, Input, Badge, Card, Table, Dialog…), use it. Pass `className` to
   adjust layout (width, margin), not to restyle it. A new look is a new
   variant in the primitive, not a one-off override.
3. **Long or repeated class lists get a name.** A `cva()` for variants, or a
   `const` string next to the component. Merge with `cn()` from `~/lib/utils`.
4. **CSS files are for what utilities cannot say**: `@theme` tokens, the base
   layer, keyframes, `::selection`, and the styles for rich-text HTML we do
   not render ourselves (`.rich-text`, the product description HTML). Nothing else.
5. **Comments that explain a design decision stay**, next to the element they
   explain, as `{/* … */}` in JSX or above the class constant.
6. **Nothing scrolls sideways unless it is meant to.** A page, card or dialog
   scrolls down only; the deliberate sideways scrollers are the orders status
   tabs and the schedule's week grid. So that one wide child cannot widen
   its whole column:
   - grid tracks that hold content are `minmax(0,…)`: `grid-cols-2`,
     `grid-cols-[auto_minmax(0,1fr)]`, never a bare `1fr`, which cannot
     shrink below its widest child (a date input, a long word);
   - flex and grid children that hold a control get `min-w-0` (`Field`
     has it);
   - a table picks a phone layout: `fit` (drop `wide` columns), `stackBelow`
     (a table of inputs becomes one small form per row), or the default
     sideways scroller only for a read-only table that cannot lose columns.

## Tokens

### Colour

Semantic names only — Tailwind's own OKLCH palette is switched off, and
shadcn's semantic aliases (`background`, `foreground`, `card`, `primary`,
`destructive`, `input`, `ring`) point at the canonical tokens via `var()`.

| Token | Value | Use |
|---|---|---|
| `ink` (`foreground`, `primary`, `card-foreground`) | #121212 | text, primary buttons |
| `ink-hover` | #2f2f33 | primary button hover |
| `ink-soft` | #3f3f46 | secondary text |
| `ink-surface` / `ink-line` | #18181b / #27272a | dark-band surfaces, dividers, rich-text body |
| `muted-foreground` | #71717a | captions, labels |
| `faint` | #a1a1aa | placeholder, disabled text |
| `line-strong` | #d4d4d8 | disabled fill, strong rules |
| `border` (`input`) | #e4e4e7 | every hairline |
| `line-soft` | #f0f0f1 | table row dividers |
| `surface` | #f4f4f5 | tiles, hover fills |
| `surface-2` | #fafafa | row hover, subtle panels |
| `background` (`white`, `card`, `primary-foreground`) | #ffffff | page |
| `brand` (`ring`) | #d81f26 | live state, focus ring |
| `brand-dark` / `brand-tint` / `brand-line` / `brand-light` / `brand-on-dark` | #b3161c / #fdf2f2 / #f6c6c8 / #f04148 / #f87171 | |
| `danger` (`destructive`) / `danger-dark` / `danger-tint` / `danger-line` | #b91c1c / #991b1b / #fef2f2 / #fecaca | errors, destructive |
| `ok` / `ok-dark` / `ok-tint` / `ok-line` / `ok-line-strong` | #15803d / #166534 / #f0fdf4 / #bbf7d0 / #86efac | success, open schedule windows |
| `ok-on-dark` / `ok-line-on-dark` | #4ade80 / #22c55e | success accents on dark bands |
| `warn` / `warn-strong` / `warn-tint` / `warn-line` | #92400e / #b45309 / #fffbeb / #fde68a | waiting |
| `info` / `info-tint` / `info-line` | #1d4ed8 / #eff6ff / #bfdbfe | delivered |
| `night` | #080809 | photo bands and scrims, with `/NN` alpha |
| `white`, `black`, `transparent`, `current` | | |

Alpha: `bg-white/92`, `bg-night/45`, `bg-ink/5`. Snap one-off greys to the
nearest token: #fcfcfc → `surface-2`; #f0f0f2, #eeeeeb, #ececee → `line-soft`;
#c4c4c8 → `line-strong`; #b4b4bb, #8a8a90 → `faint`; #767674, #6b6b69 →
`muted-foreground`; #262626 → `ink-line`; #0a0a0a → `ink`; #f5c2c4 →
`brand-line`; rgba(15,15,16,a) and rgba(0,0,0,a) → `night/a` or `black/a`;
rgba(18,18,18,a) → `ink/a`.

### Type

One family, Noto Sans Mono (`font-sans` and `font-mono` are the same stack).
Two exceptions: `font-system`, the cart count's digits, and `font-display`,
Oswald (tall condensed caps), for Latin display type only: the holiday
banner's headline. Not for Mongolian, whose Ү and Ө read badly in it. Oswald
is self-hosted through `@fontsource-variable/oswald`; a subset is downloaded
only when text in it is drawn.
Weights: `font-normal` 400, `font-medium` 500, `font-semibold` 600,
`font-bold` 700, `font-extrabold` 800.

The size scale replaces Tailwind's (the names are the same but the values are
ours, so `text-sm` is 13px here, not 14px). Sizes carry no line-height of
their own; they inherit it, as the old CSS did. Set `leading-*` where the old
rule did.

| Class | px | Old sizes it absorbs |
|---|---|---|
| `text-3xs` | 10 | 8, 9, 9.5, 10 |
| `text-2xs` | 11 | 10.5, 11 |
| `text-xs` | 12 | 11.5, 12 |
| `text-sm` | 13 | 12.5, 13 |
| `text-base` | 14 | 14 (body) |
| `text-md` | 15 | 15 |
| `text-lg` | 16 | 16 (all form fields: below 16px iOS zooms on focus) |
| `text-xl` | 18 | 17, 18 |
| `text-2xl` | 20 | 19, 20 |
| `text-3xl` | 22 | 22 |
| `text-4xl` | 24 | 24 |
| `text-5xl` | 28 | 26, 27, 28 |
| `text-6xl` | 32 | 30, 32 |
| `text-7xl` | 40 | 40 |
| `text-8xl` | 48 | 44, 52 |
| `text-9xl` | 64 | 64 |
| `text-10xl` | 96 | display only (the holiday banner) |

Half pixels round up (10.5 → 11, 11.5 → 12, 12.5 → 13); 17 → 18, 19 → 20.

| Line height | Value | Absorbs |
|---|---|---|
| `leading-none` | 1 | 1, 1.05 |
| `leading-tighter` | 1.1 | 1.1, 1.15 |
| `leading-tight` | 1.2 | 1.2, 1.25 (headings) |
| `leading-snug` | 1.35 | 1.3, 1.35, 1.4 |
| `leading-cozy` | 1.45 | 1.45 (booking body) |
| `leading-normal` | 1.5 | 1.5 |
| `leading-relaxed` | 1.55 | 1.55 (site body), 1.6 |
| `leading-loose` | 1.7 | 1.7, 1.8 |
| `leading-5` | 20px | 20px |

| Tracking | Value | Absorbs |
|---|---|---|
| `tracking-tighter` | -0.02em | |
| `tracking-tight` | -0.01em | headings |
| `tracking-normal` | 0 | |
| `tracking-wide` | 0.02em | 0.02, 0.03 |
| `tracking-wider` | 0.05em | 0.04, 0.05, 0.06 |
| `tracking-widest` | 0.08em | 0.08 |
| `tracking-caps` | 0.12em | 0.1, 0.12, 0.14 (uppercase labels) |
| `tracking-caps-wide` | 0.16em | 0.16 |

### Spacing

Tailwind's 4px unit with half steps, so everything is on a 2px grid:
`0.5`=2 `1`=4 `1.5`=6 `2`=8 `2.5`=10 `3`=12 `3.5`=14 `4`=16 `4.5`=18 `5`=20
`5.5`=22 `6`=24 `7`=28 `8`=32 `9`=36 `10`=40 `11`=44 `12`=48 `13`=52
`14`=56 `16`=64 `18`=72 `20`=80 `22`=88 `24`=96.

Odd pixel values round to the even neighbour that keeps the element's total
height closest to before; when that is a tie, round down (9 → 8, 11 → 10,
13 → 12, 15 → 14). Heights and widths that are not padding (a 57px bar, a
189px image) keep their value as a multiple of 0.25: `h-14.25`.

Layout variables stay variables, because they change per breakpoint and per
area:

| Variable | Value | Use |
|---|---|---|
| `--gutter` | 24px, 12px below `sm` (admin: 12px below `lg`) | `px-(--gutter)`: every edge content meets |
| `--header-bar` | 56px, 68px from `lg` | site header and cart drawer head |
| `--safe-bottom` | `env(safe-area-inset-bottom)` | sticky bars |
| `--adm-bar` | 57px | admin top bar |
| `--bk-dock` | 150px | booking phone dock |
| `max-w-page` | 1200px | `.wrap` (`WRAP` in `layout.tsx`) |
| `max-w-copy` | 46ch | hero tagline & footer paragraphs |

### Radius, shadow, motion, layers

`rounded-md` is 2px (controls, badges, chips), `rounded-lg` 3px (cards,
dialogs), `rounded-xl` 4px (logos, photos), plus `rounded-none` and
`rounded-full`. Custom `@utility` backgrounds in `app.css`: `bg-scrim-side`
(hero four-stop scrim) and `bg-hour-grid` (schedule 48px hourly hairlines).
Shadows: `shadow-card` and `shadow-card-hover` (product tiles), `shadow-panel`
(dropdowns), `shadow-pop` (0 6px 20px black/18) and `ring-1 ring-inset
ring-brand` for the selected-tile edge. Transitions default to `ease` and
150ms. Z-index: `z-10` booking phone dock, `z-15` buybar & search panel,
`z-20` site header, `z-40/41` back-to-top & admin sidebar/menu, `z-45` cart
drawer and site menu (`Sheet`), `z-50` dialogs (`Dialog`/`AlertDialog`).

### Breakpoints

The old media queries, kept exactly (Tailwind's defaults are switched off):
`2xs` 420, `xs` 480, `sm` 640, `md` 700, `lg` 900, `xl` 1000, `2xl` 1100,
`3xl` 1200. The link page's `split:` is `lg` or a landscape screen from 640px
(a phone held sideways). `max-sm:` is "below 640", and so on. `hover:` already applies
only on devices that can hover. `motion-reduce:` replaces the
`prefers-reduced-motion` blocks.

## Components (`src/components/ui`)

| Component | Replaces | Notes |
|---|---|---|
| `Button` | `.btn`, `.btn--ghost`, `.btn--danger`, `.btn--sm`, `.bk-bar` | variants `default` (ink), `outline` (ghost), `outline-destructive`, `destructive`, `brand` (red), `light`, `dark` (white frame and type on a dark band: the link page's rows), `link`; sizes `default` (48px, full width), `sm` (36px, auto), `bar` (52px, square, uppercase; 46px inside `data-density="compact"`), `tile` (64px row, left-aligned: the link page), `icon`. `asChild` for links. |
| `Input`, `Textarea` | `.field input/textarea` | variants `default` (rounded, brand focus ring), `sharp` (booking square frame, ink focus border, `aria-invalid` brand border); `inputSize`: `default` (48px), `md` (46px), `sm` (36px), `xs` (32px) — leaving native HTML `size` intact. |
| `NativeSelect` | `.field select` | native `<select>`: keeps the phone picker. |
| `Field`, `FieldLabel`, `FieldDescription`, `FieldError` | `.field`, `.field > span`, `.field small` | `Field` is the `<label>`: caption, control, hint, inline error. |
| `Badge` | `.badge2[data-tone]` | `tone`: `neutral`, `warn` (amber), `brand` (red), `ok` (green), `info` (blue), `muted` (grey), `danger` (destructive red). |
| `Card*` | `.adm__card`, `.adm__cardhead` | `Card`, `CardHeader`, `CardTitle`, `CardContent`. |
| `Table*` | `.adm__table` | phone scroller by default; `fit` keeps a real table, `wide` on a head/cell drops it below `md`; `stackBelow="md"\|"2xl"` turns a table of inputs into one form per row, captioned by each cell's `label`, `full` cells across the row. |
| `Dialog*` | `.modal*` | Radix: focus trap, Esc, scroll lock. |
| `AlertDialog*` | `ConfirmDialog` | uses `AlertDialogCancel`/`AlertDialogAction` so initial focus lands on Cancel. |
| `Sheet*` | `.drawer` (cart) | slides from the right (`z-45`, `bg-night/45` scrim); `side="left"` for the site menu (`nav-drawer.tsx`). `SheetTrigger` for a button that opens it. |
| `Breadcrumb*` | `.breadcrumb` | |
| `Alert` | `.error` | variants `destructive`, `brand`, `brand-sharp`, `neutral`. |
| `Spinner` | `.spinner` | |

Native `<input type="checkbox|radio">` stay native (browser default), so uncontrolled forms keep posting them. Domain widgets
(calendar, time grid, numpad, charts, search box, admin sidebar) are ours,
written with utilities; they are not swapped for shadcn equivalents, because
those would change how they behave.
