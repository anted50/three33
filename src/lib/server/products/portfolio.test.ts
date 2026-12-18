import { describe, expect, it } from 'vitest'
import { type PortfolioComparisonRow, type PortfolioContentRow, toPortfolio } from './portfolio'

function comparison(
  row: Partial<PortfolioComparisonRow> & Pick<PortfolioComparisonRow, 'beforeUrl' | 'afterUrl'>,
): PortfolioComparisonRow {
  return { alt: null, sortOrder: 0, ...row }
}

function content(row: Partial<PortfolioContentRow> & Pick<PortfolioContentRow, 'kind'>): PortfolioContentRow {
  return {
    locale: 'en',
    title: null,
    bodyHtml: null,
    iconSvg: null,
    imageUrl: null,
    linkUrl: null,
    sortOrder: 0,
    ...row,
  }
}

describe('toPortfolio', () => {
  it('orders before/after comparisons by sortOrder', () => {
    const portfolio = toPortfolio(
      [
        comparison({ beforeUrl: 'https://cdn/b1.jpg', afterUrl: 'https://cdn/a1.jpg', alt: 'Second', sortOrder: 1 }),
        comparison({ beforeUrl: 'https://cdn/b0.jpg', afterUrl: 'https://cdn/a0.jpg', alt: 'First', sortOrder: 0 }),
      ],
      [],
    )
    expect(portfolio.comparisons).toEqual([
      { beforeUrl: 'https://cdn/b0.jpg', afterUrl: 'https://cdn/a0.jpg', alt: 'First' },
      { beforeUrl: 'https://cdn/b1.jpg', afterUrl: 'https://cdn/a1.jpg', alt: 'Second' },
    ])
  })

  it('orders tabs details first, maps style imageUrl, and preserves each block locale', () => {
    const portfolio = toPortfolio(
      [],
      [
        content({ kind: 'description', locale: 'mn', bodyHtml: '<p>Тайлбар</p>' }),
        content({ kind: 'ingredients', locale: 'en', bodyHtml: '<p>AQUA</p>' }),
        content({ kind: 'details', locale: 'mn', bodyHtml: '<p><strong>Барилт</strong>: Хүчтэй</p>' }),
        content({ kind: 'feature', locale: 'mn', title: 'Хүчтэй барилт', bodyHtml: '<p>Өдөржин</p>', iconSvg: '<svg/>' }),
        content({ kind: 'style', locale: 'en', title: 'Loose Pomp', imageUrl: 'https://cdn/pomp.jpg', linkUrl: 'https://brand/pomp' }),
        content({ kind: 'style', locale: 'mn', title: 'No photo', sortOrder: 1 }),
      ],
    )
    expect(portfolio.tabs.map((tab) => [tab.kind, tab.locale])).toEqual([
      ['details', 'mn'],
      ['ingredients', 'en'],
      ['description', 'mn'],
    ])
    expect(portfolio.features).toEqual([
      { locale: 'mn', title: 'Хүчтэй барилт', bodyHtml: '<p>Өдөржин</p>', iconSvg: '<svg/>' },
    ])
    expect(portfolio.styles).toEqual([
      expect.objectContaining({ locale: 'en', title: 'Loose Pomp', image: 'https://cdn/pomp.jpg', linkUrl: 'https://brand/pomp' }),
      expect.objectContaining({ locale: 'mn', title: 'No photo', image: null }),
    ])
  })

  it('sanitises copy and drops line breaks at paragraph edges', () => {
    // Goal: stored HTML is rebuilt by lib/rich-text before it reaches a page.
    const portfolio = toPortfolio(
      [],
      [
        content({
          kind: 'explainer',
          locale: 'en',
          title: 'What is Clay?',
          bodyHtml: '<p><br> Holds firm.<br><br></p><script>alert(1)</script><p onclick="x()">Matte.</p>',
        }),
        content({ kind: 'how_to_use', bodyHtml: '<p><br></p>' }),
      ],
    )
    expect(portfolio.explainers).toEqual([
      { locale: 'en', title: 'What is Clay?', bodyHtml: '<p>Holds firm.</p><p>Matte.</p>' },
    ])
    // A tab left empty after cleaning is not shown as an empty drawer.
    expect(portfolio.tabs).toEqual([])
  })
})
