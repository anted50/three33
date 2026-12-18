import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePostHog } from '@posthog/react'
import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import { usePageScrollLock } from '~/lib/scroll-lock'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { adminLogout, checkAdminSession } from '~/lib/server/admin/auth'
import {
  BoxIcon,
  CalendarIcon,
  CartIcon,
  ClockIcon,
  GearIcon,
  GridIcon,
  ReceiptIcon,
  ScissorsIcon,
  SignOutIcon,
  TagIcon,
  TruckIcon,
} from '~/components/admin-icons'
import {
  AdminRefreshProvider,
  RefreshBarButton,
  RefreshControl,
  RefreshMenuRow,
} from '~/components/admin-refresh'

/** Where the desktop sidebar's collapsed or open state is kept, per browser. */
const SIDE_STORAGE_KEY = 'adm-side'

/**
 * Runs while the page is parsed, before the sidebar paints: puts the saved
 * state on <html>, which admin.css keys off, so a reload does not draw the
 * sidebar wide for a frame and then shut it. A constant: nothing from the
 * request goes into it.
 */
const SIDE_RESTORE_SCRIPT = `try{if(localStorage.getItem('${SIDE_STORAGE_KEY}')==='collapsed')document.documentElement.dataset.admSide='collapsed'}catch(e){}`

/**
 * Admin shell and its gate.
 *
 * beforeLoad runs on the server for the initial request and again on client
 * navigation, so the check is not a one-time hydration decision. It is still
 * only half the story: every admin server function re-checks independently
 * via assertAdminSession, because a server function is a public HTTP endpoint
 * that does not care which layout the caller rendered.
 */
export const Route = createFileRoute('/admin')({
  head: () => ({
    meta: [{ title: 'Admin — Three33' }],
    // In the head, so it runs before the sidebar is parsed, let alone painted.
    scripts: [{ children: SIDE_RESTORE_SCRIPT }],
  }),
  beforeLoad: async ({ location }) => {
    const { ok, userId, email, name } = await checkAdminSession()
    if (!ok && !location.pathname.startsWith('/admin/login')) {
      throw redirect({ to: '/admin/login' })
    }
    // A signed-in admin has no business on the sign-in page and would otherwise see it inside the shell.
    if (ok && location.pathname.startsWith('/admin/login')) {
      throw redirect({ to: '/admin', replace: true })
    }
    return { isAdmin: ok, adminId: userId, adminEmail: email, adminName: name }
  },
  component: AdminShell,
})

/**
 * Phones get a 12px gutter instead of the site's 24px: the admin is tables
 * and forms, and every pixel of width is a column that fits. Every edge in
 * the shell keys off --gutter (bar, menu rows, page, cards, table cells), so
 * they all move together and stay aligned. --adm-bar is the phone bar's
 * height, where the menu starts under it.
 *
 * Desktop-first, unlike the storefront, since this is used at a desk. It
 * still collapses to a single column: a barber checking whether an order
 * came in will do that on a phone. Phones stack the bar over the page; the
 * page takes the spare height, or min-height would stretch the bar's rows.
 * From 900px the sidebar is a column, cut to 64px of icons when collapsed
 * (the `adm-collapsed:` variant, keyed off <html data-adm-side>).
 */
const SHELL_CLASS =
  'grid min-h-screen grid-cols-1 grid-rows-[auto_1fr] bg-white text-ink [--adm-bar:57px] max-lg:[--gutter:12px] lg:grid-cols-[236px_minmax(0,1fr)] lg:grid-rows-[auto] lg:transition-[grid-template-columns] lg:duration-200 motion-reduce:transition-none adm-collapsed:lg:grid-cols-[64px_minmax(0,1fr)]'

/**
 * Phones: one bar, pinned to the top, with the logo, the open section's
 * name, the refresh button and the burger. A grid item sizes to its content
 * by default; min-w-0 is what keeps the nav's full width from stretching the whole admin below
 * 900px instead of the nav scrolling. From 900px a flex column, whose labels
 * shrink with the column instead of spilling over the page; clip, not
 * hidden, so the sidebar does not become a scroller.
 */
