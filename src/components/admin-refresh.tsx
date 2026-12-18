import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useRouter, useRouterState } from '@tanstack/react-router'
import type { RouterState } from '@tanstack/react-router'
import { assert } from '~/lib/assert'
import {
  REFRESH_CONTROL_ATTR,
  REFRESH_INTERVALS,
  REFRESH_INTERVAL_DEFAULT,
  REFRESH_RETRY_MS,
  REFRESH_STORAGE_KEY,
  isMidEdit,
  parseRefreshInterval,
  refreshDelay,
  refreshIntervalLabel,
  type RefreshInterval,
} from '~/lib/admin-refresh'
import { formatTime } from '~/lib/dates'
import { cn } from '~/lib/utils'
import { RefreshIcon } from '~/components/admin-icons'
import { Button } from '~/components/ui/button'
import { NativeSelect } from '~/components/ui/native-select'

/**
 * The admin's refresh control, Grafana-style: "refresh now" and an
 * auto-refresh interval, in the shell so every page has it.
 *
 * A refresh is `router.invalidate()`: every admin page reads its data in a
 * route loader, so re-running the loaders is re-fetching what the page shows,
 * for the range and filters in its URL. Components stay mounted, so a picked
 * row, an open panel or a half-typed field survive it.
 *
 * Automatic refreshes stop while the tab is hidden and run once on its return
 * (the shop's PWA sits in the background for hours), and wait while a dialog
 * is open or a field has focus.
 */

type AdminRefresh = {
  interval: RefreshInterval
  chooseInterval: (interval: RefreshInterval) => void
  refresh: () => void
  /** A refresh or any other load is under way. */
  refreshing: boolean
  /** When the page's data last finished loading; null until mounted. */
  lastRefreshedAt: number | null
}

const AdminRefreshContext = createContext<AdminRefresh | null>(null)

function useAdminRefresh(): AdminRefresh {
  const value = useContext(AdminRefreshContext)
  assert(value, 'useAdminRefresh: outside AdminRefreshProvider')
  return value
}

/**
 * Long enough to see the icon turn once: a local refresh takes 50ms, and a
 * button that does nothing visible reads as a button that did nothing.
 */
const SPIN_MIN_MS = 600

/**
 * Whether the router is loading anything. invalidate() resolves once the old
 * data is re-committed; the loaders finish in the background after, so the
 * router's own state is what says the data is in, for a refresh and for a
 * navigation alike.
 */
function routerLoading(state: Pick<RouterState, 'status' | 'matches'>): boolean {
  return state.status === 'pending' || state.matches.some((match) => match.isFetching !== false)
}

export function AdminRefreshProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [interval, setIntervalState] = useState<RefreshInterval>(REFRESH_INTERVAL_DEFAULT)
  const [lastRefreshedAt, setLastRefreshedAt] = useState<number | null>(null)
  // When a refresh was last asked for (or the page mounted). The timer counts
  // from the later of this and lastRefreshedAt, so a refresh that never shows
  // as loading (a loader that answers within one render) or that fails still
  // moves the next one along.
  const [lastAskedAt, setLastAskedAt] = useState<number | null>(null)
  const [spinning, setSpinning] = useState(false)
  const spinTimer = useRef(0)
  const visible = usePageVisible()
  // The tab was hidden while auto-refresh was on: refresh on return. Cleared
  // by the refresh itself, so a return refresh that has to wait (mid-edit,
  // offline) is not lost if the timer is planned again meanwhile.
  const missed = useRef(false)

  const loading = useRouterState({ select: routerLoading })
  // A failed load is not fresh data: the time stays at the last one that came.
  const loadFailed = useRouterState({ select: (state) => state.matches.some((match) => match.status === 'error') })

  useEffect(() => {
    // The server renders the default; this device's choice is read here.
    setIntervalState(readInterval())
    setLastAskedAt(Date.now())
    return () => window.clearTimeout(spinTimer.current)
  }, [])

  useEffect(() => {
    if (!loading && !loadFailed) setLastRefreshedAt(Date.now())
  }, [loading, loadFailed])

  const refresh = useCallback(() => {
    missed.current = false
    // Always a new value, even within the same millisecond, so the timer
    // effect is planned again after every refresh.
    setLastAskedAt((previous) => Math.max(Date.now(), (previous ?? 0) + 1))
    setSpinning(true)
    window.clearTimeout(spinTimer.current)
    spinTimer.current = window.setTimeout(() => setSpinning(false), SPIN_MIN_MS)
    router.invalidate().catch((error: unknown) => {
      // A loader's own failure shows as the page's errorComponent; this is
      // the router itself failing, which leaves the page as it was.
      console.error('Admin refresh failed', error)
    })
  }, [router])

  const chooseInterval = useCallback((next: RefreshInterval) => {
    setIntervalState(next)
    saveInterval(next)
  }, [])

  useEffect(() => {
    if (!visible) {
      missed.current = true
      return
    }
    // Off: nothing was missed, and turning it on later counts from now.
    if (interval === 0) {
      missed.current = false
      return
    }
    if (lastAskedAt === null) return

    let timer = 0
    const tick = () => {
      // Offline, a refresh would only swap the page for a load error; while
      // a load is running, it would pile a second one on top.
      // Read now, not from the last render: a load may have just begun.
      if (!navigator.onLine || routerLoading(router.state) || isMidEdit(document)) {
        timer = window.setTimeout(tick, REFRESH_RETRY_MS)
        return
      }
      refresh()
    }
    const since = Math.max(lastAskedAt, lastRefreshedAt ?? 0)
    const delay = missed.current ? 0 : refreshDelay(interval, since, Date.now())
    timer = window.setTimeout(tick, delay)
    return () => window.clearTimeout(timer)
  }, [interval, lastAskedAt, lastRefreshedAt, refresh, router, visible])

  return (
    <AdminRefreshContext.Provider
      // Not before mount: the client router is still loading while it
      // hydrates, and a spinner the server did not draw is a mismatch.
      value={{ interval, chooseInterval, refresh, refreshing: lastAskedAt !== null && (spinning || loading), lastRefreshedAt }}
    >
      {children}
    </AdminRefreshContext.Provider>
  )
}

