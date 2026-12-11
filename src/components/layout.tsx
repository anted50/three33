import { useEffect, useState } from "react";
import { Link, useLoaderData } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Logo } from "./logo";
import { SearchBox } from "./search-box";
import { useCartDrawer } from "./cart-drawer";
import { PhoneCopy } from "./phone-copy";
import { SHOP } from "~/lib/booking/shop";
import { cn } from "~/lib/utils";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_LOGOS,
} from "~/lib/payment-methods";

/** The centred page column: every edge content meets keys off --gutter. */
export const WRAP = "mx-auto w-full max-w-page px-(--gutter)";

/**
 * A 44px minimum touch target: these are the primary controls on a phone.
 * Padding is zeroed because browsers pad buttons a few px a side, and the
 * glyph has to be centred on the box itself.
 */
const ICON_BTN =
  "relative inline-flex size-11 items-center justify-center rounded-sm p-0 active:bg-surface";

/**
 * Products and cart sit framed together (see Header), 38px tall inside their
 * 1px frame. In use is filled: the products link on a /products page
 * (data-status), the cart while its drawer is open (aria-expanded).
 */
const SHOP_BTN = cn(
  ICON_BTN,
  "h-9.5 w-10 rounded-none text-ink transition-colors hover:bg-surface data-[status=active]:bg-surface aria-expanded:bg-surface",
);

/**
 * The footer's chip, inverted for the near-black band: the same chip as
 * everywhere (phone-copy.tsx), dark.
 */
const FOOTER_COPY =
  "border-ink-soft bg-zinc-900 text-border hover:border-muted-foreground hover:bg-zinc-800 hover:text-white data-[copied=true]:border-green-500 data-[copied=true]:[&_svg]:text-green-400";

/** The providers the checkout takes, in the order its form lists them. */
const ACCEPTED_PROVIDERS = ["qpay", "storepay"] as const;

