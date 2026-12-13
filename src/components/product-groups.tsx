import { useEffect, useRef, useState } from 'react'
import { ProductCard, ProductGrid } from './product-card'
import { cn } from '~/lib/utils'
import type { ProductGroup } from '~/lib/server/products/queries'

/** About how long a smooth scrollIntoView takes to land. */
const SCROLL_SETTLE_MS = 600

/**
 * The default /products view: a left rail of categories, all of them
 * rendered on the right in one long scroll — tapping a category smooth-
 * scrolls to its section instead of reloading a filtered page. Matches the
 * left-nav menu pattern (rail on the left, grouped sections on the right,
 * the rail tracking scroll position) rather than the tab-filtered grid this
 * page used before.
 */
export function ProductGroups({ groups }: { groups: ProductGroup[] }) {
  const [active, setActive] = useState(groups[0]?.slug ?? '')
  const [headerHeight, setHeaderHeight] = useState(96)
  const sectionRefs = useRef(new Map<string, HTMLElement>())
  const clickScrolling = useRef(false)
  // Explicit `undefined` argument: React 19's types dropped the no-argument
  // useRef overload.
  const scrollSettleTimer = useRef<number | undefined>(undefined)

  // The sticky site header's height varies by breakpoint and by whether the
  // search panel is open, so it's measured rather than hardcoded — both the
  // rail's sticky offset and each section's scroll-margin depend on it.
  useEffect(() => {
    const header = document.querySelector('[data-site-header]')
    if (!header) return

    const update = () => setHeaderHeight(header.getBoundingClientRect().height)
    update()

    const observer = new ResizeObserver(update)
    observer.observe(header)
    return () => observer.disconnect()
  }, [])

  useEffect(() => () => window.clearTimeout(scrollSettleTimer.current), [])

  useEffect(() => {
    if (groups.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        // Ignore scroll-spy while a click-triggered scroll is still landing —
        // otherwise the rail flickers through every section it passes.
        if (clickScrolling.current) return

        const visible = entries.filter((e) => e.isIntersecting)
        if (visible.length === 0) return

        const topmost = visible.reduce((a, b) =>
          a.boundingClientRect.top < b.boundingClientRect.top ? a : b,
        )
        const slug = topmost.target.getAttribute('data-group-slug')
        if (slug) setActive(slug)
      },
      {
        // A thin band just under the sticky header — a section "arrives"
        // when its heading crosses that line, not whenever any sliver of it
        // is on screen.
        rootMargin: `-${headerHeight + 1}px 0px -70% 0px`,
        threshold: 0,
      },
    )

    for (const el of sectionRefs.current.values()) observer.observe(el)
    return () => observer.disconnect()
  }, [groups, headerHeight])

  function scrollToGroup(slug: string) {
    const el = sectionRefs.current.get(slug)
    if (!el) return

    setActive(slug)
    clickScrolling.current = true
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })

    // scrollend isn't available everywhere yet; a timeout matched to the
    // smooth-scroll duration re-enables scroll-spy once the scroll settles.
    window.clearTimeout(scrollSettleTimer.current)
    scrollSettleTimer.current = window.setTimeout(() => {
      clickScrolling.current = false
    }, SCROLL_SETTLE_MS)
  }

  return (
    <div className="flex items-start gap-1 pb-10">
      {/*
        No rule above the first row: once the rail sticks under the header, a
        top rule doubles the header's own bottom rule. Each row draws only the
        one under itself. Wider once there is room, so the spaced-out names
        wrap less; narrower on a phone, so the product rows get the width.
      */}
      <nav
        className="sticky flex flex-none basis-23 flex-col overflow-x-hidden overflow-y-auto [scrollbar-width:none] sm:basis-30 lg:basis-42 [&::-webkit-scrollbar]:hidden"
        style={{ top: headerHeight, maxHeight: `calc(100vh - ${headerHeight}px)` }}
        aria-label="Ангилал"
      >
        {groups.map((group) => (
          <button
            key={group.slug}
            type="button"
            className={cn(railItem, group.slug === active ? railItemActive : railItemIdle)}
            data-active={group.slug === active}
            onClick={() => scrollToGroup(group.slug)}
          >
            {group.nameEn.toUpperCase()}
          </button>
        ))}
      </nav>

      <div className="min-w-0 flex-1 pl-3 sm:pl-4 lg:pl-9">
        {groups.map((group) => (
          <section
            key={group.slug}
            ref={(el) => {
              if (el) sectionRefs.current.set(group.slug, el)
              else sectionRefs.current.delete(group.slug)
            }}
            data-group-slug={group.slug}
            style={{ scrollMarginTop: headerHeight + 12 }}
            // The first section starts flush with the rail, so the first
            // title's capitals line up with the top of the rail's highlighted
            // item. Each category after the first opens on a hairline with
            // room either side, so it is clear where one category's products
            // end and the next begin.
            className="not-first:mt-10 not-first:border-t not-first:border-border not-first:pt-8 lg:not-first:mt-14 lg:not-first:pt-10"
          >
            {/* Big enough to read as a heading over the grid, not as a card label. */}
            <h2 className="mb-5 text-3xl tracking-tight lg:mb-6 lg:text-5xl">{group.nameMn}</h2>
            {/* Below the grid's own 640px breakpoint the rail already eats
                into the width, so: one row per product, photo on the left. */}
            <ProductGrid className="max-sm:grid-cols-1 max-sm:gap-2.5">
              {group.products.map((product) => (
                <ProductCard key={product.slug} product={product} rowOnPhone />
              ))}
            </ProductGrid>
          </section>
        ))}
      </div>
    </div>
  )
}

/*
 * No panel behind the list: plain rows on the page, split by hairlines, in
 * spaced capitals like a printed index. The current category fills red with
 * white text, the header's "Цаг захиалах" button, so the one red block on the
 * page is always "you are here". The focus ring goes inside, because the
 * rail's own overflow would clip it.
 */
const railItem =
  'rounded-none border-0 border-b border-border px-2.5 py-3.5 text-left text-xs leading-snug font-medium tracking-widest transition-colors focus-visible:-outline-offset-3 max-sm:px-2 max-sm:py-2.5 max-sm:text-3xs max-sm:tracking-wider'
const railItemIdle = 'bg-transparent text-ink-soft hover:bg-surface hover:text-ink'
const railItemActive =
  'border-b-brand bg-brand font-semibold text-white focus-visible:outline-white'
