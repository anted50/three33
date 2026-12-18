import { useId, useState } from 'react'
import { cdnImageUrl, cdnSrcSet } from '~/lib/cdn-image'
import type { Portfolio, PortfolioImage, PortfolioTabKind } from '~/lib/server/products/portfolio'
import { cn } from '~/lib/utils'

/**
 * The brand's own product-page sections, drawn from the portfolio rows
 * (see scripts/brand-portfolio): before/after, feature icons, the "What is
 * …?" explainer, "Styled using" cards, and the product tabs.
 *
 * The brand's copy is English and stays so until a translation is imported,
 * so each block of it says `lang="en"`: a screen reader then reads it with
 * English rules instead of Mongolian ones.
 */

/** A section head, as big as "Recommended" with its short red rule. */
export const sectionTitleClass =
  "text-4xl tracking-tight after:mt-3 after:block after:h-0.75 after:w-10 after:bg-brand after:content-[''] lg:text-6xl lg:after:mt-4 lg:after:w-12"

const sectionClass = 'border-t border-border py-10 lg:py-16'

/**
 * Brand copy is a few bare tags (p, br, strong, em, lists): styled through
 * child selectors, since the markup is not ours to put classes on.
 */
const copyClass =
  'text-ink-soft [&_li]:mb-1 [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-3 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-5'

export function PortfolioSections({ portfolio, name }: { portfolio: Portfolio; name: string }) {
  return (
    <>
      {portfolio.comparisons.length > 0 && (
        <section className={sectionClass} aria-labelledby="before-after-title">
          <h2 id="before-after-title" className={cn(sectionTitleClass, 'mb-6 lg:mb-9')}>
            Before &amp; After
          </h2>
          <div className="grid gap-6">
            {portfolio.comparisons.map((pair) => (
              <BeforeAfter key={pair.before.url} before={pair.before} after={pair.after} />
            ))}
          </div>
        </section>
      )}

      {portfolio.features.length > 0 && <Features features={portfolio.features} />}

      {portfolio.explainers.map((explainer) => (
        <section key={explainer.title ?? explainer.bodyHtml} className={sectionClass} lang="en">
          {explainer.title && <h2 className={cn(sectionTitleClass, 'mb-6 lg:mb-9')}>{explainer.title}</h2>}
          <div
            className={cn(copyClass, 'max-w-3xl text-md leading-loose lg:text-lg')}
            dangerouslySetInnerHTML={{ __html: explainer.bodyHtml }}
          />
        </section>
      ))}

      {portfolio.styles.length > 0 && <Styles styles={portfolio.styles} name={name} />}
    </>
  )
}

/**
 * Drag, tap or arrow-key the divider to wipe between the two photos.
 *
 * A transparent range input covers the photo and does all the work: it
 * handles the pointer, touch and keyboard, and is announced as a slider.
 * `touch-action: pan-y` lets a vertical swipe still scroll the page on a
 * phone, while a sideways one moves the divider.
 */
function BeforeAfter({ before, after }: { before: PortfolioImage; after: PortfolioImage }) {
  const [splitPercent, setSplitPercent] = useState(50)
  const aspectRatio = after.width && after.height ? `${after.width} / ${after.height}` : '2 / 1'
  const sizes = '(min-width: 1280px) 1200px, 100vw'
  const widths = [800, 1600, 2000] as const

  return (
    <div
      className="relative overflow-hidden rounded-lg bg-surface select-none has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-3 has-[input:focus-visible]:outline-ink"
      style={{ aspectRatio }}
    >
      <img
        src={cdnImageUrl(after.url, 1600)}
        srcSet={cdnSrcSet(after.url, widths)}
        sizes={sizes}
        alt={after.alt ?? 'Дараа'}
        loading="lazy"
        className="absolute inset-0 size-full object-cover"
      />
      <img
        src={cdnImageUrl(before.url, 1600)}
        srcSet={cdnSrcSet(before.url, widths)}
        sizes={sizes}
        alt={before.alt ?? 'Өмнө'}
        loading="lazy"
        className="absolute inset-0 size-full object-cover"
        style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
      />

      <span className="absolute top-3 left-3 rounded-full bg-ink/75 px-3 py-1 text-xs font-semibold tracking-wider text-white uppercase">
        Өмнө
      </span>
      <span className="absolute top-3 right-3 rounded-full bg-ink/75 px-3 py-1 text-xs font-semibold tracking-wider text-white uppercase">
        Дараа
      </span>

      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_6px_rgb(0_0_0/0.35)]"
        style={{ left: `${splitPercent}%` }}
      >
        <span className="absolute top-1/2 left-1/2 grid size-10 -translate-1/2 place-items-center rounded-full bg-white text-ink shadow-card">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 7-5 5 5 5M15 7l5 5-5 5" />
          </svg>
        </span>
      </div>

      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={splitPercent}
        onChange={(event) => setSplitPercent(Number(event.currentTarget.value))}
        aria-label="Өмнө ба дараах зургийг харьцуулах"
        aria-valuetext={`Өмнө ${splitPercent}%`}
        className="absolute inset-0 size-full cursor-ew-resize touch-pan-y opacity-0"
      />
    </div>
  )
}

