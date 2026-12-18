/**
 * Reads Uppercut Deluxe product pages and returns their assets and copy as
 * plain data. RUNS IN A BROWSER, on the brand's own site, not in Node:
 *
 *  - The US store answers scripted requests from one IP with a long 429, and
 *    a browser that has loaded the site still gets through.
 *  - Their sections are server-rendered HTML; the browser's DOMParser reads
 *    them without adding an HTML parser to this project.
 *
 * How to run it:
 *   1. Open https://uppercutdeluxe.com (or https://au.uppercutdeluxe.com for
 *      products only the AU store has) and open the devtools console.
 *   2. Paste this whole file, then run:
 *        copy(JSON.stringify(await extractBrandPortfolio(['styling-powder', …])))
 *      The handles to pass are listed in scripts/brand-portfolio/build.ts.
 *   3. Save the clipboard over scripts/brand-portfolio/pages/<store>.json
 *      (us or au) and run `npm run portfolio:build`.
 *
 * It returns what the page holds, unjudged. Choosing what we keep (no
 * shipping policy, which hover image, what a Midi borrows) is the build
 * step's job, in Node, where it is versioned and testable.
 *
 * Reviews and "You may also like" are skipped here: reviews are customers'
 * words, not the brand's, and recommendations point at the brand's catalogue,
 * not ours.
 */

