import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { assert } from '~/lib/assert'
import { formatMnt } from '~/lib/money'
import { sizeSuffix } from '~/lib/product-name'
import { useContainedTouchScroll } from '~/lib/scroll-lock'
import { cn } from '~/lib/utils'
import {
  listProducts,
  type ProductCard,
} from '~/lib/server/products/queries'

/**
 * Catalogue search, as a dropdown of results under the field.
 *
 * Typing does not touch the page: matches load into a scrollable list that
 * opens beneath the input, the way a search engine shows suggestions, and
 * picking one goes straight to that product. Enter is the one way to search
 * the page itself: it opens /products?q=…, the full, shareable result list.
 *
 * Keyboard: ↓/↑ move through the results, Enter opens the highlighted one
 * (or the full list when none is), Escape closes the list.
 */
const DEBOUNCE_MS = 200

/**
 * Rows the dropdown lists. More is a wall to scroll on a phone, and the rest
 * are one tap away on the full list, whose button gives the whole count.
 */
const SEARCH_RESULTS_SHOWN_MAX = 8

/** The server's own cap (listProductsInput.q); longer input would be refused. */
const SEARCH_QUERY_LENGTH_MAX = 64

/**
 * Where the dropdown's request stands. `products` is the last answer that
 * came back, kept while the next one loads so the list does not blink empty
 * on every keystroke.
 */
interface ProductSearch {
  status: 'idle' | 'loading' | 'ready' | 'error'
  products: ProductCard[]
}

const SEARCH_IDLE: ProductSearch = { status: 'idle', products: [] }

