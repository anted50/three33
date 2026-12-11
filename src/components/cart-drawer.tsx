import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { Link } from '@tanstack/react-router'
import { usePostHog } from '@posthog/react'
import { assert } from '~/lib/assert'
import { formatMnt } from '~/lib/money'
import { sizeSuffix } from '~/lib/product-name'
import {
  addToCart,
  getCart,
  getLiveCheckout,
  getShippingRates,
  setCartQty,
  type CartLine,
  type CartView,
} from '~/lib/server/cart/cart'
import {
  listCartSuggestions,
  type CartSuggestion,
} from '~/lib/server/products/queries'
import { createOrder, getCheckoutMethods } from '~/lib/server/orders/create'
import type { ProviderName } from '~/lib/server/payments/registry'
import {
  meetsMinimum,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_LOGOS,
  PAYMENT_METHOD_MIN_TOTAL,
} from '~/lib/payment-methods'
import { clearValidity, localizeValidity } from '~/lib/form-messages'
import { cn } from '~/lib/utils'
import { ImagePlaceholder, QtyStepper } from '~/components/product-card'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from '~/components/ui/sheet'
import { Textarea } from '~/components/ui/textarea'

/**
 * Cart as a slide-in drawer rather than a page.
 *
 * Adding to the cart no longer navigates away from the product you were
 * looking at, which is the whole point — on a phone especially, being thrown
 * to a separate page after every add makes buying two things tedious.
 *
 * State lives at the root so the header button and the product page can both
 * open it. Contents are fetched when it opens rather than on every page load,
 * since most visits never touch the cart.
 *
 * The delivery form lives here too, not on its own page — one drawer to fill
 * in phone, e-mail, and address and pay, instead of a drawer that hands off
 * to a whole second page for three fields.
 */

interface CartContext {
  open: boolean
  openCart: () => void
  closeCart: () => void
}

const Ctx = createContext<CartContext | null>(null)

export function useCartDrawer(): CartContext {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useCartDrawer used outside CartProvider')
  return ctx
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)

  const openCart = useCallback(() => setOpen(true), [])
  const closeCart = useCallback(() => setOpen(false), [])

  return (
    <Ctx.Provider value={{ open, openCart, closeCart }}>
      {children}
      <CartDrawer />
    </Ctx.Provider>
  )
}

/** The shipping rates the server will charge; see getShippingRates. */
interface ShippingRates {
  fee: number
  freeThreshold: number
}

/** An invoice this browser started and never finished paying. */
interface LiveCheckout {
  orderNo: string
  total: number
}

