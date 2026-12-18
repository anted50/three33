/**
 * A booking is a cart of times: the customer taps each time they want, each
 * is its own appointment, and each costs one booking fee (the deposit that
 * confirms it; the service itself is paid in full at the shop). The times
 * share one booking number, one QPay invoice and one payment.
 *
 * Shared by the server and the booking page, so it holds no server code.
 */

/** Most times one booking may hold; with one unpaid hold per customer, the most anyone can squat on. */
export const BOOKING_ITEMS_MAX = 4
