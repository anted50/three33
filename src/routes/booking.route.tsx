import { createFileRoute, Outlet } from '@tanstack/react-router'
import bookingCss from '~/styles/booking.css?url'

/**
 * /booking — the customer's side of the booking API.
 *
 * Its own stylesheet, loaded only here (like admin.css). The flow follows the
 * V1 designs, in the storefront's own mono face, so no extra font is loaded.
 */
export const Route = createFileRoute('/booking')({
  head: () => ({
    meta: [{ title: 'Цаг захиалах — Three33 Barber' }],
    links: [{ rel: 'stylesheet', href: bookingCss }],
  }),
  component: Outlet,
})