function CartDrawer() {
  const { open, closeCart } = useCartDrawer()
  const contents = useDrawerContents(open)
  const { cart, rates } = contents
  const [method, setMethod] = useState<ProviderName>('qpay')
  const order = useCreateOrder(closeCart)

  const empty = !cart || cart.lines.length === 0
  const shipping = cart && rates ? shippingFor(cart.subtotal, rates) : null
  const total = (cart?.subtotal ?? 0) + (shipping ?? 0)

  const chosenMethod = chooseMethod(method, contents.methods, total)

  return (
    <Sheet open={open} onOpenChange={(next) => !next && closeCart()}>
      <SheetContent
        aria-label="Сагс"
        // Focus starts on the panel itself, not the first button: nothing
        // inside lights up with a focus ring the moment the drawer opens.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.target instanceof HTMLElement) event.target.focus()
        }}
      >
        <DrawerHead cart={cart} />

        {/* Only the list scrolls, so the total and the checkout button stay
            put. `contain` stops a swipe at the list's end scrolling the page. */}
        <div className="flex-auto overflow-y-auto overscroll-contain px-(--gutter)">
          {contents.live && (
            <ResumeCheckout live={contents.live} onLeave={closeCart} />
          )}

          {cart === null ? (
            <CartLoading failed={contents.cartFailed} />
          ) : empty ? (
            <EmptyCart
              suggestions={contents.suggestions}
              onAdded={contents.setCart}
              onLeave={closeCart}
            />
          ) : (
            <>
              <CartLines
                lines={cart.lines}
                onChanged={contents.setCart}
                onLeave={closeCart}
              />
              <CheckoutForm
                methods={contents.methods}
                chosenMethod={chosenMethod}
                total={total}
                orderError={order.orderError}
                onPickMethod={setMethod}
                onSubmit={(event) => void order.submit(event, chosenMethod)}
              />
            </>
          )}
        </div>

        {!empty && cart && (
          <CartTotals
            subtotal={cart.subtotal}
            shipping={shipping}
            submitting={order.submitting}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

/** The close button: a 44px touch target. A button, so dismissing is reachable by keyboard. */
const closeButtonClass =
  'inline-flex size-11 items-center justify-center rounded-md p-0 active:bg-surface'

function DrawerHead({ cart }: { cart: CartView | null }) {
  return (
    <SheetHeader>
      <SheetTitle>Сагс{cart ? ` (${cart.itemCount})` : ''}</SheetTitle>
      <SheetClose asChild>
        <button type="button" className={closeButtonClass} aria-label="Хаах">
          <CloseIcon />
        </button>
      </SheetClose>
    </SheetHeader>
  )
}

/** Before the cart has arrived: a wait, or why it never will. */
function CartLoading({ failed }: { failed: boolean }) {
  if (failed) {
    return <Alert className="mb-3">Сагсыг ачаалж чадсангүй. Дахин нээж үзнэ үү.</Alert>
  }
  return <p className="py-12 text-center text-sm text-muted-foreground">Ачааллаж байна…</p>
}

/**
 * The method checkout submits. Falls back to QPay — always offered — if the
 * picked method is not on offer, or the cart shrank under its minimum after
 * it was chosen, rather than submitting a choice the server rejects.
 */
function chooseMethod(
  picked: ProviderName,
  offered: ProviderName[],
  total: number,
): ProviderName {
  if (offered.includes(picked) && meetsMinimum(picked, total)) return picked
  return 'qpay'
}

/** Free at or above the threshold, the flat fee under it. */
function shippingFor(subtotal: number, rates: ShippingRates): number {
  assert(rates.fee >= 0, 'the shipping fee is never negative')
  if (subtotal >= rates.freeThreshold) return 0
  return rates.fee
}

/**
 * The drawer's server data, loaded on open and again each time it reopens —
 * stock or prices may have moved while the drawer was shut.
 *
 * All five requests start together, so the suggestions arrive with the empty
 * state instead of popping in a round trip later. Only the cart itself is
 * essential: when it fails the drawer says so. The rest are extras — a
 * failure is logged and the drawer shows without them, on safe defaults
 * (no shipping quote, no resume link, QPay only, no suggestions).
 */
function useDrawerContents(open: boolean) {
  const [cart, setCart] = useState<CartView | null>(null)
  const [cartFailed, setCartFailed] = useState(false)
  const [rates, setRates] = useState<ShippingRates | null>(null)
  const [live, setLive] = useState<LiveCheckout | null>(null)
  /** Only ever grows past ['qpay'] once StorePay is actually configured — see
   * getCheckoutMethods. A radio group with one option would just be noise, so
   * the form only shows a choice once there is one. */
  const [methods, setMethods] = useState<ProviderName[]>(['qpay'])
  /** Shown under an empty cart; see listCartSuggestions. */
  const [suggestions, setSuggestions] = useState<CartSuggestion[]>([])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setCartFailed(false)

    getCart().then(
      (found) => {
        if (!cancelled) setCart(found)
      },
      (error: unknown) => {
        console.error('Cart failed to load', error)
        if (!cancelled) setCartFailed(true)
      },
    )
    getShippingRates().then(
      (found) => {
        if (!cancelled) setRates(found)
      },
      (error: unknown) => console.error('Shipping rates failed to load', error),
    )
    getLiveCheckout().then(
      (found) => {
        if (!cancelled) setLive(found)
      },
      (error: unknown) => console.error('Live checkout failed to load', error),
    )
    getCheckoutMethods().then(
      (found) => {
        assert(found.includes('qpay'), 'QPay is always offered')
        if (!cancelled) setMethods(found)
      },
      (error: unknown) => console.error('Checkout methods failed to load', error),
    )
    listCartSuggestions().then(
      (found) => {
        if (!cancelled) setSuggestions(found)
      },
      (error: unknown) => {
        console.error('Cart suggestions failed to load', error)
        if (!cancelled) setSuggestions([])
      },
    )

    return () => {
      cancelled = true
    }
  }, [open])

  return { cart, setCart, cartFailed, rates, live, methods, suggestions }
}