const SIDE_CLASS =
  'group/side sticky top-0 z-40 grid pb-0 min-h-14 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 border-b border-border bg-white px-(--gutter) lg:flex lg:h-screen lg:flex-col lg:items-stretch lg:gap-7 lg:overflow-x-clip lg:border-r lg:border-b-0 lg:py-6.5 adm-collapsed:lg:px-2'

/**
 * The section nav is the storefront's category rail: plain rows split by
 * hairlines, in spaced capitals, the open one filled red with white text, so
 * the one red block is always "you are here".
 *
 * Capitals also centre the icons: lower-case Cyrillic sits low in its line
 * box, so a centred icon looked a pixel or two high beside it. Capitals fill
 * the middle of the box, where the icon's centre is.
 */
const NAV_LINK_CLASS =
  'flex items-center gap-3 border-b border-border px-3 py-3.5 text-xs leading-snug font-medium tracking-widest whitespace-nowrap text-ink-soft uppercase transition-colors focus-visible:-outline-offset-3 hover:not-data-[active=true]:bg-surface hover:not-data-[active=true]:text-ink data-[active=true]:border-b-brand data-[active=true]:bg-brand data-[active=true]:font-semibold data-[active=true]:text-white data-[active=true]:focus-visible:outline-white adm-collapsed:lg:justify-center adm-collapsed:lg:px-0 [&_svg]:block [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground [&_svg]:transition-colors data-[active=true]:[&_svg]:text-white'

/**
 * A section's label. Collapsed, it stays in the page for screen readers and
 * the links carry a tooltip (title), so a section is still named.
 */
const NAV_LABEL_CLASS = 'adm-collapsed:lg:sr-only'

/** The sign-out icon in the top bar: a 38px square that fills on hover. */
const SIGNOUT_BAR_CLASS =
  'flex size-9.5 items-center justify-center rounded-md text-muted-foreground hover:bg-surface hover:text-brand'

/** The menu's sign-out row: icon and word, a full row under the sections. Phones only. */
const SIGNOUT_ROW_CLASS =
  'flex items-center justify-start gap-3 border-b border-border px-(--gutter) py-3.5 text-xs tracking-widest text-ink-soft uppercase hover:text-brand lg:hidden'

const DASHBOARD_LABEL = 'Хяналтын самбар'

const NAV: Array<{
  to: string
  label: string
  icon: () => React.ReactElement
  exact?: boolean
}> = [
  // exact, or "Dashboard" stays highlighted on every /admin/* page.
  { to: '/admin', label: DASHBOARD_LABEL, icon: GridIcon, exact: true },
  // Booking first after the dashboard: it's the barber's day, every day.
  { to: '/admin/bookings', label: 'Цаг захиалга', icon: CalendarIcon },
  { to: '/admin/schedule', label: 'Хуваарь', icon: ClockIcon },
  { to: '/admin/services', label: 'Үйлчилгээ', icon: ScissorsIcon },
  { to: '/admin/orders', label: 'Захиалга', icon: CartIcon },
  { to: '/admin/invoices', label: 'Нэхэмжлэх', icon: ReceiptIcon },
  { to: '/admin/products', label: 'Бүтээгдэхүүн', icon: BoxIcon },
  { to: '/admin/categories', label: 'Ангилал', icon: TagIcon },
  { to: '/admin/purchases', label: 'Татан авалт', icon: TruckIcon },
  { to: '/admin/settings', label: 'Тохиргоо', icon: GearIcon },
]