export function Header() {
  const { cartCount } = useLoaderData({ from: "__root__" });
  const { open: cartOpen, openCart } = useCartDrawer();

  return (
    <header data-site-header className="sticky top-0 z-20 border-b border-border bg-white/92 backdrop-blur-sm backdrop-saturate-180">
      <div className={cn(WRAP, "flex h-(--header-bar) items-center justify-between gap-3")}>
        {/*
          The mark carries no wordmark, so the shop's name has to come from the
          accessible name instead — without it the only link to the homepage
          announces as "link" and the site loses its name in the a11y tree, in
          search results' link context, and to anyone with images off.
        */}
        <Link to="/" className="inline-flex min-h-11 items-center" aria-label="Three33 Barber, нүүр">
          {/* Height-driven: the mark is 1064x334, so width follows from the
              height. currentColor is what lets the same component sit on a
              white header and a dark band. */}
          <Logo className="h-4.5 w-auto text-ink" />
        </Link>

        {/* Inline field, desktop only. Phones search from the products page. */}
        <div className="hidden lg:mx-auto lg:block lg:max-w-95 lg:flex-1 lg:[&_input]:min-h-10 lg:[&_input]:text-base">
          <SearchBox />
        </div>

        {/*
          Left to right: booking, the catalogue, the cart. Booking is the one
          red control (a red outline), so it leads and the two plain
          icons sit together after it. On a phone it is a square with
          scissors; from 900px it spells out "Цаг захиалах" instead.
        */}
        <div className="flex items-center gap-1">
          <Link
            to="/booking"
            className="mr-1 inline-flex min-h-10 w-10 items-center justify-center rounded-sm border border-brand p-0 text-xs font-semibold tracking-wider whitespace-nowrap text-brand uppercase hover:bg-brand-tint data-[status=active]:bg-brand-tint lg:mr-2 lg:w-auto lg:px-3"
            aria-label="Цаг захиалах"
          >
            <ScissorsIcon />
            <span className="hidden lg:inline">Цаг захиалах</span>
          </Link>
          {/*
            The shop's two controls, framed together in the thin line the
            product cards use. Whichever is in use is filled: products on any
            /products page (TanStack marks the link data-status="active"), the
            cart while its drawer is open.
          */}
          <div className="flex rounded-sm border border-border">
            <Link to="/products" className={cn(SHOP_BTN, "group")} aria-label="Бүтээгдэхүүн">
              {/* On a /products page the four tiles turn a quarter-diagonal,
                  into a diamond, and shrink a touch so its points stay inside
                  the button. */}
              <ProductsIcon className="transition-transform duration-300 ease-spring group-data-[status=active]:scale-88 group-data-[status=active]:rotate-45 motion-reduce:transition-none" />
            </Link>
            <button
              type="button"
              className={cn(SHOP_BTN, "border-l border-border")}
              aria-label="Сагс"
              aria-expanded={cartOpen}
              onClick={openCart}
            >
              <CartIcon />
              {cartCount > 0 && (
                /* The cart count, as a phone's notification badge: a red circle
                   (a pill from two digits) with a white ring that cuts it out
                   of the cart glyph. Keyed on the count, so it pops each time
                   the count changes. */
                <span
                  key={cartCount}
                  className="absolute top-0.75 right-0.5 flex h-4.5 min-w-4.5 animate-badge-pop items-center justify-center rounded-full bg-brand px-1 font-system text-2xs leading-none font-semibold text-white tabular-nums ring-2 ring-white motion-reduce:animate-none"
                >
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-12 bg-ink pt-10 pb-[calc(var(--spacing)*10+var(--safe-bottom))] text-sm text-faint selection:bg-white selection:text-ink [&_p]:max-w-[46ch]">
      <div className={WRAP}>
        {/*
          Address, phone and social. Stacked on a phone and a row from a tablet
          up: auto-fit rather than a fixed three columns, so the middle one (a
          single phone number) does not sit in a third of a wide footer with
          nothing under it. The rule above the sign-off lives here and not on
          the note, because every paragraph is capped at 46ch for readability:
          a border on the note itself stopped dead two thirds of the way across
          and read as a broken divider.
        */}
        <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-x-8 gap-y-7 border-b border-zinc-800 pb-6">
          <FooterAddress />
          <FooterContact />
          <FooterPayments />
          <FooterSocial />
        </div>

        {/* Sign-off on the left, site credit opposite it; the credit drops
            under the note when the row is too narrow for both. */}
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <p className="text-muted-foreground">
            Authentic products. Modern grooming.
            <br />
            Timeless barber culture.
          </p>
          {/* Deliberately dimmer than the note: a credit, not something to read. */}
          <a
            className="whitespace-nowrap text-ink-soft hover:text-faint"
            href="https://atelier.mn"
            target="_blank"
            rel="noreferrer"
          >
            by__atelier.mn
          </a>
        </div>
      </div>
    </footer>
  );
}

const FOOTER_HEAD =
  "mb-2.5 text-xs font-semibold tracking-caps text-surface-2 uppercase";

/**
 * 1.7 rather than the body's 1.55: these are three-line blocks of
 * <br />-broken address, where the lines need to read as separate items and
 * not as a wrapped paragraph.
 */
const FOOTER_BODY = "leading-loose";

function FooterAddress() {
  return (
    <section>
      <h2 className={FOOTER_HEAD}>Хаяг</h2>
      <p className={FOOTER_BODY}>
        Сүхбаатар дүүрэг, 3-р хороо
        <br />
        UB Central Residence, 1 давхар
        <br />
        Three33 Barber
      </p>
    </section>
  );
}

function FooterContact() {
  return (
    <section>
      <h2 className={FOOTER_HEAD}>Холбоо барих</h2>
      <p className={FOOTER_BODY}>
        <PhoneCopy display={SHOP.phoneIntl} className={FOOTER_COPY} />
        <br />
        {/* <a href="mailto:three33barber@three33barber.com">
          three33barber@three33barber.com
        </a> */}
      </p>
    </section>
  );
}

/**
 * The providers' marks and names as checkout itself shows them
 * (lib/payment-methods), turned white for the black footer by a CSS
 * filter, then bank transfer, which the shop takes outside checkout
 * and so has no provider entry. A phone shows the marks only; the
 * names stay for screen readers.
 */
const PAY_ITEM = "flex items-center gap-2.5 text-border";

function FooterPayments() {
  return (
    <section>
      <h2 className={FOOTER_HEAD}>Payment accepted</h2>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0 max-sm:flex-row max-sm:gap-4.5">
        {ACCEPTED_PROVIDERS.map((method) => (
          <li key={method} className={PAY_ITEM}>
            <img
              src={PAYMENT_METHOD_LOGOS[method]}
              alt=""
              className="size-5 flex-none object-contain brightness-0 invert max-sm:size-6"
              width={20}
              height={20}
              loading="lazy"
              decoding="async"
            />
            <span className="max-sm:sr-only">
              {PAYMENT_METHOD_LABELS[method]}
            </span>
          </li>
        ))}
        <li className={PAY_ITEM}>
          <BankIcon className="size-5 flex-none text-white max-sm:size-6" />
          <span className="max-sm:sr-only">Bank</span>
        </li>
      </ul>
    </section>
  );
}

/**
 * rel="noreferrer" and not just noopener: these leave the site for a social
 * network, and there is no reason to hand it the page the customer came from.
 */
function FooterSocial() {
  return (
    <section>
      <h2 className={FOOTER_HEAD}>Сошиал</h2>
      <p className={FOOTER_BODY}>
        {/* <a
          href="https://www.facebook.com/Three33barber"
          target="_blank"
          rel="noreferrer"
        >
          Facebook · Three33barber
        </a> */}
        {/* <br /> */}
        <a
          className="text-border hover:text-white hover:underline"
          href="https://www.instagram.com/uppercutdeluxe_mongolia"
          target="_blank"
          rel="noreferrer"
        >
          @uppercutdeluxe_mongolia
        </a>
      </p>
    </section>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return (
    <>
      <Header />
      <main>{children}</main>
      <Footer />
      <BackToTop />
    </>
  );
}

/**
 * Shown once the visitor is this far down, in screen heights. Under one
 * screen on purpose: the home page only scrolls about one screen in all, and
 * the button should still turn up at its bottom.
 */
const BACK_TO_TOP_AFTER_SCREENS = 0.6;

/**
 * Dressed like the header's "Цаг захиалах" button: brand fill, white glyph,
 * darker on hover. That also keeps it visible over the near-black footer,
 * where an ink square all but disappeared. Hidden it sits 16px low and
 * transparent; shown it rises and fades in, slightly springy. Visibility is
 * in the transition list so it flips at the end of the hide (a transition to
 * `hidden` stays visible until it finishes) and at the start of the show, and
 * the button never catches clicks or focus while invisible.
 *
 * On a phone it clears the product page's buy bar, which is pinned to the
 * bottom of the screen.
 */
const BACK_TO_TOP =
  "group fixed right-(--gutter) bottom-[calc(var(--gutter)+var(--safe-bottom))] z-40 flex size-12 translate-y-4 scale-92 items-center justify-center rounded-sm bg-brand p-0 text-white opacity-0 shadow-pop invisible " +
  "transition-[opacity,translate,scale,visibility,background-color,color] duration-350 ease-spring hover:bg-brand-dark motion-reduce:transition-none " +
  "data-[shown=true]:visible data-[shown=true]:translate-y-0 data-[shown=true]:scale-100 data-[shown=true]:opacity-100 data-[shown=true]:active:scale-94 " +
  "max-lg:[body:has(.buybar)_&]:bottom-[calc(var(--spacing)*21+var(--safe-bottom))]";

/**
 * Square button, bottom right, that rises into view once the page has been
 * scrolled some way down, and scrolls back up when tapped.
 * Smooth unless the visitor asked for reduced motion.
 *
 * Always rendered and hidden with visibility, not unmounted, so it can
 * animate out as well as in; visibility also takes it out of the tab order
 * and the accessibility tree while hidden.
 */
export function BackToTop() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setShown(
        window.scrollY > window.innerHeight * BACK_TO_TOP_AFTER_SCREENS,
      );
    };
    const onScroll = () => {
      if (frame === 0) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, []);

  const toTop = () => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      className={BACK_TO_TOP}
      data-shown={shown}
      aria-label="Дээш буцах"
      onClick={toTop}
    >
      <svg
        className="transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transition-none"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden
      >
        <path
          d="M12 19V5M5 12l7-7 7 7"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="square"
        />
      </svg>
    </button>
  );
}

