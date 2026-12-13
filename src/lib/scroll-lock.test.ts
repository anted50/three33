import { describe, expect, it } from 'vitest'
import { scrollerCanMove } from './scroll-lock'

/**
 * The touch guard's one decision: can this box take a move, or must the move
 * be cancelled so it does not fall through to the page? Checked at both ends
 * of a box, in both directions, and for a box whose content fits.
 */
describe('scrollerCanMove', () => {
  it('lets a box in the middle move either way', () => {
    const extent = { position: 200, viewport: 400, content: 1000 }
    expect(scrollerCanMove(extent, 10)).toBe(true)
    expect(scrollerCanMove(extent, -10)).toBe(true)
  })

  it('stops a box at its start from moving further back', () => {
    const extent = { position: 0, viewport: 400, content: 1000 }
    expect(scrollerCanMove(extent, -10)).toBe(false)
    expect(scrollerCanMove(extent, 10)).toBe(true)
  })

  it('treats iOS rubber-banding past the start as the start', () => {
    expect(scrollerCanMove({ position: -30, viewport: 400, content: 1000 }, -10)).toBe(false)
  })

  it('stops a box at its end from moving further on', () => {
    const extent = { position: 600, viewport: 400, content: 1000 }
    expect(scrollerCanMove(extent, 10)).toBe(false)
    expect(scrollerCanMove(extent, -10)).toBe(true)
  })

  it('counts a fraction of a pixel short of the end as the end', () => {
    expect(scrollerCanMove({ position: 599.5, viewport: 400, content: 1000 }, 10)).toBe(false)
    expect(scrollerCanMove({ position: 598, viewport: 400, content: 1000 }, 10)).toBe(true)
  })

  it('never moves a box whose content fits', () => {
    const fits = { position: 0, viewport: 400, content: 400 }
    expect(scrollerCanMove(fits, 10)).toBe(false)
    expect(scrollerCanMove(fits, -10)).toBe(false)
    expect(scrollerCanMove({ position: 0, viewport: 400, content: 120 }, 10)).toBe(false)
  })

  it('refuses a move of nothing and a negative size', () => {
    const extent = { position: 0, viewport: 400, content: 1000 }
    expect(() => scrollerCanMove(extent, 0)).toThrow(/real move/)
    expect(() => scrollerCanMove({ position: 0, viewport: -1, content: 10 }, 10)).toThrow(/viewport/)
  })
})