/**
 * The icon is drawn as a CSS mask over the ink colour. That keeps it in our
 * palette, and as a mask image the SVG cannot run anything, whatever is in it.
 */
function FeatureIcon({ svg }: { svg: string }) {
  const url = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`
  return (
    <span
      aria-hidden
      className="mb-4 block size-12 bg-ink [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]"
      style={{ maskImage: url, WebkitMaskImage: url }}
    />
  )
}

function Features({ features }: { features: Portfolio['features'] }) {
  return (
    <section className={sectionClass} aria-label="Онцлог" lang="en">
      <ul className="grid grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-4 lg:gap-x-10">
        {features.map((feature) => (
          <li key={feature.title ?? feature.bodyHtml}>
            {feature.iconSvg && <FeatureIcon svg={feature.iconSvg} />}
            {feature.title && <h3 className="mb-2 text-lg font-semibold">{feature.title}</h3>}
            <div className={cn(copyClass, 'text-sm leading-relaxed')} dangerouslySetInnerHTML={{ __html: feature.bodyHtml }} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Styles({ styles, name }: { styles: Portfolio['styles']; name: string }) {
  return (
    <section className={sectionClass} aria-labelledby="styles-title">
      <h2 id="styles-title" className={cn(sectionTitleClass, 'mb-6 lg:mb-9')}>
        Styled using {name}
      </h2>
      <ul className="grid gap-x-5 gap-y-9 sm:grid-cols-3 lg:gap-x-8">
        {styles.map((style) => (
          <li key={style.title ?? style.bodyHtml} lang="en">
            {style.image && (
              <img
                src={cdnImageUrl(style.image.url, 720)}
                srcSet={cdnSrcSet(style.image.url, [480, 720, 1080])}
                sizes="(min-width: 640px) 33vw, 100vw"
                alt={style.image.alt ?? style.title ?? ''}
                width={style.image.width ?? undefined}
                height={style.image.height ?? undefined}
                loading="lazy"
                className="mb-4 aspect-square w-full rounded-lg bg-surface object-cover"
              />
            )}
            {style.title && <h3 className="mb-2 text-xl font-semibold">{style.title}</h3>}
            <div className={cn(copyClass, 'text-sm leading-relaxed')} dangerouslySetInnerHTML={{ __html: style.bodyHtml }} />
            {style.linkUrl && (
              <a
                href={style.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand underline-offset-4 hover:underline"
              >
                Засах заавар <span aria-hidden>↗</span>
                <span className="sr-only">(Uppercut Deluxe сайт, шинэ цонхонд)</span>
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

const TAB_LABELS: Record<PortfolioTabKind, string> = {
  details: 'Дэлгэрэнгүй',
  how_to_use: 'Хэрэглэх заавар',
  ingredients: 'Найрлага',
  description: 'Брэндийн тайлбар',
}

/**
 * The brand's product tabs, under the buy button where the brand puts them.
 * Closed to start: the buy box stays short, and the reader opens what they
 * came for. <details> needs no script and works before hydration.
 */
export function PortfolioTabs({ tabs }: { tabs: Portfolio['tabs'] }) {
  const id = useId()
  if (tabs.length === 0) return null
  return (
    <div className="mt-8 border-b border-border">
      {tabs.map((tab, index) => (
        <details key={`${id}-${tab.kind}-${index}`} className="group border-t border-border">
          <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold [&::-webkit-details-marker]:hidden">
            {TAB_LABELS[tab.kind]}
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="size-4 flex-none transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </summary>
          <div lang="en" className={cn(copyClass, 'pb-5 text-sm leading-relaxed')} dangerouslySetInnerHTML={{ __html: tab.bodyHtml }} />
        </details>
      ))}
    </div>
  )
}