/**
 * Inline SVGs — no external icon font, so nothing to block under a strict CSP.
 *
 * The header icons' viewBoxes end at x=21, where the right-most stroke ends,
 * instead of the usual 24, so the glyph box is the drawn glyph and centres
 * truly inside its button. Width shrinks in proportion (17.5 = 20 × 21/24), so the glyphs render at
 * exactly the same size.
 */
/**
 * Four tiles: the catalogue. Centred on its viewBox, so the turn into a
 * diamond (see Header) pivots on the middle of the glyph.
 *
 * Exported for the home page's "Бүтээгдэхүүн үзэх" button, which shows it
 * in front of the words so the header's unlabelled icon gets its meaning.
 */
export function ProductsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="17.5"
      height="20"
      viewBox="0 0 21 24"
      fill="none"
      aria-hidden
    >
      <rect x="3" y="4.5" width="6" height="6" rx="0.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="12" y="4.5" width="6" height="6" rx="0.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3" y="13.5" width="6" height="6" rx="0.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="12" y="13.5" width="6" height="6" rx="0.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/**
 * Booking's glyph: the scissors from the booking pages, in red inside the
 * red square. Hidden once the label shows.
 */
function ScissorsIcon() {
  return (
    <svg
      className="lg:hidden"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden
    >
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M8.1 8.1L20 20M8.1 15.9L20 4" />
    </svg>
  );
}

/**
 * Bank transfer's mark: a columned bank, drawn in the footer's white. Heavy
 * strokes and three columns, so it weighs the same as the solid QPay and
 * StorePay marks beside it rather than reading as a thin line icon.
 */
function BankIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 9 12 3.5 21 9Z" />
      <path d="M6 12.5v5M12 12.5v5M18 12.5v5" />
      <path d="M3 21h18" />
    </svg>
  );
}

function CartIcon() {
  return (
    <svg width="17.5" height="20" viewBox="0 0 21 24" fill="none" aria-hidden>
      <path
        d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.5a1 1 0 0 0 1-.78L20 8H6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="20" r="1.4" fill="currentColor" />
      <circle cx="17" cy="20" r="1.4" fill="currentColor" />
    </svg>
  );
}