function AdminShell() {
  const { isAdmin, adminId, adminEmail, adminName } = Route.useRouteContext()
  const [menuOpen, setMenuOpen] = usePhoneMenu()
  const { sideCollapsed, toggleSide } = useSideCollapsed()
  useIdentifyAdmin({ isAdmin, adminId, adminEmail, adminName })

  // The login page is nested in this layout but must not show the nav —
  // advertising the sections to someone who has not got in yet is pointless.
  if (!isAdmin) return <Outlet />

  return (
    <AdminRefreshProvider>
      <div className={SHELL_CLASS}>
        <AdminSidebar
          menuOpen={menuOpen}
          onToggleMenu={() => setMenuOpen((open) => !open)}
          sideCollapsed={sideCollapsed}
          onToggleSide={toggleSide}
          adminName={adminName}
        />

        <div className="flex min-w-0 flex-col">
          {/* Phones: the open tab names the page and sign-out sits by the
              logo, so the top bar would only repeat them. */}
          <header className="hidden items-center justify-between gap-4 border-b border-border bg-white px-8 py-4.5 lg:flex">
            <nav className="flex items-center gap-2.5 text-base text-muted-foreground">
              <Link to="/admin" className="hover:text-brand">
                Admin
              </Link>
              <span aria-hidden>›</span>
              {/* The current page in red, as in the storefront's breadcrumbs. */}
              <strong className="font-semibold text-brand">
                <Crumb />
              </strong>
            </nav>

            <div className="flex items-center gap-4">
              <RefreshControl />
              <SignOutButton className={SIGNOUT_BAR_CLASS} adminName={adminName} />
            </div>
          </header>

          <main className="min-w-0 flex-1 px-(--gutter) pt-5 pb-15 lg:px-8 lg:pt-6.5 lg:pb-20">
            <Outlet />
          </main>
        </div>
      </div>
    </AdminRefreshProvider>
  )
}

/** Ties analytics to the signed-in admin; resets it when the admin changes. */
function useIdentifyAdmin({
  isAdmin,
  adminId,
  adminEmail,
  adminName,
}: {
  isAdmin: boolean
  adminId: string | undefined
  adminEmail: string | undefined
  adminName: string | undefined
}) {
  const posthog = usePostHog()
  const identifiedAdminId = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!isAdmin || !adminId || !posthog) return

    if (identifiedAdminId.current && identifiedAdminId.current !== adminId) {
      posthog.reset()
    }

    posthog.identify(adminId, {
      email: adminEmail,
      name: adminName,
      role: 'admin',
    })
    identifiedAdminId.current = adminId
  }, [adminEmail, adminId, adminName, isAdmin, posthog])
}

/** Phones only: whether the burger menu is open. */
function usePhoneMenu() {
  const [menuOpen, setMenuOpen] = useState(false)
  // Subscribed, so the effect below reruns on every section change.
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })

  // Picking a section is the end of the menu's job: close it on arrival.
  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  // While the menu is open, Escape closes it.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  // And the page behind is held still, so a swipe in the menu, or on the bar
  // above it, cannot scroll it.
  usePageScrollLock(menuOpen)

  return [menuOpen, setMenuOpen] as const
}

/** From 900px: whether the sidebar is cut to its icons. Kept per browser. */
function useSideCollapsed() {
  const [sideCollapsed, setSideCollapsed] = useState(false)

  // The server cannot see the saved choice, so it renders the sidebar open.
  // Read it before paint, so the button and tooltips match what the restore
  // script already drew. Leaving the admin takes the attribute off <html>.
  useLayoutEffect(() => {
    const saved = readSideCollapsed()
    setSideCollapsed(saved)
    showSideCollapsed(saved)
    return () => showSideCollapsed(false)
  }, [])

  const toggleSide = () => {
    const next = !sideCollapsed
    setSideCollapsed(next)
    showSideCollapsed(next)
    saveSideCollapsed(next)
  }

  return { sideCollapsed, toggleSide }
}

/**
 * From 900px a fixed sidebar. On a phone, a bar pinned to the top with the
 * logo and a burger naming the open section. The burger turns into an X and
 * opens the menu over the whole screen under the bar, so the page under it
 * never moves: the sections, then sign-out, then the way back to the shop
 * last. From 900px the menu is display: contents, its children the
 * sidebar's own.
 */