/** Whether the tab is on screen; true on the server and before mount. */
function usePageVisible(): boolean {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === 'visible')
    update()
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  return visible
}

function readInterval(): RefreshInterval {
  try {
    return parseRefreshInterval(window.localStorage.getItem(REFRESH_STORAGE_KEY))
  } catch {
    // Private mode or blocked site data: no saved choice, so the default.
    return REFRESH_INTERVAL_DEFAULT
  }
}

function saveInterval(interval: RefreshInterval) {
  try {
    window.localStorage.setItem(REFRESH_STORAGE_KEY, String(interval))
  } catch {
    // Storage blocked: the choice holds until the page is closed.
  }
}

const REFRESH_LABEL = 'Шинэчлэх'

function lastRefreshedText(at: number | null): string {
  return at === null ? 'Сүүлд —' : `Сүүлд ${formatTime(at)}`
}

/** The icon, turning while the page's data loads. */
function SpinningRefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <span className={cn('flex', spinning && 'animate-spin motion-reduce:animate-none')} aria-hidden>
      <RefreshIcon />
    </span>
  )
}

function IntervalSelect({ className }: { className: string }) {
  const { interval, chooseInterval } = useAdminRefresh()
  return (
    <NativeSelect
      className={className}
      value={interval}
      aria-label="Автоматаар шинэчлэх"
      title="Автоматаар шинэчлэх"
      onChange={(event) => chooseInterval(parseRefreshInterval(event.target.value))}
    >
      {REFRESH_INTERVALS.map((option) => (
        <option key={option} value={option}>
          {refreshIntervalLabel(option)}
        </option>
      ))}
    </NativeSelect>
  )
}

/**
 * From 900px, in the top bar beside sign-out: when the data came, the
 * refresh button, and the interval. Level with Button size="sm".
 */
export function RefreshControl() {
  const { refresh, refreshing, lastRefreshedAt } = useAdminRefresh()
  return (
    <div className="flex items-center gap-2" {...{ [REFRESH_CONTROL_ATTR]: '' }}>
      <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">
        {lastRefreshedText(lastRefreshedAt)}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="text-muted-foreground hover:not-disabled:text-ink"
        aria-label={REFRESH_LABEL}
        title={REFRESH_LABEL}
        aria-busy={refreshing}
        onClick={refresh}
      >
        <SpinningRefreshIcon spinning={refreshing} />
      </Button>
      <IntervalSelect className="h-9 w-auto px-2.5 text-sm" />
    </div>
  )
}

/**
 * Phones: the bare icon in the top bar, beside the burger, as the burger is:
 * a 44px tap target with no frame.
 */
export function RefreshBarButton() {
  const { refresh, refreshing, lastRefreshedAt } = useAdminRefresh()
  return (
    <button
      type="button"
      className="my-1.5 -mr-1.5 flex size-11 items-center justify-center text-ink lg:hidden"
      aria-label={REFRESH_LABEL}
      title={`${REFRESH_LABEL} · ${lastRefreshedText(lastRefreshedAt)}`}
      aria-busy={refreshing}
      onClick={refresh}
      {...{ [REFRESH_CONTROL_ATTR]: '' }}
    >
      <SpinningRefreshIcon spinning={refreshing} />
    </button>
  )
}

/**
 * Phones: the menu's row for what the bar has no room for, when the data
 * came and the interval. 16px text in the select, or iOS zooms on focus.
 */
export function RefreshMenuRow() {
  const { lastRefreshedAt } = useAdminRefresh()
  return (
    <div
      className="flex items-center gap-3 border-b border-border px-(--gutter) py-2 lg:hidden"
      {...{ [REFRESH_CONTROL_ATTR]: '' }}
    >
      <span className="text-xs tracking-widest text-ink-soft uppercase">{REFRESH_LABEL}</span>
      <span className="ml-auto text-sm whitespace-nowrap text-muted-foreground tabular-nums">
        {lastRefreshedText(lastRefreshedAt)}
      </span>
      <IntervalSelect className="h-10 w-auto px-2.5 text-lg" />
    </div>
  )
}
