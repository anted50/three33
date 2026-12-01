import { useEffect } from 'react'
import type { RefObject } from 'react'
import { assert } from '~/lib/assert'

/**
 * Scrolling for anything laid over the page: the cart drawer, the admin's
 * phone menu, the admin modals, the search dropdown.
 *
 * `overflow: hidden` on <body> alone, which each overlay used to set, does not
 * hold the page still on iOS Safari: a swipe that starts on the scrim, on a
 * header or footer row, or inside a list that is already at its end goes
 * straight through and scrolls the page behind. `overscroll-behavior` does not
 * help there either, since it only acts on a box that can scroll right now.
 *
 * So there are two layers. The page's root is set to `overflow: hidden`, which
 * stops wheel, keyboard and (on current browsers) touch scrolling of the page.
 * Under that, a touch guard cancels every finger move that no scroll box under
 * the finger can take, so on any browser the move either scrolls the overlay's
 * own list or nothing at all.
 *
 * Nothing moves or is re-laid out: no `position: fixed` on <body> and no
 * scroll-position restore, so the sticky headers stay where they are under
 * the scrim, and the admin bar stays above its menu.
 */

/**
 * The deepest an element can sit under the guard's boundary. Real overlays
 * are a few dozen levels deep; a walk past this means a broken tree, not a
 * deep one.
 */
const ANCESTORS_MAX = 256

/**
 * A scroll offset can sit a fraction of a pixel short of its end on a zoomed
 * or high-density screen. Within this, the box counts as at its end.
 */
const SCROLL_SLACK_PX = 1

interface TouchPoint {
  x: number
  y: number
}

/** One axis of a scroll box, in CSS pixels. */
export interface ScrollExtent {
  /** scrollTop or scrollLeft. Negative while iOS rubber-bands past the start. */
  position: number
  /** clientHeight or clientWidth. */
  viewport: number
  /** scrollHeight or scrollWidth. */
  content: number
}

/**
 * Holds the page still while `active`. Several overlays can hold it at once
 * (a confirm dialog over a modal): the page is let go when the last one closes.
 */
export function usePageScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return
    return lockPage()
  }, [active])
}

/**
 * Keeps finger moves that start inside `ref` from scrolling anything outside
 * it, while `active`. For a dropdown, where the page itself must stay free to
 * scroll from everywhere else.
 */
export function useContainedTouchScroll(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
): void {
  useEffect(() => {
    if (!active) return
    const element = ref.current
    assert(element !== null, 'the contained element is rendered while active')
    return guardTouches(element, element)
  }, [ref, active])
}

/**
 * Whether a scroll box can move by `amount` pixels along one axis: positive
 * towards its end, negative towards its start. A box whose content fits
 * cannot move at all.
 */
export function scrollerCanMove(extent: ScrollExtent, amount: number): boolean {
  assert(extent.viewport >= 0, 'a scroll viewport has no negative size')
  assert(extent.content >= 0, 'scroll content has no negative size')
  assert(amount !== 0, 'only a real move is asked about')

  if (extent.content <= extent.viewport) return false
  if (amount > 0) {
    return extent.position + extent.viewport < extent.content - SCROLL_SLACK_PX
  } else {
    return extent.position > 0
  }
}

let lockCount = 0
let releasePage: (() => void) | null = null

function lockPage(): () => void {
  assert(lockCount >= 0, 'page lock count is never negative')
  if (lockCount === 0) {
    assert(releasePage === null, 'an unlocked page has nothing to release')
    releasePage = holdPage()
  } else {
    assert(releasePage !== null, 'a locked page has a release')
  }
  lockCount += 1

  let released = false
  return () => {
    assert(!released, 'a page lock is released once')
    released = true
    lockCount -= 1
    assert(lockCount >= 0, 'page lock count is never negative')
    if (lockCount === 0) {
      assert(releasePage !== null, 'the last lock has the page to release')
      releasePage()
      releasePage = null
    }
  }
}

/**
 * Only the root, not <body>: html and body are `overflow-x: clip` in app.css
 * so that neither is a scroll container and the sticky headers keep sticking.
 * Setting body to `hidden` would make it one, and a sticky header scrolled
 * out of view would sit up there, hidden, until the overlay closed.
 */