function AdminSidebar({
  menuOpen,
  onToggleMenu,
  sideCollapsed,
  onToggleSide,
  adminName,
}: {
  menuOpen: boolean
  onToggleMenu: () => void
  sideCollapsed: boolean
  onToggleSide: () => void
  adminName: string | undefined
}) {
  return (
    <aside className={SIDE_CLASS} data-open={menuOpen}>
      <Link
        to="/admin"
        className="text-sm font-extrabold tracking-wide whitespace-nowrap uppercase"
        aria-label="Three33 Admin"
      >
        <span className="adm-collapsed:lg:hidden" aria-hidden>
          Three33 <em className="text-brand not-italic">Admin</em>
        </span>
        {/* The collapsed sidebar's logo: as wide as an icon row. */}
        <span className="hidden adm-collapsed:lg:block adm-collapsed:lg:text-center" aria-hidden>
          T<em className="text-brand not-italic">33</em>
        </span>
      </Link>

      {/* Phones: the open section, so the bar still says where you are. */}
      <span className="min-w-0 justify-self-end truncate text-2xs font-semibold tracking-widest text-muted-foreground uppercase lg:hidden">
        <Crumb />
      </span>

      {/* Fetch the page's data again; the interval is in the menu. */}
      <RefreshBarButton />

      {/*
        The burger: the bare icon, no frame, turning into an X while the menu
        is open. The button is the full 44px tap target, pulled right by the
        empty space around the drawn bars (12px around the 20px icon, 3px
        inside it), so the bars end at the gutter, as the logo starts at it.
      */}
      <button
        type="button"
        className="my-1.5 -mr-3.75 flex size-11 items-center justify-center text-ink lg:hidden"
        aria-expanded={menuOpen}
        aria-controls="adm-menu"
        aria-label={menuOpen ? 'Цэс хаах' : 'Цэс нээх'}
        onClick={onToggleMenu}
      >
        <BurgerIcon open={menuOpen} />
      </button>

      {/* The whole screen under the bar, scrolling inside itself if a short
          phone cannot show it all. Closed: the bar alone. */}
      <div
        className="fixed inset-x-0 top-(--adm-bar) bottom-0 z-41 flex animate-menu-in flex-col overflow-y-auto overscroll-contain bg-white group-data-[open=false]/side:max-lg:hidden motion-reduce:animate-none lg:contents"
        id="adm-menu"
      >
        <SidebarNav sideCollapsed={sideCollapsed} />

        {/* Phones only; from 900px the control is in the top bar. */}
        <RefreshMenuRow />

        {/* Phones only; from 900px sign-out is in the top bar. */}
        <SignOutButton
          className={SIGNOUT_ROW_CLASS}
          adminName={adminName}
          label="Гарах"
        />

        {/* From 900px: cuts the sidebar to its icons, or opens it again. */}
        <button
          type="button"
          className="-mb-3 mt-auto hidden items-center gap-3 text-xs tracking-widest whitespace-nowrap text-muted-foreground uppercase hover:text-brand lg:flex adm-collapsed:lg:justify-center"
          aria-expanded={!sideCollapsed}
          aria-label={sideCollapsed ? 'Цэс дэлгэх' : 'Цэс хураах'}
          title={sideCollapsed ? 'Цэс дэлгэх' : undefined}
          onClick={onToggleSide}
        >
          <CollapseIcon collapsed={sideCollapsed} />
          <span className={NAV_LABEL_CLASS}>Хураах</span>
        </button>

        <Link
          to="/"
          className="flex gap-2 px-(--gutter) py-4 text-sm whitespace-nowrap text-muted-foreground hover:text-brand lg:p-0 adm-collapsed:lg:justify-center"
          title={sideCollapsed ? 'Дэлгүүр рүү' : undefined}
        >
          <span aria-hidden>←</span>
          <span className={NAV_LABEL_CLASS}>Дэлгүүр рүү</span>
        </Link>
      </div>
    </aside>
  )
}