export function SearchBox({
  placeholder = 'Бүтээгдэхүүн хайх',
  compact = false,
}: {
  placeholder?: string
  compact?: boolean
}) {
  const [value, setValue] = useFieldValue()
  const [open, setOpen] = useState(false)

  const navigate = useNavigate()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  const query = value.trim()
  const found = useProductSearch(query)
  const shown = found.products.slice(0, SEARCH_RESULTS_SHOWN_MAX)
  const { highlighted, setHighlighted, moveHighlight } = useHighlight(found, shown.length)
  const expanded = open && query !== ''

  useCloseOnOutsidePointer({ open, rootRef, setOpen })
  // A swipe on the results scrolls only the results. Not a page lock: the
  // page stays free to scroll from anywhere outside the box.
  useContainedTouchScroll(rootRef, expanded)

  const close = () => {
    setOpen(false)
    inputRef.current?.blur()
  }

  const showAll = () => {
    close()
    void navigate({ to: '/products', search: query ? { q: query } : {} })
  }

  const openProduct = (slug: string) => {
    close()
    void navigate({ to: '/products/$slug', params: { slug } })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }
    if (!expanded) return
    if (shown.length === 0) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveHighlight(event.key === 'ArrowDown' ? 1 : -1)
    }
  }

  const onSubmit = () => {
    const picked = highlighted >= 0 ? shown[highlighted] : undefined
    if (picked) openProduct(picked.slug)
    else showAll()
  }

  return (
    <div className="relative" ref={rootRef}>
      <SearchField
        inputRef={inputRef}
        value={value}
        placeholder={placeholder}
        compact={compact}
        expanded={expanded}
        listId={listId}
        highlighted={highlighted}
        onType={(typed) => {
          setValue(typed)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onSubmit={onSubmit}
      />

      {expanded && (
        <SearchPanel
          query={query}
          found={found}
          shown={shown}
          highlighted={highlighted}
          listId={listId}
          onHighlight={setHighlighted}
          onPick={close}
          onShowAll={showAll}
        />
      )}
    </div>
  )
}

/**
 * The field's text. On /products?q=… it starts as, and follows, the query
 * the page was searched by. `strict: false` because the box renders on
 * routes with no `q` at all.
 */
function useFieldValue() {
  const search = useSearch({ strict: false }) as { q?: string }
  const fromUrl = search.q ?? ''
  const [value, setValue] = useState(fromUrl)

  useEffect(() => {
    setValue(fromUrl)
  }, [fromUrl])

  return [value, setValue] as const
}

/**
 * Which of the shown rows ↓/↑ have highlighted, -1 for none. Reset whenever
 * a new answer arrives: an index into the old list means nothing in the new.
 */
function useHighlight(found: ProductSearch, shownCount: number) {
  const [active, setActive] = useState(-1)

  useEffect(() => {
    setActive(-1)
  }, [found.products])

  // Reset by the effect above, but a render runs before it does.
  const highlighted = active < shownCount ? active : -1
  const moveHighlight = (step: 1 | -1) =>
    setActive((index) => nextHighlight(index, step, shownCount))

  return { highlighted, setHighlighted: setActive, moveHighlight }
}

/**
 * The row an arrow key moves the highlight to, wrapping at both ends. From
 * no highlight (-1), down lands on the first row and up on the last.
 */
function nextHighlight(index: number, step: 1 | -1, count: number): number {
  assert(count > 0, 'arrows move only through a non-empty list')
  if (step === 1) return (index + 1) % count
  if (index <= 0) return count - 1
  return index - 1
}

/**
 * The field: a plain one, ink on focus. Red is kept for the booking button
 * alone, so search does not compete with it. Header and phone bar alike.
 * Safari draws its own clear button on type=search; the × below is ours.
 *
 * The input itself, as an ARIA combobox over the panel's listbox, plus the
 * × that clears it. Enter submits the form; SearchBox decides where it goes.
 */
function SearchField({
  inputRef,
  value,
  placeholder,
  compact,
  expanded,
  listId,
  highlighted,
  onType,
  onFocus,
  onKeyDown,
  onSubmit,
}: {
  inputRef: RefObject<HTMLInputElement | null>
  value: string
  placeholder: string
  compact: boolean
  expanded: boolean
  listId: string
  highlighted: number
  onType: (value: string) => void
  onFocus: () => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  onSubmit: () => void
}) {
  return (
    <form
      className="flex items-center gap-2 rounded-md border border-border bg-white px-3 focus-within:border-ink"
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <SearchIcon />
      <input
        className={cn(
          'min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none',
          compact ? 'min-h-10 text-base' : 'min-h-11.5 text-lg',
        )}
        ref={inputRef}
        type="search"
        value={value}
        maxLength={SEARCH_QUERY_LENGTH_MAX}
        placeholder={placeholder}
        aria-label={placeholder}
        role="combobox"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          highlighted >= 0 ? `${listId}-${highlighted}` : undefined
        }
        autoComplete="off"
        // enterKeyHint tells a phone keyboard to show "Search" not "Go".
        enterKeyHint="search"
        onChange={(event) => onType(event.target.value)}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
      />
      {value && (
        <button
          type="button"
          className="px-0.5 py-1 text-3xl leading-none text-muted-foreground hover:text-brand"
          aria-label="Цэвэрлэх"
          onClick={() => {
            onType('')
            inputRef.current?.focus()
          }}
        >
          ×
        </button>
      )}
    </form>
  )
}

/**
 * Laid over the page under the field, never pushing it down, and scrolling
 * inside itself when the list is long. Below the sticky header (z-20) so the
 * page search's list slides under it on scroll.
 */
const PANEL =
  'absolute inset-x-0 top-full z-15 mt-1.5 animate-rise-in overflow-hidden rounded-md border border-border bg-white shadow-panel motion-reduce:animate-none'

/**
 * The dropdown under the field: a note while loading, on failure or when
 * nothing matches; otherwise the first SEARCH_RESULTS_SHOWN_MAX matches and a
 * button to the full list with the whole count.
 */
