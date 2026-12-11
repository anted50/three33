# Migration plan: hand-written CSS → Tailwind v4 + shadcn/ui

Goal: every component styled with Tailwind utilities and the shadcn
primitives in `src/components/ui`, on the tokens in
[design-system.md](design-system.md), with the UI unchanged apart from the
deliberate snaps that standardising the scales brings (≤2px type and spacing
moves, listed in that doc).

Starting point: 7,313 lines of CSS in `src/styles/{app,admin,booking}.css`,
about 55 TSX files using BEM-ish class names, no Tailwind.

## Phase 0: baseline (done)

Layout fingerprints of 43 page states (22 at 1280×800, 19 at 375×812, plus
the open cart drawer full and empty) are saved in the browser pane's
localStorage. A fingerprint holds every visible element's box, font size,
weight, line height, tracking, colours, borders, radius, padding and shadow,
keyed by tag plus text. Re-running it after a change lists exactly what
moved. It reported zero differences against itself with no code change.

Local test data added for coverage: two booking services, a 10:00–19:00
schedule for 40 days, a booking fee.

## Phase 1: foundation (one agent: the lead)

1. Install `tailwindcss`, `@tailwindcss/vite`, `tw-animate-css`,
   `class-variance-authority`, `clsx`, `tailwind-merge`, `radix-ui`,
   `lucide-react`. Add `tailwindcss()` to `vite.config.ts`.
2. `src/styles/app.css` becomes the Tailwind entry: `@import "tailwindcss"`,
   the `@theme` tokens, the base layer. The three old files move to
   `src/styles/legacy/` wrapped in `@layer legacy`, ordered
   `theme, base, legacy, components, utilities`. So during the migration the
   old rules still draw everything not yet converted, but any utility put on
   an element beats them, whatever their specificity.
3. Fingerprint every page. Fix the base layer until preflight changes
   nothing. Checkpoint: Tailwind on, zero visual change.
4. `components.json`, `cn()` in `src/lib/utils.ts`, and the primitives in
   `src/components/ui`, restyled to the brand (radius, heights, focus ring,
   colours). Checked against the baseline on one call site each.

## Phase 2: conversion (six agents in parallel, disjoint files)

Each agent owns a set of files and converts them completely: every
`className` becomes utilities or a primitive, every `.css` rule those classes
used is reproduced. Agents do not edit the legacy CSS (it is deleted whole in
phase 3), files owned by another agent, or `src/components/ui` and
`app.css` (ask the lead for a token or variant instead).

| Agent | Files | Legacy CSS to reproduce |
|---|---|---|
| A: site shell | `components/layout.tsx`, `logo.tsx`, `hero-photo.tsx`, `search-box.tsx`, `breadcrumbs.tsx`, `scroll-track.tsx`, `phone-copy.tsx`, `routes/__root.tsx`, `routes/index.tsx` | app.css: layout, header, search, hero, hero photo, footer, phone copy, back to top, breadcrumb, scrolltrack, logo |
| B: shop | `components/product-card.tsx`, `product-groups.tsx`, `cart-drawer.tsx`, `routes/products.index.tsx`, `products.$slug.tsx`, `checkout.payment.$orderNo.tsx`, `orders.$orderNo.success.tsx` | app.css: product groups, chips, grid, product, pdp, drawer, suggestions, cart, forms, payment, success |
| C: booking | `routes/booking.route.tsx`, `booking.index.tsx`, `booking.$bookingNo.tsx`, `components/booking/*` | booking.css (all) |
| D: admin shell, orders | `routes/admin.route.tsx`, `admin.index.tsx`, `admin.login.tsx`, `admin.settings.tsx`, `admin.orders.index.tsx`, `admin.orders.$orderNo.tsx`, `components/admin-bits.tsx`, `admin-charts.tsx`, `admin-icons.tsx`, `confirm-dialog.tsx` | admin.css: shell, sidebar, topbar, cards, metric, best selling, tables, order filters, badges, shipping, unlock |
| E: admin catalogue | `routes/admin.products.index.tsx`, `admin.products.new.tsx`, `admin.products.$slug.tsx`, `admin.categories.tsx`, `admin.purchases.tsx`, `components/product-form.tsx`, `image-url-editor.tsx`, `admin-variant-picker.tsx`, `rich-text-editor.tsx` | admin.css: product images, variant rows, picker modal, rich-text editor, categories, purchases |
| F: admin invoices, booking admin | `routes/admin.invoices.index.tsx`, `admin.invoices.new.tsx`, `admin.invoices.$orderNo.tsx`, `admin.services.tsx`, `admin.schedule.tsx`, `admin.bookings.tsx`, `components/admin-booking.tsx`, `admin-booking-settings.tsx`, `admin-numpad.tsx` | admin.css: invoices (`inv`), numpad, booking (`bka`) |

Shared components keep their props: callers in other areas do not change.

### How to convert one element

1. Find every legacy rule that applies to the class, including ones keyed by
   a parent class, a state (`:hover`, `:disabled`, `[data-*]`,
   `:focus-visible`), a breakpoint, or `prefers-reduced-motion`.
2. Write the same declarations as utilities, using the token tables. Map
   `@media (min-width: 900px)` → `lg:`, `(max-width: 699px)` → `max-md:`,
   `[data-tone='x']` → `data-[tone=x]:`, a parent state → `group-*`/`peer-*`,
   `::before` → `before:`.
3. If it is a button, field, badge, card, table, dialog or breadcrumb, use
   the primitive.
4. Move the rule's "why" comment to the element.
5. Remove the old class name. Keep any class JavaScript reads
   (`querySelector`, `closest`, `classList`); grep before removing one.

### Checks, per agent, before reporting done

- `npm run typecheck` passes.
- `grep` finds none of the area's legacy class names left in its files.
- No arbitrary values except CSS variables and grid templates.
- Fingerprint diff of the area's pages, desktop and phone, shows only the
  documented snaps. Report the remaining diffs, each with a reason.

## Phase 3: cleanup and verification (the lead)

1. Delete `src/styles/legacy/` and the route-level `<link>`s for admin and
   booking CSS. Move what utilities cannot say (keyframes, `::selection`,
   `.prose` for rich text) into `app.css`.
2. Full fingerprint sweep of all 43 page states; screenshots of each area
   at both widths; walk the flows that change state: add to cart, open and
   close the drawer, open and confirm a dialog, change booking steps,
   collapse the admin sidebar, open the admin phone menu.
3. `npm run typecheck`, `npm test`, `npm run build`.
4. TigerStyle review of the diff; fix what it finds.

## Out of scope

No behaviour, copy, routing or data changes. No new pages. No dark mode.
