import { describe, expect, it } from 'vitest'
import { type PortfolioContentRow, type PortfolioMediaRow, toPortfolio } from './portfolio'

function media(row: Partial<PortfolioMediaRow> & Pick<PortfolioMediaRow, 'id' | 'role' | 'url'>): PortfolioMediaRow {
  return { kind: 'image', posterUrl: null, alt: null, width: null, height: null, viewport: 'all', sortOrder: 0, ...row }
}

function content(row: Partial<PortfolioContentRow> & Pick<PortfolioContentRow, 'kind'>): PortfolioContentRow {
  return { title: null, bodyHtml: null, iconSvg: null, mediaId: null, linkUrl: null, sortOrder: 0, ...row }
}

describe('toPortfolio', () => {
  it('folds a video and its phone still into one gallery item, in gallery order', () => {
    // Goal: the import stores a video twice (desktop video, mobile still); the page shows it once.
    const portfolio = toPortfolio(
      [
        media({ id: 'c', role: 'gallery', url: 'https://cdn/c.jpg', sortOrder: 2 }),
        media({ id: 'v', role: 'gallery', kind: 'video', url: 'https://cdn/v.mp4', posterUrl: 'https://cdn/v.jpg', viewport: 'desktop', sortOrder: 1 }),
        media({ id: 's', role: 'gallery', url: 'https://cdn/v.jpg', viewport: 'mobile', sortOrder: 1 }),
        media({ id: 'a', role: 'gallery', url: 'https://cdn/a.jpg', sortOrder: 0 }),
        media({ id: 'h', role: 'hover', url: 'https://cdn/tile.webp', viewport: 'desktop' }),
      ],
      [],
    )
    expect(portfolio.gallery.map((item) => [item.kind, item.url])).toEqual([
      ['image', 'https://cdn/a.jpg'],
      ['video', 'https://cdn/v.mp4'],
      ['image', 'https://cdn/c.jpg'],
    ])
    expect(portfolio.gallery[1]).toMatchObject({ kind: 'video', posterUrl: 'https://cdn/v.jpg' })
  })

  it('pairs before and after by position and drops a half without its partner', () => {
    const portfolio = toPortfolio(
      [
        media({ id: 'b0', role: 'before', url: 'https://cdn/b0.jpg', sortOrder: 0 }),
        media({ id: 'a0', role: 'after', url: 'https://cdn/a0.jpg', sortOrder: 0 }),
        media({ id: 'b1', role: 'before', url: 'https://cdn/b1.jpg', sortOrder: 1 }),
      ],
      [],
    )
    expect(portfolio.comparisons).toEqual([
      { before: expect.objectContaining({ url: 'https://cdn/b0.jpg' }), after: expect.objectContaining({ url: 'https://cdn/a0.jpg' }) },
    ])
  })

  it('joins a style card to its photo and orders the tabs details first', () => {
    const portfolio = toPortfolio(
      [media({ id: 'p', role: 'style', url: 'https://cdn/pomp.jpg' })],
      [
        content({ kind: 'description', bodyHtml: '<p>About</p>' }),
        content({ kind: 'ingredients', bodyHtml: '<p>AQUA</p>' }),
        content({ kind: 'details', bodyHtml: '<p><strong>Hold</strong>: Strong</p>' }),
        content({ kind: 'style', title: 'Loose Pomp', mediaId: 'p', linkUrl: 'https://brand/pomp' }),
        content({ kind: 'style', title: 'No photo', mediaId: 'gone', sortOrder: 1 }),
      ],
    )
    expect(portfolio.tabs.map((tab) => tab.kind)).toEqual(['details', 'ingredients', 'description'])
    expect(portfolio.styles).toEqual([
      expect.objectContaining({ title: 'Loose Pomp', image: expect.objectContaining({ url: 'https://cdn/pomp.jpg' }), linkUrl: 'https://brand/pomp' }),
      expect.objectContaining({ title: 'No photo', image: null }),
    ])
  })

  it('sanitises brand copy and drops line breaks at paragraph edges', () => {
    // Goal: copy from someone else's site is rebuilt by lib/rich-text before it reaches a page.
    const portfolio = toPortfolio(
      [],
      [
        content({ kind: 'explainer', title: 'What is Clay?', bodyHtml: '<p><br> Holds firm.<br><br></p><script>alert(1)</script><p onclick="x()">Matte.</p>' }),
        content({ kind: 'how_to_use', bodyHtml: '<p><br></p>' }),
      ],
    )
    expect(portfolio.explainers[0]?.bodyHtml).toBe('<p>Holds firm.</p><p>Matte.</p>')
    // A tab left empty after cleaning is not shown as an empty drawer.
    expect(portfolio.tabs).toEqual([])
  })
})
