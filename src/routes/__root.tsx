import type { ReactNode } from 'react'
import {
    createRootRoute,
    HeadContent,
    Outlet,
    Scripts,
} from '@tanstack/react-router'
import appCss from '~/styles/app.css?url'
import { PostHogErrorBoundary, PostHogProvider } from '@posthog/react'
import { CartProvider } from '~/components/cart-drawer'
import { getCart } from '~/lib/server/cart/cart'

const posthogProjectToken = import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN
const posthogHost = import.meta.env.VITE_PUBLIC_POSTHOG_HOST

export const Route = createRootRoute({
    head: ({ matches }) => {
        // Admin installs as its own Home Screen app (the barber's iPad gets
        // notifications through it): its manifest opens /admin, not the shop.
        // Only the first manifest link counts, so the root picks one.
        const inAdmin = matches.some((m) => m.pathname === '/admin' || m.pathname.startsWith('/admin/'))
        return {
        meta: [
            { charSet: 'utf-8' },
            { name: 'viewport', content: 'width=device-width, initial-scale=1' },
            { title: 'Three33 Barber' },
            // Tints the browser chrome on Android to match the hero band.
            { name: 'theme-color', content: '#121212' },
            // Label under the icon when iOS saves the site to the home screen.
            { name: 'apple-mobile-web-app-title', content: inAdmin ? 'Three33 Admin' : 'Three33' },
        ],
        links: [
            /*
             * SVG first: browsers that support it take it and get a mark that is
             * sharp at any size: white on an ink tile, the same in a light tab
             * strip and a dark one. The .ico is the fallback for those that do
             * not, and is also what a browser fetches from the domain root
             * regardless of markup. All of them come from favicon.svg
             * (scripts/favicons.mjs).
             */
            { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
            { rel: 'icon', type: 'image/png', sizes: '96x96', href: '/favicon-96x96.png' },
            { rel: 'shortcut icon', href: '/favicon.ico' },
            { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
            { rel: 'manifest', href: inAdmin ? '/admin.webmanifest' : '/site.webmanifest' },

            // Preconnect before the stylesheet: the CSS request is render-blocking
            // and the font files come from a second origin.
            { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
            {
                rel: 'preconnect',
                href: 'https://fonts.gstatic.com',
                crossOrigin: 'anonymous',
            },
            {
                rel: 'stylesheet',
                // Variable weight axis, so 400/500/600/700 cost one file. Cyrillic and
                // cyrillic-ext ship by default — checked, since the whole UI is
                // Mongolian. display=swap so text renders in the fallback rather than
                // staying invisible while the font loads.
                href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Mono:wght@400..700&display=swap',
            },
            { rel: 'stylesheet', href: appCss },
        ],
        }
    },
    /**
     * The cart count feeds the header, which is on every page. Loading it
     * here means one query per navigation instead of every route remembering
     * to fetch what its own chrome needs.
     */
    loader: async () => ({
        cartCount: (await getCart()).itemCount,
    }),
    component: RootComponent,
})

function RootComponent() {
    const content = (
        /* Provider at the root so the header and any product page share one
          drawer, and it survives navigation between them. */
        <CartProvider>
            <Outlet />
        </CartProvider>
    )

    if (!posthogProjectToken || !posthogHost) {
        if (import.meta.env.DEV) {
            const missingVariable = !posthogProjectToken
                ? 'VITE_PUBLIC_POSTHOG_PROJECT_TOKEN'
                : 'VITE_PUBLIC_POSTHOG_HOST'

            throw new Error(
                `${missingVariable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missingVariable} is configured`,
            )
        }

        return <RootDocument>{content}</RootDocument>
    }

    return (
        <RootDocument>
            <PostHogProvider
                apiKey={posthogProjectToken}
                options={{
                    api_host: posthogHost,
                    capture_exceptions: true,
                    debug: import.meta.env.DEV,
                    defaults: '2025-05-24',
                    tracing_headers:
                        typeof window !== 'undefined' ? [window.location.hostname] : [],
                }}
            >
                <PostHogErrorBoundary
                    fallback={<p>Алдаа гарлаа. Хуудсаа шинэчилнэ үү.</p>}
                >
                    {content}
                </PostHogErrorBoundary>
            </PostHogProvider>
        </RootDocument>
    )
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
    // lang="mn" — v1 ships Mongolian-only; the *_en columns exist for later.
    return (
        <html
            lang="mn"
            // The admin's head script sets data-adm-side before hydration, so
            // the server's <html> cannot match; only this element's own
            // attributes are excused, not anything under it.
            suppressHydrationWarning
        >
            <head>
                <HeadContent />
            </head>
            <body>
                {children}
                <Scripts />
            </body>
        </html>
    )
}