function holdPage(): () => void {
  const root = document.documentElement
  const previous = {
    overflow: root.style.overflow,
    overscrollBehavior: root.style.overscrollBehavior,
    scrollbarGutter: root.style.scrollbarGutter,
  }

  // A desktop scrollbar that disappears shifts the whole page sideways by
  // its width. Keep its gutter instead; phones have overlay scrollbars.
  const scrollbarWidth = window.innerWidth - root.clientWidth
  if (scrollbarWidth > 0) root.style.scrollbarGutter = 'stable'
  root.style.overflow = 'hidden'
  root.style.overscrollBehavior = 'none'
  const releaseTouches = guardTouches(document, null)

  return () => {
    releaseTouches()
    root.style.overflow = previous.overflow
    root.style.overscrollBehavior = previous.overscrollBehavior
    root.style.scrollbarGutter = previous.scrollbarGutter
  }
}

/**
 * Listens on `target` and cancels each one-finger move that no scroll box
 * between the finger and `boundary` can take. A null boundary walks up to
 * <body>. Two-finger moves are left alone, so pinch-zoom still works.
 */
function guardTouches(target: Document | HTMLElement, boundary: Element | null): () => void {
  let last: TouchPoint | null = null

  const onTouchStart = (event: TouchEvent) => {
    last = event.touches.length === 1 ? touchPoint(event.touches[0]) : null
  }

  const onTouchMove = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      last = null
      return
    }
    const next = touchPoint(event.touches[0])
    const previous = last
    last = next
    // A finger that went down with another one: a pinch, not a scroll.
    if (previous === null) return
    // The browser has already committed to a scroll; it cannot be cancelled.
    if (!event.cancelable) return
    // The finger moving up drags the content up, towards its end: positive.
    const delta = { x: previous.x - next.x, y: previous.y - next.y }
    if (delta.x === 0 && delta.y === 0) return
    if (!someScrollerTakes(event.target, boundary, delta)) event.preventDefault()
  }

  const options = { passive: false, capture: false }
  target.addEventListener('touchstart', onTouchStart as EventListener, { passive: true })
  target.addEventListener('touchmove', onTouchMove as EventListener, options)
  return () => {
    target.removeEventListener('touchstart', onTouchStart as EventListener)
    target.removeEventListener('touchmove', onTouchMove as EventListener, options)
  }
}

function touchPoint(touch: Touch | undefined): TouchPoint {
  assert(touch !== undefined, 'a one-finger touch has its finger')
  return { x: touch.clientX, y: touch.clientY }
}

/**
 * Walks up from the touched element to `boundary` (or <body>), looking for a
 * scroll box that can still move along the move's main axis. <html> and
 * <body> never count: the page is the one thing that must not move.
 */
function someScrollerTakes(
  start: EventTarget | null,
  boundary: Element | null,
  delta: TouchPoint,
): boolean {
  const axis = Math.abs(delta.x) > Math.abs(delta.y) ? 'x' : 'y'
  const amount = delta[axis]
  assert(amount !== 0, 'the main axis of a real move has moved')

  let element = start instanceof Element ? start : null
  for (let depth = 0; depth < ANCESTORS_MAX; depth += 1) {
    if (element === null) return false
    if (element === document.body) return false
    if (element === document.documentElement) return false
    if (scrollsAlong(element, axis) && scrollerCanMove(scrollExtent(element, axis), amount)) {
      return true
    }
    if (element === boundary) return false
    element = element.parentElement
  }
  assert(false, `a touched element sits within ${ANCESTORS_MAX} levels of the page`)
}

function scrollsAlong(element: Element, axis: 'x' | 'y'): boolean {
  const style = getComputedStyle(element)
  const overflow = axis === 'y' ? style.overflowY : style.overflowX
  return overflow === 'auto' || overflow === 'scroll'
}

function scrollExtent(element: Element, axis: 'x' | 'y'): ScrollExtent {
  if (axis === 'y') {
    return {
      position: element.scrollTop,
      viewport: element.clientHeight,
      content: element.scrollHeight,
    }
  } else {
    return {
      position: element.scrollLeft,
      viewport: element.clientWidth,
      content: element.scrollWidth,
    }
  }
}