/** The section links. Collapsed to icons, each one names itself on hover. */
function SidebarNav({ sideCollapsed }: { sideCollapsed: boolean }) {
  return (
    <nav className="flex min-w-0 flex-col">
      {NAV.map((item) => {
        const Icon = item.icon
        return (
          <Link
            key={item.to}
            to={item.to}
            className={NAV_LINK_CLASS}
            activeOptions={{ exact: item.exact ?? false }}
            activeProps={{ 'data-active': 'true' }}
            title={sideCollapsed ? item.label : undefined}
          >
            <Icon />
            <span className={NAV_LABEL_CLASS}>{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

/** The saved choice; open when there is none or storage is blocked. */
function readSideCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDE_STORAGE_KEY) === 'collapsed'
  } catch {
    // Private mode or blocked site data: no saved choice, so the default.
    return false
  }
}

function saveSideCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(
      SIDE_STORAGE_KEY,
      collapsed ? 'collapsed' : 'open',
    )
  } catch {
    // Storage blocked: the sidebar still toggles, it just is not remembered.
  }
}

/** The attribute the `adm-collapsed:` variant keys the collapsed layout off. */
function showSideCollapsed(collapsed: boolean) {
  const root = document.documentElement
  if (collapsed) {
    root.dataset.admSide = 'collapsed'
  } else {
    delete root.dataset.admSide
  }
}

/** Two chevrons pointing the way the sidebar will go. */
function CollapseIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {collapsed ? (
        <path d="M6 7l5 5-5 5M13 7l5 5-5 5" />
      ) : (
        <path d="M18 7l-5 5 5 5M11 7l-5 5 5 5" />
      )}
    </svg>
  )
}

/**
 * Ends the session and goes to the login page. Rendered twice by the shell,
 * once per layout (top bar from 900px, the logo row on phones), with
 * utilities showing one, so neither layout has to move the other's markup
 * around.
 */
function SignOutButton({
  className,
  adminName,
  label,
}: {
  className: string
  adminName: string | undefined
  /** Shown beside the icon; the top bar's button is the icon alone. */
  label?: string
}) {
  const posthog = usePostHog()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  // Asked first: the button sits by the refresh control and the burger, and a
  // stray tap would mean waiting for a new code by email to get back in.
  const [confirming, setConfirming] = useState(false)

  async function signOut() {
    if (busy) return
    setBusy(true)
    try {
      await adminLogout()
    } catch (error) {
      console.error('Admin sign-out failed', error)
      setBusy(false)
      setConfirming(false)
      // Loud on purpose: a sign-out that quietly did nothing leaves the admin
      // walking away from a shared computer still signed in. The top bar has
      // no room for an inline message, and this failure is rare.
      window.alert('Гарч чадсангүй. Дахин оролдоно уу.')
      return
    }
    posthog?.reset()
    await router.invalidate()
    await router.navigate({ to: '/admin/login' })
  }

  return (
    <>
      <button
        type="button"
        className={className}
        title={adminName ? `Гарах (${adminName})` : 'Гарах'}
        aria-label="Гарах"
        aria-haspopup="dialog"
        disabled={busy}
        onClick={() => setConfirming(true)}
      >
        <SignOutIcon />
        {label}
      </button>

      {/* Focus starts on "Цуцлах", so a second stray tap or Enter stays in. */}
      {confirming && (
        <ConfirmDialog
          title="Гарах уу?"
          message="Энэ төхөөрөмжөөс гарна. Дахин нэвтрэхэд и-мэйлээр код ирнэ."
          confirmLabel="Гарах"
          busy={busy}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void signOut()}
        />
      )}
    </>
  )
}

/**
 * Three bars, or an X while the menu is open. Two drawings swapped, not one
 * morphed: bars translated and turned about a shared centre went through
 * lopsided in-between shapes. The `key` remounts the svg on each swap, so
 * the turn-in animation plays every time.
 */
function BurgerIcon({ open }: { open: boolean }) {
  return (
    <svg
      key={open ? 'close' : 'open'}
      className="block animate-burger-in motion-reduce:animate-none"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden
    >
      {open ? (
        <path d="M6 6l12 12M18 6L6 18" />
      ) : (
        <path d="M4 7h16M4 12h16M4 17h16" />
      )}
    </svg>
  )
}

/**
 * Names the current section from the URL, so pages need not pass a title up.
 * Read from NAV, so a section's name in the sidebar and here cannot drift.
 */
function Crumb() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  return <>{sectionLabel(pathname)}</>
}

function sectionLabel(pathname: string): string {
  for (const item of NAV) {
    // The dashboard is /admin itself, a prefix of every section: it is the
    // fallback below, never a match here.
    if (item.exact) continue
    if (pathname.startsWith(item.to)) return item.label
  }
  return DASHBOARD_LABEL
}