/**
 * The way back to an abandoned QR. Without it a customer who closed the
 * payment page had nothing left pointing at it — no account, no order list,
 * and the receipt e-mail only goes out once the money has actually landed.
 */
function ResumeCheckout({
  live,
  onLeave,
}: {
  live: LiveCheckout
  onLeave: () => void
}) {
  return (
    <Alert variant="brand" className="mt-4">
      <p className="mb-2.5">
        Төлөгдөөгүй захиалга <strong>{live.orderNo}</strong> ·{' '}
        {formatMnt(live.total)}
      </p>
      <Button asChild variant="outline">
        <Link
          to="/checkout/payment/$orderNo"
          params={{ orderNo: live.orderNo }}
          search={{ t: undefined }}
          onClick={onLeave}
        >
          Төлбөрөө үргэлжлүүлэх
        </Link>
      </Button>
    </Alert>
  )
}

function EmptyCart({
  suggestions,
  onAdded,
  onLeave,
}: {
  suggestions: CartSuggestion[]
  onAdded: (cart: CartView) => void
  onLeave: () => void
}) {
  return (
    <>
      <div className="py-12 text-center text-muted-foreground">
        <p>Таны сагс хоосон байна.</p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/products" onClick={onLeave}>
            Бүтээгдэхүүн үзэх
          </Link>
        </Button>
      </div>

      {suggestions.length > 0 && (
        <CartSuggestions
          suggestions={suggestions}
          onAdded={onAdded}
          onLeave={onLeave}
        />
      )}
    </>
  )
}

/**
 * The cart's lines with their quantity controls. One change at a time: every
 * control is disabled while a change is in flight, so two taps cannot race
 * each other to the server.
 */