// eslint-disable-next-line no-unused-vars
async function extractBrandPortfolio(handles) {
  const HANDLE_COUNT_MAX = 100
  const REQUEST_GAP_MS = 700
  const BREAKPOINT_QUERY_MOBILE = /max-width/

  if (!Array.isArray(handles)) throw new Error('handles must be an array')
  if (handles.length > HANDLE_COUNT_MAX) throw new Error(`more than ${HANDLE_COUNT_MAX} handles`)

  /** Tags kept in copy. Everything else is unwrapped to its text. */
  const ALLOWED_TAGS = new Set(['P', 'BR', 'STRONG', 'EM', 'UL', 'OL', 'LI', 'H3'])
  const SVG_TAGS = new Set(['svg', 'path', 'g', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon'])
  const SVG_ATTRIBUTES = new Set([
    'viewBox', 'd', 'points', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
    'width', 'height', 'transform', 'fill-rule', 'clip-rule',
  ])

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  /**
   * Their markup uses the storefront's /cdn/shop proxy and protocol-relative
   * URLs with a `width` for the slot. Keep the canonical file URL with its
   * version and without the width: the page that shows it picks the size.
   */
  function canonicalUrl(raw) {
    if (!raw) return null
    const url = new URL(raw, location.origin)
    url.protocol = 'https:'
    url.searchParams.delete('width')
    url.searchParams.delete('height')
    url.searchParams.delete('crop')
    return url.toString()
  }

  function viewportOf(element) {
    if (element.closest('.small--hide')) return 'desktop'
    if (element.closest('.medium-up--hide')) return 'mobile'
    return 'all'
  }

  function imageOf(img) {
    const width = Number(img.getAttribute('width')) || null
    const height = Number(img.getAttribute('height')) || null
    return {
      url: canonicalUrl(img.getAttribute('src') || img.getAttribute('data-src')),
      alt: img.getAttribute('alt') || null,
      width: width === null ? null : Math.round(width),
      height: height === null ? null : Math.round(height),
      viewport: viewportOf(img),
    }
  }

  /** An <img> plus any phone-only variant its <picture> swaps in. */
  function imagesOf(img) {
    const images = [imageOf(img)]
    const picture = img.closest('picture')
    if (picture) {
      for (const source of picture.querySelectorAll('source[media]')) {
        if (!BREAKPOINT_QUERY_MOBILE.test(source.getAttribute('media'))) continue
        const first = (source.getAttribute('srcset') || '').split(',')[0].trim().split(' ')[0]
        if (first) images.push({ ...imageOf(img), url: canonicalUrl(first), viewport: 'mobile' })
      }
    }
    return images
  }

  /** Copy reduced to a few tags with no attributes; links become their text. */
  function cleanHtml(element) {
    if (!element) return null
    const clone = element.cloneNode(true)
    for (const node of [...clone.querySelectorAll('*')].reverse()) {
      if (ALLOWED_TAGS.has(node.tagName)) {
        for (const attribute of [...node.attributes]) node.removeAttribute(attribute.name)
      } else {
        node.replaceWith(...node.childNodes)
      }
    }
    const html = clone.innerHTML
      .replace(/<p>\s*(<br>)?\s*<\/p>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    return html === '' ? null : html
  }

  /** An inline icon reduced to its shapes: no scripts, styles, ids or handlers. */
  function cleanSvg(svg) {
    if (!svg) return null
    const clone = svg.cloneNode(true)
    for (const node of [...clone.querySelectorAll('*')].reverse()) {
      if (!SVG_TAGS.has(node.tagName.toLowerCase())) node.remove()
    }
    for (const node of [clone, ...clone.querySelectorAll('*')]) {
      for (const attribute of [...node.attributes]) {
        if (!SVG_ATTRIBUTES.has(attribute.name)) node.removeAttribute(attribute.name)
      }
    }
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    return clone.outerHTML.replace(/\s+/g, ' ')
  }

  /** The product's gallery from Shopify's own media list, in gallery order. */
  function galleryOf(productJson) {
    return productJson.media.map((media) => {
      if (media.media_type === 'image') {
        return {
          kind: 'image',
          url: canonicalUrl(media.src),
          posterUrl: null,
          alt: media.alt || null,
          width: media.width || null,
          height: media.height || null,
        }
      }
      if (media.media_type === 'video') {
        // The tallest MP4 up to 1080p: plays everywhere without HLS support.
        const mp4s = media.sources
          .filter((source) => source.format === 'mp4' && source.height <= 1080)
          .sort((a, b) => b.height - a.height)
        if (mp4s.length === 0) throw new Error(`video ${media.id} has no MP4 source`)
        return {
          kind: 'video',
          url: canonicalUrl(mp4s[0].url),
          posterUrl: canonicalUrl(media.preview_image.src),
          alt: media.alt || null,
          width: mp4s[0].width,
          height: mp4s[0].height,
        }
      }
      throw new Error(`unhandled media type "${media.media_type}" (id ${media.id})`)
    })
  }

  /**
   * The product's tabs. "Shipping & Returns" is the brand's own store policy
   * (free US shipping over $40), never true of ours, so it is not taken.
   */
  function tabsOf(doc) {
    return [...doc.querySelectorAll('.product-block--tab')]
      .map((block) => ({
        title: block.querySelector('.collapsible-trigger, button, summary')?.textContent.trim()
          ?? block.textContent.trim().split('\n')[0],
        html: cleanHtml(block.querySelector('.collapsible-content__inner')),
      }))
      .filter((tab) => !/shipping/i.test(tab.title))
  }

  function comparisonOf(section) {
    const before = section.querySelector('[data-primary-image] img')
    const after = section.querySelector('[data-secondary-image] img')
    if (!before || !after) throw new Error('comparison without both images')
    return { before: imagesOf(before), after: imagesOf(after) }
  }

  /**
   * Icons repeat across products ("Natural finish" is on several), so each
   * distinct SVG is kept once in `icons` and features point at it by key.
   */
  const icons = {}
  function iconKeyOf(svg) {
    if (svg === null) return null
    const existing = Object.keys(icons).find((key) => icons[key] === svg)
    if (existing !== undefined) return existing
    const key = `icon-${Object.keys(icons).length + 1}`
    icons[key] = svg
    return key
  }

  function featuresOf(section) {
    return [...section.querySelectorAll('.text-with-icons__block')].map((block) => ({
      title: block.querySelector('.text-with-icons__block-title')?.textContent.trim() || null,
      html: cleanHtml(block.querySelector('.text-with-icons__block-text, .rte')),
      iconKey: iconKeyOf(cleanSvg(block.querySelector('.text-with-icons__block-icon svg'))),
      iconImage: block.querySelector('.text-with-icons__block-icon img')
        ? imageOf(block.querySelector('.text-with-icons__block-icon img'))
        : null,
    }))
  }

  function stylesOf(section) {
    return {
      heading: section.querySelector('.section-header h2')?.textContent.trim() || null,
      items: [...section.querySelectorAll('.text-column__grid > div')].map((column) => {
        const img = column.querySelector('img')
        const link = column.querySelector('a[href]')
        return {
          title: column.querySelector('h3')?.textContent.trim() || null,
          html: cleanHtml(column.querySelector('.rte-setting, .rte')),
          images: img ? imagesOf(img) : [],
          linkUrl: link ? new URL(link.getAttribute('href'), location.origin).toString() : null,
        }
      }),
    }
  }

  function explainerOf(section) {
    return {
      title: section.querySelector('h2')?.textContent.trim() || null,
      html: cleanHtml(section.querySelector('.rte')),
    }
  }

  function isSkipped(section) {
    if (/product-recommendations|recently-viewed|collection-return/.test(section.id)) return true
    return section.querySelector('.okeReviews, [data-oke-widget]') !== null
  }

  function sectionsOf(doc) {
    const result = { comparisons: [], features: [], explainers: [], styles: [], unknown: [] }
    for (const section of doc.querySelectorAll('main .shopify-section, main > [id^="shopify-section"]')) {
      if (section.querySelector('.product-section')) continue
      if (isSkipped(section)) continue

      if (section.querySelector('image-compare')) {
        result.comparisons.push(comparisonOf(section))
      } else if (section.querySelector('.text-with-icons')) {
        result.features.push(...featuresOf(section))
      } else if (section.querySelector('.text-column__grid')) {
        result.styles.push(stylesOf(section))
      } else if (section.querySelector('.rte') && section.querySelector('h2') && !section.querySelector('img')) {
        result.explainers.push(explainerOf(section))
      } else {
        // Kept, not dropped: a new kind of section shows up in the build's
        // report instead of vanishing.
        result.unknown.push({
          id: section.id,
          text: section.textContent.replace(/\s+/g, ' ').trim().slice(0, 200),
          images: [...section.querySelectorAll('img')].flatMap(imagesOf),
        })
      }
    }
    return result
  }

  const pages = {}
  for (const handle of handles) {
    const pageUrl = `${location.origin}/products/${handle}`
    const [pageResponse, jsonResponse] = [await fetch(pageUrl), await fetch(`${pageUrl}.js`)]
    if (!pageResponse.ok || !jsonResponse.ok) {
      pages[handle] = { error: `${pageResponse.status}/${jsonResponse.status}` }
      await sleep(REQUEST_GAP_MS)
      continue
    }
    const productJson = await jsonResponse.json()
    const doc = new DOMParser().parseFromString(await pageResponse.text(), 'text/html')

    pages[handle] = {
      handle,
      sourceUrl: pageUrl,
      title: productJson.title,
      shopifyId: productJson.id,
      gallery: galleryOf(productJson),
      tabs: tabsOf(doc),
      ...sectionsOf(doc),
    }
    await sleep(REQUEST_GAP_MS)
  }
  return { origin: location.origin, extractedAt: new Date().toISOString().slice(0, 10), icons, pages }
}