function SearchPanel({
  query,
  found,
  shown,
  highlighted,
  listId,
  onHighlight,
  onPick,
  onShowAll,
}: {
  query: string
  found: ProductSearch
  shown: ProductCard[]
  highlighted: number
  listId: string
  onHighlight: (index: number) => void
  onPick: () => void
  onShowAll: () => void
}) {
  assert(query !== '', 'the panel opens only for a typed query')
  assert(shown.length <= SEARCH_RESULTS_SHOWN_MAX, 'the panel lists a bounded slice')

  if (found.status === 'error') {
    return (
      <div className={PANEL}>
        <p className="px-3.5 py-4 text-sm text-muted-foreground">
          Хайлт амжилтгүй боллоо. Дахин оролдоно уу.
        </p>
      </div>
    )
  }

  if (shown.length === 0) {
    const waiting = found.status !== 'ready'
    return (
      <div className={PANEL}>
        <p className="px-3.5 py-4 text-sm text-muted-foreground">
          {waiting
            ? 'Хайж байна…'
            : `“${query}” хайлтад тохирох бүтээгдэхүүн олдсонгүй.`}
        </p>
      </div>
    )
  }

  return (
    <div className={PANEL}>
      <ul className="m-0 max-h-[min(60vh,432px)] list-none overflow-y-auto overscroll-contain py-1" id={listId} role="listbox">
        {shown.map((product, index) => (
          <li
            key={product.slug}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === highlighted}
          >
            <Link
              to="/products/$slug"
              params={{ slug: product.slug }}
              className="flex items-center gap-3 px-3 py-2 text-base data-[active=true]:bg-surface"
              data-active={index === highlighted}
              tabIndex={-1}
              onClick={onPick}
              onPointerEnter={() => onHighlight(index)}
            >
              <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white">
                {product.imageUrl && (
                  <img className="size-full object-contain" src={product.imageUrl} alt="" loading="lazy" />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {product.name}
                {sizeSuffix(product.name, product.size)}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">
                {product.totalStock > 0 ? formatMnt(product.fromPrice) : 'Дууссан'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="block w-full border-t border-border px-3.5 py-3 text-left text-sm text-brand hover:bg-brand-tint"
        onClick={onShowAll}
      >
        Бүх үр дүн ({found.products.length}) →
      </button>
    </div>
  )
}

/**
 * Matches for `query`, fetched DEBOUNCE_MS after the last keystroke.
 *
 * Every keystroke takes a new request number, so a slow answer to an earlier
 * query cannot land on top of a later one. A failed request is logged and
 * shown as an error, never as "nothing found", which would tell the shopper
 * the shop does not carry what it may well have.
 */
function useProductSearch(query: string): ProductSearch {
  const [found, setFound] = useState<ProductSearch>(SEARCH_IDLE)
  const requestRef = useRef(0)

  useEffect(() => {
    requestRef.current += 1
    const request = requestRef.current
    if (query === '') {
      setFound(SEARCH_IDLE)
      return
    }
    assert(query.length <= SEARCH_QUERY_LENGTH_MAX, 'the input caps the query')

    setFound((previous) => ({ status: 'loading', products: previous.products }))
    const timer = setTimeout(() => {
      listProducts({ data: { q: query } }).then(
        (products) => {
          if (request !== requestRef.current) return
          assert(Array.isArray(products), 'listProducts answers with a list')
          setFound({ status: 'ready', products })
        },
        (error: unknown) => {
          if (request !== requestRef.current) return
          console.error('Product search failed', error)
          setFound({ status: 'error', products: [] })
        },
      )
    }, DEBOUNCE_MS)

    return () => clearTimeout(timer)
  }, [query])

  return found
}

/** Closes the dropdown when a tap or click lands anywhere outside the box. */
function useCloseOnOutsidePointer({
  open,
  rootRef,
  setOpen,
}: {
  open: boolean
  rootRef: RefObject<HTMLDivElement | null>
  setOpen: (open: boolean) => void
}) {
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open, rootRef, setOpen])
}

function SearchIcon() {
  return (
    <svg className="shrink-0 text-muted-foreground" width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="m20 20-3.5-3.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}
