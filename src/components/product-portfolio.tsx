import { useId, useState } from 'react'
import { cdnImageUrl, cdnSrcSet } from '~/lib/cdn-image'
import type { Portfolio, PortfolioComparison, PortfolioTabKind } from '~/lib/server/products/portfolio'
import { cn } from '~/lib/utils'

/**
 * Product-page portfolio sections, drawn from product_comparisons and
 * product_content: before/after sliders, feature icons, explainers,
 * "Styled using" cards, and product tabs.
 *
 * Each copy block carries its own locale (`en` or `mn`) so screen readers use
 * the matching language rules for English and Mongolian blocks alike.
 */

/** A section head, as big as "Recommended" with its short red rule. */
export const sectionTitleClass =
  "text-4xl tracking-tight after:mt-3 after:block after:h-0.75 after:w-10 after:bg-brand after:content-[''] lg:text-6xl lg:after:mt-4 lg:after:w-12"

const sectionClass = 'border-t border-border py-10 lg:py-16'

/**
 * Copy blocks are bare rich-text tags (p, br, strong, em, lists): styled
 * through child selectors since the stored HTML carries no classes.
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
            {portfolio.comparisons.map((pair, index) => (
              <BeforeAfter key={`${pair.beforeUrl}-${pair.afterUrl}-${index}`} comparison={pair} />
            ))}
          </div>
        </section>
      )}

      {portfolio.features.length > 0 && <Features features={portfolio.features} />}

      {portfolio.explainers.map((explainer, index) => (
        <section
          key={`${explainer.title ?? explainer.bodyHtml}-${index}`}
          className={sectionClass}
          lang={explainer.locale}
        >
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
function BeforeAfter({ comparison }: { comparison: PortfolioComparison }) {
  const [splitPercent, setSplitPercent] = useState(50)
  const sizes = '(min-width: 1280px) 1200px, 100vw'
  const widths = [800, 1600, 2000] as const

  return (
    <div className="relative overflow-hidden rounded-lg bg-surface select-none has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-3 has-[input:focus-visible]:outline-ink">
      {/* The after photo sits in the flow and sets the slider's height, so a
          pair of any shape shows whole instead of cropped to a fixed ratio. */}
      <img
        src={cdnImageUrl(comparison.afterUrl, 1600)}
        srcSet={cdnSrcSet(comparison.afterUrl, widths)}
        sizes={sizes}
        alt={comparison.alt ?? 'Дараа'}
        loading="lazy"
        className="block h-auto w-full"
      />
      <img
        src={cdnImageUrl(comparison.beforeUrl, 1600)}
        srcSet={cdnSrcSet(comparison.beforeUrl, widths)}
        sizes={sizes}
        alt={comparison.alt ?? 'Өмнө'}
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
export function FeatureIcon({ svg, className }: { svg: string; className?: string }) {
  const url = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`
  return (
    <span
      aria-hidden
      className={cn(
        'mb-4 block size-12 bg-ink [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
        className,
      )}
      style={{ maskImage: url, WebkitMaskImage: url }}
    />
  )
}

function Features({ features }: { features: Portfolio['features'] }) {
  return (
    <section className={sectionClass} aria-label="Онцлог">
      <ul className="grid grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-4 lg:gap-x-10">
        {features.map((feature, index) => (
          <li key={`${feature.title ?? feature.bodyHtml}-${index}`} lang={feature.locale}>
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
        {styles.map((style, index) => (
          <li key={`${style.title ?? style.bodyHtml}-${index}`} lang={style.locale}>
            {style.image && (
              <img
                src={cdnImageUrl(style.image, 720)}
                srcSet={cdnSrcSet(style.image, [480, 720, 1080])}
                sizes="(min-width: 640px) 33vw, 100vw"
                alt={style.title ?? ''}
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
                <span className="sr-only">(Шинэ цонхонд нээгдэнэ)</span>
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
 * Product tabs under the buy button. Closed to start: the buy box stays short,
 * and the reader opens what they came for. <details> needs no script and works
 * before hydration.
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
          <div
            lang={tab.locale}
            className={cn(copyClass, 'pb-5 text-sm leading-relaxed')}
            dangerouslySetInnerHTML={{ __html: tab.bodyHtml }}
          />
        </details>
      ))}
    </div>
  )
}