function CartLines({
  lines,
  onChanged,
  onLeave,
}: {
  lines: CartLine[]
  onChanged: (cart: CartView) => void
  onLeave: () => void
}) {
  const posthog = usePostHog()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [changeError, setChangeError] = useState<string | null>(null)

  async function change(variantId: string, qty: number) {
    assert(!busy, 'one quantity change is in flight at a time')
    assert(qty >= 0, 'a quantity is never negative')
    setChangeError(null)
    setBusy(true)
    try {
      const next = await setCartQty({ data: { variantId, qty } })
      onChanged(next)
      posthog?.capture('cart_quantity_changed', {
        quantity: qty,
        variant_id: variantId,
      })
      // Keeps the header count and any listing stock in step.
      await router.invalidate()
    } catch (error) {
      setChangeError(error instanceof Error ? error.message : 'Сагсыг шинэчлэхэд алдаа гарлаа')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {changeError && <Alert className="mb-3">{changeError}</Alert>}
      <ul>
        {lines.map((line) => (
          <CartLineItem
            key={line.variantId}
            line={line}
            busy={busy}
            onChange={(qty) => void change(line.variantId, qty)}
            onLeave={onLeave}
          />
        ))}
      </ul>
    </>
  )
}

function CartLineItem({
  line,
  busy,
  onChange,
  onLeave,
}: {
  line: CartLine
  busy: boolean
  onChange: (qty: number) => void
  onLeave: () => void
}) {
  return (
    <li className="flex gap-3 border-b border-border py-4">
      <div className="grid size-22 flex-none place-items-center overflow-hidden rounded-md bg-surface">
        {line.imageUrl ? (
          <img src={line.imageUrl} alt={line.productName} />
        ) : (
          <ImagePlaceholder name={line.productName} className="text-3xs" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <Link
          to="/products/$slug"
          params={{ slug: line.productSlug }}
          className="block font-medium"
          onClick={onLeave}
        >
          {line.productName}
          {sizeSuffix(line.productName, line.size)}
        </Link>
        <p className="mt-0.5 text-sm text-muted-foreground">{formatMnt(line.unitPrice)}</p>

        <div className="mt-2.5 flex items-center justify-between gap-3">
          <QtyStepper
            size="sm"
            qty={line.qty}
            decDisabled={busy}
            incDisabled={busy || line.qty >= line.stockQty}
            onDec={() => onChange(line.qty - 1)}
            onInc={() => onChange(line.qty + 1)}
          />

          <strong>{formatMnt(line.lineTotal)}</strong>
        </div>

        <button
          type="button"
          className="bg-transparent p-0 pt-1.5 text-xs text-muted-foreground underline"
          onClick={() => onChange(0)}
          disabled={busy}
        >
          Устгах
        </button>
      </div>
    </li>
  )
}

/**
 * Delivery details and the payment choice. Submitted by the footer's button
 * (form="drawer-checkout-form"), which sits outside the scrolling body.
 */
function CheckoutForm({
  methods,
  chosenMethod,
  total,
  orderError,
  onPickMethod,
  onSubmit,
}: {
  methods: ProviderName[]
  chosenMethod: ProviderName
  total: number
  orderError: string | null
  onPickMethod: (method: ProviderName) => void
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
}) {
  return (
    <form
      id="drawer-checkout-form"
      onSubmit={onSubmit}
      onInvalidCapture={localizeValidity}
      onInput={clearValidity}
      // No border above: the last cart line's own bottom border is the
      // divider, and a border here too drew two rules 4px apart.
      className="pt-5 pb-1"
    >
      <h3 className="mb-3.5 text-base font-semibold">Хүргэлтийн мэдээлэл</h3>

      <Field>
        <FieldLabel>Утас *</FieldLabel>
        <Input
          name="phone"
          required
          inputMode="numeric"
          pattern="[0-9]{8}"
          maxLength={8}
          placeholder="99112233"
          autoComplete="tel"
        />
        <FieldDescription>8 оронтой дугаар</FieldDescription>
      </Field>

      <Field>
        <FieldLabel>И-мэйл</FieldLabel>
        <Input name="email" type="email" autoComplete="email" />
      </Field>

      <Field>
        <FieldLabel>Хаяг *</FieldLabel>
        <Textarea
          name="address"
          required
          rows={3}
          maxLength={500}
          minLength={5}
          placeholder="Дүүрэг, хороо, байр, орц, тоот. Хүргэлтийн жолооч олоход хангалттай бичнэ үү"
          autoComplete="street-address"
        />
      </Field>

      {methods.length > 1 && (
        <PaymentMethodChoice
          methods={methods}
          chosenMethod={chosenMethod}
          total={total}
          onPick={onPickMethod}
        />
      )}

      {orderError && <Alert className="mb-3">{orderError}</Alert>}
    </form>
  )
}

/**
 * Creates the order and goes to its payment page. Lives with the drawer, not
 * the form, because the submit button is in the footer.
 *
 * `submitting` is cleared however the attempt ends. The drawer stays mounted
 * after a successful order (it only hides), and the cart is deliberately not
 * emptied at checkout, so a reopened drawer must offer the button again.
 */
function useCreateOrder(onLeave: () => void) {
  const posthog = usePostHog()
  const router = useRouter()
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)

  async function submit(
    event: React.FormEvent<HTMLFormElement>,
    chosenMethod: ProviderName,
  ) {
    event.preventDefault()
    if (submitting) return
    setOrderError(null)
    setSubmitting(true)

    const form = new FormData(event.currentTarget)

    try {
      const result = await createOrder({
        data: {
          phone: String(form.get('phone') ?? ''),
          email: String(form.get('email') ?? ''),
          address: String(form.get('address') ?? ''),
          method: chosenMethod,
        },
      })

      posthog?.capture('checkout_started', {
        payment_method: result.provider,
        total: result.total,
      })
      onLeave()
      await navigate({
        to: '/checkout/payment/$orderNo',
        params: { orderNo: result.orderNo },
        // The cookie normally carries this; the query parameter keeps the link
        // usable if it was dropped or the page is opened elsewhere.
        search: { t: result.token },
      })

      await router.invalidate()
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : 'Захиалга үүсгэхэд алдаа гарлаа')
    } finally {
      setSubmitting(false)
    }
  }

  return { submitting, orderError, submit }
}

function PaymentMethodChoice({
  methods,
  chosenMethod,
  total,
  onPick,
}: {
  methods: ProviderName[]
  chosenMethod: ProviderName
  total: number
  onPick: (method: ProviderName) => void
}) {
  const posthog = usePostHog()

  return (
    <fieldset className="mb-4 min-w-0 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm">Төлбөрийн хэлбэр</legend>
      <div className="grid grid-cols-2 gap-2">
        {methods.map((option) => {
          const allowed = meetsMinimum(option, total)
          const selected = chosenMethod === option
          return (
            <label
              key={option}
              className={cn(
                'relative flex min-h-12 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2.5 text-base font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring',
                selected && 'border-brand ring-1 ring-brand ring-inset',
                !allowed && 'cursor-not-allowed opacity-50',
              )}
            >
              {/* The tile's border is the selection indicator, so the radio
                  itself is visually hidden: still in the tab order and read
                  by screen readers. */}
              <input
                className="pointer-events-none absolute m-0 size-px p-0 opacity-0"
                type="radio"
                name="method-choice"
                checked={selected}
                disabled={!allowed}
                onChange={() => {
                  onPick(option)
                  posthog?.capture('payment_method_selected', {
                    payment_method: option,
                  })
                }}
              />
              <img
                src={PAYMENT_METHOD_LOGOS[option]}
                alt=""
                width={20}
                height={20}
                // The QPay mark isn't square (189×200): contain keeps it from stretching.
                className="shrink-0 rounded-xl object-contain"
              />
              <span className="min-w-0">{PAYMENT_METHOD_LABELS[option]}</span>
            </label>
          )
        })}
      </div>
      {methods.map((option) => {
        const min = PAYMENT_METHOD_MIN_TOTAL[option]
        if (min === undefined || meetsMinimum(option, total)) return null
        return (
          <FieldDescription key={option} className="mt-1.5">
            {PAYMENT_METHOD_LABELS[option]} {formatMnt(min)}-с дээш
            захиалгад боломжтой
          </FieldDescription>
        )
      })}
    </fieldset>
  )
}

/**
 * Subtotal, shipping and the grand total, with the button that submits the
 * checkout form. `shipping` is null until the rates have loaded.
 */
function CartTotals({
  subtotal,
  shipping,
  submitting,
}: {
  subtotal: number
  shipping: number | null
  submitting: boolean
}) {
  return (
    <footer className="flex-none border-t border-border bg-white px-(--gutter) pt-4 pb-[calc(--spacing(4)+var(--safe-bottom))]">
      <div className={cn(totalsRow, 'py-1.5')}>
        <span>Дүн</span>
        <strong>{formatMnt(subtotal)}</strong>
      </div>
      <div className={cn(totalsRow, 'py-1.5')}>
        <span>Хүргэлт</span>
        <strong>
          {shipping === null ? '…' : shipping === 0 ? 'Үнэгүй' : formatMnt(shipping)}
        </strong>
      </div>
      <div className={cn(totalsRow, 'mt-2 border-t border-border pt-3 pb-1.5 text-xl')}>
        <span>Нийт</span>
        <strong>{formatMnt(subtotal + (shipping ?? 0))}</strong>
      </div>
      <Button type="submit" form="drawer-checkout-form" className="mt-3" disabled={submitting}>
        {submitting ? 'Түр хүлээнэ үү…' : 'Төлбөр төлөх'}
      </Button>
    </footer>
  )
}

const totalsRow = 'flex justify-between gap-3'

/**
 * "Эрэлттэй бүтээгдэхүүн" under an empty cart: a few bestsellers, each with a
 * + that adds one straight to the cart without leaving the drawer.
 *
 * Owns its own busy and error state, so a failed add shows here and never
 * touches checkout. `onAdded` gets the cart the server answered with;
 * `onLeave` runs when a tap goes to the product page, to close the drawer.
 */
function CartSuggestions({
  suggestions,
  onAdded,
  onLeave,
}: {
  suggestions: CartSuggestion[]
  onAdded: (cart: CartView) => void
  onLeave: () => void
}) {
  const posthog = usePostHog()
  const router = useRouter()
  /** The variant a + tap is adding, so only that button shows it is busy. */
  const [adding, setAdding] = useState<string | null>(null)
  const [addError, setAddError] = useState<string | null>(null)

  async function add(item: CartSuggestion) {
    assert(adding === null, 'one suggestion is added at a time')
    setAddError(null)
    setAdding(item.variantId)
    try {
      const next = await addToCart({ data: { variantId: item.variantId, qty: 1 } })
      onAdded(next)
      posthog?.capture('product_added_to_cart', {
        product_slug: item.slug,
        quantity: 1,
        unit_price: item.price,
        variant_id: item.variantId,
        source: 'cart_suggestion',
      })
      // Keeps the header count in step.
      await router.invalidate()
    } catch (error) {
      setAddError(error instanceof Error ? error.message : 'Нэмэхэд алдаа гарлаа')
    } finally {
      setAdding(null)
    }
  }

  return (
    <section className="border-t border-border pt-5 pb-2" aria-labelledby="suggest-title">
      {/* Spaced capitals, like the category rail on /products. */}
      <h3
        id="suggest-title"
        className="mb-1 text-xs font-semibold tracking-widest text-muted-foreground uppercase"
      >
        Эрэлттэй бүтээгдэхүүн
      </h3>
      {addError && <Alert className="mb-3">{addError}</Alert>}
      <ul>
        {suggestions.map((item) => (
          <SuggestionItem
            key={item.variantId}
            item={item}
            adding={adding}
            onAdd={() => void add(item)}
            onLeave={onLeave}
          />
        ))}
      </ul>
    </section>
  )
}

/** One suggestion. `adding` is the variant in flight, if any, from any row. */
function SuggestionItem({
  item,
  adding,
  onAdd,
  onLeave,
}: {
  item: CartSuggestion
  adding: string | null
  onAdd: () => void
  onLeave: () => void
}) {
  const name = `${item.name}${sizeSuffix(item.name, item.size)}`
  return (
    <li className="flex items-center gap-3 border-b border-border py-3">
      <Link
        to="/products/$slug"
        params={{ slug: item.slug }}
        className="grid size-16 flex-none place-items-center overflow-hidden rounded-md bg-surface"
        onClick={onLeave}
        tabIndex={-1}
        aria-hidden
      >
        {item.imageUrl ? (
          <img src={item.imageUrl} alt="" />
        ) : (
          <ImagePlaceholder name={item.name} className="text-3xs" />
        )}
      </Link>
      <div className="min-w-0 flex-1">
        <Link
          to="/products/$slug"
          params={{ slug: item.slug }}
          className="block leading-snug font-medium hover:text-brand"
          onClick={onLeave}
        >
          {name}
        </Link>
        <p className="mt-1 text-sm font-semibold tabular-nums">{formatMnt(item.price)}</p>
      </div>
      {/* The + wears the header's "Цаг захиалах" red, the one colour on the
          page that means "do this". While one + is adding, the others wait,
          visibly; the busy one stays full red with its spinner. */}
      <Button
        type="button"
        variant="brand"
        size="icon"
        className={cn(
          'size-10 flex-none transition disabled:cursor-default disabled:bg-brand active:not-disabled:scale-92',
          adding !== null && adding !== item.variantId && 'disabled:opacity-40',
        )}
        aria-label={`${name} сагсанд нэмэх`}
        aria-busy={adding === item.variantId}
        disabled={adding !== null}
        onClick={onAdd}
      >
        {adding === item.variantId ? <BusyArc /> : <PlusIcon />}
      </Button>
    </li>
  )
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 5v14M5 12h14"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="square"
      />
    </svg>
  )
}

/** A quarter-arc that spins while a + tap is in flight. */
function BusyArc() {
  return (
    <svg className="animate-spin-fast motion-reduce:[animation-duration:2s]" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3a9 9 0 0 1 9 9"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="square"
      />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6 6l12 12M18 6L6 18"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}
